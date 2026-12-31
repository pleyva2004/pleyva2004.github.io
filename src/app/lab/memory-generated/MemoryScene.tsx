'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HAZE, SUN_DIR, createOcean, createSky } from '../memory-stylized/environment';
import { RAIL_TOP, RAIL_Z, createPier, createShore } from '../memory-stylized/structures';
import { createGulls, createMotes } from '../memory-stylized/memory';
import { createContactShadow, disposeObject, downscaleTextures, normalizeFigure } from './figure';

// B's deck sits 1.35 below the rail, chest-high on a 1.75 m figure. A raised floor puts the rail at his elbow.
const FLOOR_Y = RAIL_TOP - 1.1;
const FIGURE_X = 0.15;
const FIGURE_Z = RAIL_Z + 0.38;
// Turned slightly, the left shoulder back toward the rail, as in the photo.
const FIGURE_TURN = 0.2;

const INTRO_HOLD = 0.6;
const INTRO_MOVE = 3.5;
const MAX_ORBIT = THREE.MathUtils.degToRad(20);
const PITCH = 0.2;
// The part of the scene the square photo spans, used to line the first frame up with it.
const PHOTO_HEIGHT = 1.86;
const PHOTO_CENTER = 1.43;
const LOOK_HEIGHT = 1.05;

/** B's deck again, raised, sharing B's wood material. */
function createFloor(pier: THREE.Group): THREE.Group {
  const floor = new THREE.Group();
  let wood: THREE.MeshLambertMaterial | undefined;
  pier.traverse((object) => {
    if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshLambertMaterial && object.material.map) {
      wood = object.material;
    }
  });
  const material = wood ? wood.clone() : new THREE.MeshLambertMaterial();
  material.color.set('#b89d84');
  const geometry = new THREE.BoxGeometry(24, 0.12, 0.37);
  for (let i = 0; i < 12; i++) {
    const plank = new THREE.Mesh(geometry, material);
    plank.position.set(0, FLOOR_Y - 0.06, RAIL_Z + 0.2 + i * 0.4);
    floor.add(plank);
  }
  return floor;
}

