'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { HAZE, createOcean, createSky } from '@/components/explore/scene/environment';
import { RAIL_TOP, RAIL_Z, createPier, createShore } from '@/components/explore/scene/structures';
import { PHOTO_OFFSET_Y, PHOTO_SIZE, createGulls, createMotes, createPrint } from '@/components/explore/scene/memory';

const INTRO_HOLD = 0.5;
const INTRO_MOVE = 3.4;
const EYE = new THREE.Vector3(0, 5.95, 2.3);
const PITCH = -0.105;

function disposeScene(scene: THREE.Scene) {
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat() as THREE.Material[]) {
      if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose();
      material.dispose();
    }
    if (object instanceof THREE.InstancedMesh) object.dispose();
  });
}

export default function MemoryScene() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      queueMicrotask(() => setFailed(true));
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = renderer.domElement;
    canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;opacity:0;transition:opacity 600ms';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'A stylized pier at golden hour, with a photo of Pablo leaning on the railing');
    host.appendChild(canvas);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const time = { value: 0 };
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(HAZE, 70, 520);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 1200);
    camera.rotation.order = 'YXZ';

    const sun = new THREE.DirectionalLight('#ffb366', 2.7);
    // Lit from front-left, as in the photo, so the wood facing the viewer glows.
    sun.position.set(-0.75, 0.45, 0.6);
    scene.add(sun, new THREE.HemisphereLight('#a9c4ec', '#6a4a38', 1.5));

    const sky = createSky();
    const motes = createMotes(time);
    const gulls = createGulls();

    let ready = false;
    let elapsed = 0;
    let dirty = true;
    let disposed = false;
    const print = createPrint(() => {
      if (disposed) return;
      ready = true;
      dirty = true;
      canvas.style.opacity = '1';
    });
    scene.add(sky, createOcean(time), createShore(), createPier(), print.group, motes.points, gulls.group);

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Portrait screens get a taller field of view so the scene isn't cropped to a slit.
      const tan = Math.max(Math.tan(THREE.MathUtils.degToRad(25)), 0.36 / camera.aspect);
      camera.fov = Math.min(76, THREE.MathUtils.radToDeg(2 * Math.atan(tan)));
      camera.updateProjectionMatrix();
      motes.uniforms.uScale.value = (h * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      const wide = THREE.MathUtils.clamp((camera.aspect - 0.6) / 0.8, 0, 1);
      print.group.position.set(0.1 + wide * 0.85, RAIL_TOP + 0.02, RAIL_Z + 0.36);
      print.group.rotation.set(-0.09, -0.06 - wide * 0.1, -0.035, 'YXZ');
      print.group.updateMatrixWorld();
      dirty = true;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    const hover = new THREE.Vector2();
    const look = new THREE.Vector2();
    const smoothHover = new THREE.Vector2();
    const smoothLook = new THREE.Vector2();
    let dragging: { id: number; x: number; y: number } | null = null;

    const onDown = (e: PointerEvent) => {
      dragging = { id: e.pointerId, x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (dragging?.id === e.pointerId) {
        const k = 2.2 / host.clientHeight;
        look.x = THREE.MathUtils.clamp(look.x + (e.clientX - dragging.x) * k, -0.6, 0.6);
        look.y = THREE.MathUtils.clamp(look.y + (e.clientY - dragging.y) * k, -0.14, 0.24);
        dragging.x = e.clientX;
        dragging.y = e.clientY;
        dirty = true;
      } else if (e.pointerType === 'mouse' && !reduced) {
        hover.set((e.clientX / host.clientWidth) * 2 - 1, (e.clientY / host.clientHeight) * 2 - 1);
      }
    };
    const onUp = (e: PointerEvent) => {
      if (dragging?.id === e.pointerId) dragging = null;
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);

    const startPosition = new THREE.Vector3();
    const startRotation = new THREE.Quaternion();
    const endPosition = new THREE.Vector3();
    const endRotation = new THREE.Quaternion();
    const endEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    let previous = performance.now();

    renderer.setAnimationLoop((now: number) => {
      const delta = Math.min(Math.max(now - previous, 0) / 1000, 0.05);
      previous = now;
      if (reduced && !dirty) return;
      dirty = false;
      if (ready) elapsed += delta;
      if (!reduced) time.value += delta;

      const raw = reduced ? 1 : THREE.MathUtils.clamp((elapsed - INTRO_HOLD) / INTRO_MOVE, 0, 1);
      const t = raw * raw * raw * (raw * (raw * 6 - 15) + 10);
      const ease = reduced ? 1 : 1 - Math.exp(-delta * 6);
      smoothHover.lerp(hover, ease);
      smoothLook.lerp(look, reduced ? 1 : 1 - Math.exp(-delta * 12));

      const drift = reduced ? 0 : 1;
      endPosition.set(
        EYE.x + smoothHover.x * 0.22 + Math.sin(time.value * 0.17) * 0.09 * drift,
        EYE.y - smoothHover.y * 0.1 + Math.sin(time.value * 0.23) * 0.04 * drift,
        EYE.z + Math.sin(time.value * 0.11) * 0.08 * drift,
      );
      endEuler.set(
        PITCH + smoothLook.y - smoothHover.y * 0.012,
        smoothLook.x - smoothHover.x * 0.025 + Math.sin(time.value * 0.13) * 0.008 * drift,
        0,
      );
      endRotation.setFromEuler(endEuler);

      // Start square-on to the print, close enough that the photo covers the screen.
      const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const distance = (PHOTO_SIZE * 0.49) / (tan * Math.max(1, camera.aspect));
      print.group.localToWorld(startPosition.set(0, PHOTO_OFFSET_Y, distance));
      startRotation.copy(print.group.quaternion);

      camera.position.lerpVectors(startPosition, endPosition, t);
      camera.quaternion.slerpQuaternions(startRotation, endRotation, t);
      sky.position.copy(camera.position);
      print.glowStrength.value = t * (0.9 + Math.sin(time.value * 1.3) * 0.1);
      motes.uniforms.uOpacity.value = t;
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
      disposeScene(scene);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, []);

  return (
    <main className="fixed inset-0 z-50 overflow-hidden bg-black">
      <div ref={hostRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />
      {failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/pablo_leyva_casual.JPG" alt="Pablo on a pier at golden hour" className="absolute inset-0 h-full w-full object-contain" />
      )}
      <Link
        href="/lab"
        className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] rounded-full bg-black/40 px-4 py-2 text-sm text-white/80 backdrop-blur hover:text-white"
      >
        ← Back
      </Link>
      <p className="pointer-events-none absolute inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] text-center font-display text-sm tracking-wide text-white/70 [text-shadow:0_1px_8px_rgb(0_0_0/0.8)]">
        The pier, golden hour
      </p>
    </main>
  );
}
