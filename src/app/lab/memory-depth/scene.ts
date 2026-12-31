import * as THREE from 'three';
import { buildLayers } from './layers';

const PHOTO_URL = '/pablo_leyva_casual.JPG';
const DEPTH_URL = '/lab/beach-depth.png';

/** World-unit depth between darkest and brightest; the photo plane is 2 units wide. */
const DEPTH_SCALE = 1.4;
/** Depth that stays on the photo plane: his torso, so he is the still point of the orbit. */
const PIVOT = 0.6;
const FOV = 35;
const DISTANCE = 1 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const INTRO_SECONDS = 3.8;
const DOLLY_END = 0.9;
const DRIFT = { x: 0.09, y: 0.035 };
const POINTER = { x: 0.08, y: 0.05 };
const LIMIT = { x: 0.16, y: 0.08 };
/** Wide screens never crop below this fraction of the photo's height. */
const MIN_VISIBLE_HEIGHT = 0.72;
/** Point of the photo (0..1, from top left) kept centred when cropping. */
const FOCUS = { x: 0.51, y: 0.57 };

const vertexShader = /* glsl */ `
  uniform sampler2D uData;
  uniform float uForeground;
  uniform float uScale;
  uniform float uPivot;
  uniform float uDistance;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 data = texture2D(uData, vec2(uv.x, 1.0 - uv.y));
    float depth = mix(data.b, data.r, uForeground);
    float z = (depth - uPivot) * uScale;
    // Displace along the starting camera's view ray, so the first frame is exactly the photo.
    vec3 p = vec3(position.xy * (uDistance - z) / uDistance, z);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform sampler2D uData;
  uniform float uForeground;
  uniform float uTime;
  uniform float uShimmer;
  uniform float uFeather;
  varying vec2 vUv;

  void main() {
    vec2 uv = vUv;
    float alpha = 1.0;
    if (uForeground > 0.5) {
      alpha = smoothstep(0.3, 0.8, texture2D(uData, vec2(uv.x, 1.0 - uv.y)).g);
    } else {
      // Sea only: below the shoreline and bluer than it is red.
      vec3 base = texture2D(uMap, uv).rgb;
      float sea = smoothstep(0.645, 0.615, uv.y) * smoothstep(0.02, 0.14, base.b - base.r);
      float a = sin(uv.y * 420.0 + uTime * 1.7 + sin(uv.x * 37.0));
      float b = sin(uv.x * 160.0 - uTime * 1.1 + uv.y * 90.0);
      uv += vec2(a + b, a - b) * vec2(0.0009, 0.0006) * sea * uShimmer;
    }
    vec2 edge = smoothstep(vec2(0.0), vec2(uFeather), vUv) * smoothstep(vec2(0.0), vec2(uFeather), 1.0 - vUv);
    alpha *= edge.x * edge.y;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(texture2D(uMap, uv).rgb, alpha);
  }
`;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${src}`));
    image.src = src;
  });
}

const clamp = THREE.MathUtils.clamp;

/** Mounts the memory into `container` and returns a disposer. */
export function mountMemory(container: HTMLElement, onReady: () => void, onError: () => void): () => void {
  let disposed = false;
  const cleanups: Array<() => void> = [];
  const dispose = () => {
    disposed = true;
    cleanups.splice(0).reverse().forEach((fn) => fn());
  };

  const start = async () => {
    const [photo, depth] = await Promise.all([loadImage(PHOTO_URL), loadImage(DEPTH_URL)]);
    if (disposed) return;
    const layers = buildLayers(photo, depth);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    cleanups.push(() => {
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000);
    container.appendChild(renderer.domElement);

    // Textures stay in NoColorSpace: the shader passes photo colours straight through.
    const photoTexture = new THREE.Texture(photo);
    photoTexture.needsUpdate = true;
    const backgroundTexture = new THREE.CanvasTexture(layers.background);
    const dataTexture = new THREE.DataTexture(layers.data, layers.width, layers.height, THREE.RGBAFormat);
    dataTexture.magFilter = dataTexture.minFilter = THREE.LinearFilter;
    dataTexture.needsUpdate = true;

    const segments = window.innerWidth < 768 ? 180 : 256;
    const geometry = new THREE.PlaneGeometry(2, 2, segments, segments);
    const shared = {
      uData: { value: dataTexture },
      uScale: { value: DEPTH_SCALE },
      uPivot: { value: PIVOT },
      uDistance: { value: DISTANCE },
      uTime: { value: 0 },
      uShimmer: { value: 1 },
      uFeather: { value: 0.005 },
    };
    const makeMaterial = (map: THREE.Texture, foreground: number) =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        uniforms: { ...shared, uMap: { value: map }, uForeground: { value: foreground } },
      });
    const materials = [makeMaterial(backgroundTexture, 0), makeMaterial(photoTexture, 1)];

    const scene = new THREE.Scene();
    materials.forEach((material, order) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.renderOrder = order;
      mesh.frustumCulled = false;
      scene.add(mesh);
    });
    cleanups.push(() => {
      geometry.dispose();
      materials.forEach((m) => m.dispose());
      [photoTexture, backgroundTexture, dataTexture].forEach((t) => t.dispose());
    });

    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 20);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const target = new THREE.Vector2();
    const pointer = new THREE.Vector2();
    let startTime: number | null = null;
    let lastTime = 0;
    let frame = 0;

    const render = (now: number) => {
      const still = motion.matches;
      if (startTime === null) startTime = lastTime = now;
      const t = (now - startTime) / 1000;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const intro = still ? 0 : THREE.MathUtils.smootherstep(Math.min(1, t / INTRO_SECONDS), 0, 1);
      // Drift fades in over the second half of the intro.
      const idle = still ? 0 : THREE.MathUtils.smoothstep(t, INTRO_SECONDS * 0.5, INTRO_SECONDS + 2);
      pointer.lerp(target, 1 - Math.exp(-dt * 4));
      const since = t - INTRO_SECONDS * 0.5;
      const x = still ? 0 : clamp(Math.sin(since * 0.32) * DRIFT.x * idle + pointer.x * POINTER.x * intro, -LIMIT.x, LIMIT.x);
      const y = still ? 0 : clamp(Math.sin(since * 0.47) * DRIFT.y * idle + pointer.y * POINTER.y * intro, -LIMIT.y, LIMIT.y);

      camera.position.set(x, y, DISTANCE * THREE.MathUtils.lerp(1, DOLLY_END, intro));
      camera.lookAt(0, 0, 0);
      shared.uTime.value = still ? 0 : t;
      shared.uShimmer.value = still ? 0 : 1;
      renderer.render(scene, camera);
      if (!still) frame = requestAnimationFrame(render);
    };
    const restart = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(render);
    };

    const resize = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height);

      const aspect = width / height;
      // Visible size on the photo plane: cover the viewport, but keep him in frame on wide screens.
      const visibleH = aspect <= 1 ? 2 : Math.max(2 / aspect, 2 * MIN_VISIBLE_HEIGHT);
      const visibleW = visibleH * aspect;
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(visibleH / 2 / DISTANCE));
      camera.aspect = aspect;
      const slackX = Math.max(0, 2 - visibleW) / 2;
      const slackY = Math.max(0, 2 - visibleH) / 2;
      const shiftX = clamp((FOCUS.x - 0.5) * 2, -slackX, slackX);
      const shiftY = clamp((FOCUS.y - 0.5) * 2, -slackY, slackY);
      const perUnit = height / visibleH;
      // A view offset recentres the crop without moving the camera, which would add parallax.
      camera.setViewOffset(width, height, shiftX * perUnit, shiftY * perUnit, width, height);
      shared.uFeather.value = visibleW > 2 ? 0.07 : 0.005;
      restart();
    };

    let drag: { x: number; y: number; from: THREE.Vector2 } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      drag = { x: e.clientX, y: e.clientY, from: target.clone() };
      container.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (e.pointerType === 'mouse') {
        target.set((e.clientX / w) * 2 - 1, 1 - (e.clientY / h) * 2);
      } else if (drag) {
        // Dragging pulls the scene with the finger, so the camera goes the other way.
        target.set(
          clamp(drag.from.x - ((e.clientX - drag.x) / w) * 3, -1.5, 1.5),
          clamp(drag.from.y + ((e.clientY - drag.y) / h) * 3, -1.5, 1.5),
        );
      }
    };
    const onPointerUp = () => {
      drag = null;
    };

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerUp);
    motion.addEventListener('change', restart);
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    cleanups.push(() => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      motion.removeEventListener('change', restart);
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerUp);
    });

    resize();
    onReady();
  };

  start().catch((error: unknown) => {
    console.error(error);
    if (!disposed) onError();
  });

  return dispose;
}