export default function MemoryScene() {
  const hostRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLImageElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    const host = hostRef.current;
    const photo = photoRef.current;
    if (!host || !photo) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      queueMicrotask(() => setStatus('failed'));
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = renderer.domElement;
    canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Pablo, rebuilt in 3D, standing at a pier railing at golden hour');
    host.appendChild(canvas);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const time = { value: 0 };
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(HAZE, 70, 520);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 1200);

    // Key and sky fill match B, so the borrowed wood and town look the same.
    const key = new THREE.DirectionalLight('#ffb366', 2.7);
    key.position.set(-0.75, 0.45, 0.6);
    const fill = new THREE.DirectionalLight('#8fb4f0', 0.35);
    fill.position.set(0.8, 0.5, 0.5);
    const rim = new THREE.DirectionalLight('#ffc98a', 2.2);
    rim.position.copy(SUN_DIR).setY(0.35);
    scene.add(key, fill, rim, new THREE.HemisphereLight('#a9c4ec', '#6a4a38', 1.5));

    const sky = createSky();
    const motes = createMotes(time);
    motes.uniforms.uOpacity.value = 1;
    const gulls = createGulls();
    const pier = createPier();
    const shadow = createContactShadow();
    shadow.position.set(FIGURE_X, FLOOR_Y + 0.004, FIGURE_Z);
    scene.add(sky, createOcean(time), createShore(), pier, createFloor(pier), shadow, motes.points, gulls.group);

    // The sky reflected on the figure's PBR materials only.
    const skyScene = new THREE.Scene();
    const skyCopy = createSky();
    skyScene.add(skyCopy);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(skyScene, 0, 0.1, 1000);
    pmrem.dispose();
    disposeObject(skyCopy);

    let ready = false;
    let disposed = false;
    let dirty = true;
    let elapsed = 0;

    new GLTFLoader().load(
      '/lab/pier-figure.glb',
      (gltf) => {
        if (disposed) {
          disposeObject(gltf.scene);
          return;
        }
        if (Math.min(window.innerWidth, window.screen.width) < 800) downscaleTextures(gltf.scene);
        gltf.scene.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          for (const material of [object.material].flat()) {
            if (!(material instanceof THREE.MeshStandardMaterial)) continue;
            material.envMap = environment.texture;
            material.envMapIntensity = 0.6;
          }
        });
        const figure = normalizeFigure(gltf.scene);
        figure.position.set(FIGURE_X, FLOOR_Y, FIGURE_Z);
        // ?yaw=<degrees> tries another facing without editing the file.
        const extra = Number(new URLSearchParams(window.location.search).get('yaw')) || 0;
        figure.rotation.y = FIGURE_TURN + THREE.MathUtils.degToRad(extra);
        scene.add(figure);
        ready = true;
        dirty = true;
        setStatus('ready');
      },
      undefined,
      () => {
        if (!disposed) setStatus('failed');
      },
    );

    let tan = 0.466;
    let distance = 3.2;
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Portrait screens get a taller field of view so the scene isn't cropped to a slit.
      const wanted = Math.max(Math.tan(THREE.MathUtils.degToRad(25)), 0.3 / camera.aspect);
      camera.fov = Math.min(72, THREE.MathUtils.radToDeg(2 * Math.atan(wanted)));
      camera.updateProjectionMatrix();
      tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      distance = camera.aspect < 1 ? 2.9 : 3.2;
      motes.uniforms.uScale.value = (h * renderer.getPixelRatio()) / (2 * tan);
      dirty = true;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    const look = new THREE.Vector2();
    const smooth = new THREE.Vector2();
    let dragging: { id: number; x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      dragging = { id: e.pointerId, x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (dragging?.id !== e.pointerId) return;
      const k = 1.8 / host.clientHeight;
      look.x = THREE.MathUtils.clamp(look.x - (e.clientX - dragging.x) * k, -MAX_ORBIT, MAX_ORBIT);
      look.y = THREE.MathUtils.clamp(look.y + (e.clientY - dragging.y) * k, -0.1, 0.16);
      dragging.x = e.clientX;
      dragging.y = e.clientY;
      dirty = true;
    };
    const onUp = (e: PointerEvent) => {
      if (dragging?.id === e.pointerId) dragging = null;
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);

    const target = new THREE.Vector3();
    let previous = performance.now();

    renderer.setAnimationLoop((now: number) => {
      const delta = Math.min(Math.max(now - previous, 0) / 1000, 0.05);
      previous = now;
      if (reduced && !dirty) return;
      dirty = false;
      if (ready) elapsed += delta;
      if (!reduced) time.value += delta;

      const progress = THREE.MathUtils.clamp((elapsed - INTRO_HOLD) / INTRO_MOVE, 0, 1);
      const raw = reduced ? 1 : progress;
      const t = raw * raw * raw * (raw * (raw * 6 - 15) + 10);
      if (ready) photo.style.opacity = String(reduced ? 0 : 1 - THREE.MathUtils.smoothstep(progress, 0, 0.55));

      smooth.lerp(look, reduced ? 1 : 1 - Math.exp(-delta * 12));
      const drift = reduced ? 0 : Math.sin(Math.max(elapsed - INTRO_HOLD - INTRO_MOVE, 0) * 0.22) * 0.2;
      const azimuth = THREE.MathUtils.clamp(smooth.x + drift, -MAX_ORBIT, MAX_ORBIT) * t;
      const pitch = (PITCH + smooth.y) * t;
      const startDistance = PHOTO_HEIGHT / (2 * tan * Math.max(1, camera.aspect));
      const radius = THREE.MathUtils.lerp(startDistance, distance, t);
      target.set(FIGURE_X, FLOOR_Y + THREE.MathUtils.lerp(PHOTO_CENTER, LOOK_HEIGHT, t), FIGURE_Z);
      camera.position.set(
        target.x + Math.sin(azimuth) * Math.cos(pitch) * radius,
        target.y + Math.sin(pitch) * radius,
        target.z + Math.cos(azimuth) * Math.cos(pitch) * radius,
      );
      camera.lookAt(target);
      sky.position.copy(camera.position);
      gulls.update(time.value);
      renderer.render(scene, camera);
    });

    return () => {
      disposed = true;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      disposeObject(scene);
      environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, []);

  return (
    <main className="fixed inset-0 z-50 overflow-hidden bg-black">
      <div ref={hostRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={photoRef}
        src="/pablo_leyva_casual.JPG"
        alt={status === 'failed' ? 'Pablo on a pier at golden hour' : ''}
        className={`pointer-events-none absolute inset-0 h-full w-full ${status === 'failed' ? 'object-contain' : 'object-cover'}`}
      />
      {status !== 'ready' && (
        <p
          role="status"
          className="pointer-events-none absolute inset-x-0 bottom-[max(4rem,env(safe-area-inset-bottom))] text-center text-sm text-white/60 [text-shadow:0_1px_8px_rgb(0_0_0/0.9)]"
        >
          {status === 'loading' ? 'Rebuilding the moment…' : 'The 3D moment couldn’t be rebuilt here.'}
        </p>
      )}
      <Link
        href="/lab"
        className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] rounded-full bg-black/40 px-4 py-2 text-sm text-white/80 backdrop-blur hover:text-white"
      >
        ← Back
      </Link>
      <p className="pointer-events-none absolute inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] px-4 text-center font-display text-sm tracking-wide text-white/70 [text-shadow:0_1px_8px_rgb(0_0_0/0.8)]">
        The pier, golden hour — rebuilt in 3D
      </p>
    </main>
  );
}
