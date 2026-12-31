'use client';

import { useEffect, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { HAZE, SUN_DIR, createOcean, createSky } from './scene/environment';
import { RAIL_Z, createPier, createShore } from './scene/structures';
import { createGulls, createMotes } from './scene/memory';
import { createContactShadow, disposeObject, downscaleTextures, normalizeFigure } from './scene/figure';
import { FLOOR_Y, createFloor } from './scene/floor';
import type { SceneStatus } from './types';

const FIGURE_URLS = ['/explore/pier-figure.glb', '/lab/pier-figure.glb'];
const FIGURE_X = 0.15;
const FIGURE_Z = RAIL_Z + 0.38;
const FIGURE_TURN = 0.2;

const INTRO_HOLD = 0.6;
const INTRO_MOVE = 3.5;
const PITCH = 0.2;
// The part of the scene the square photo spans, used to line the first frame up with it.
const PHOTO_HEIGHT = 1.86;
const PHOTO_CENTER = 1.43;
const LOOK_HEIGHT = 1.05;

// Where the desktop story card ends, in CSS pixels (md:left-12 + md:w-[26rem]).
const CARD_RIGHT = 464;
const WIDE = 768;

/** The framing for a page of the story. Page 0, the intro card, is where the pull-back lands. */
function framing(page: number) {
  return {
    azimuth: THREE.MathUtils.degToRad(15) * Math.sin(page * 2.4),
    pitch: 0.05 * Math.sin(page * 1.3),
    zoom: 1 + 0.09 * Math.sin(page * 1.7),
  };
}

type Props = {
  pageRef: RefObject<number>;
  pageCount: number;
  status: SceneStatus;
  onStatus: (status: SceneStatus) => void;
  onIntroDone: () => void;
};

export default function SceneBackdrop({ pageRef, pageCount, status, onStatus, onIntroDone }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    const photo = photoRef.current;
    if (!host || !photo) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      queueMicrotask(() => onStatus('failed'));
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = renderer.domElement;
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Pablo, rebuilt in 3D, standing at a pier railing at golden hour');
    host.appendChild(canvas);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const time = { value: 0 };
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(HAZE, 70, 520);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 1200);

    const key = new THREE.DirectionalLight('#ffb366', 2.7);
    key.position.set(-0.75, 0.45, 0.6);
    const fill = new THREE.DirectionalLight('#8fb4f0', 0.35);
    fill.position.set(0.8, 0.5, 0.5);
    const rim = new THREE.DirectionalLight('#ffc98a', 2.2);
    rim.position.copy(SUN_DIR).setY(0.35);
    scene.add(key, fill, rim, new THREE.HemisphereLight('#a9c4ec', '#6a4a38', 1.5));
    const noonKey = key.color.clone();
    const duskKey = new THREE.Color('#ff955c');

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
    let introDone = false;
    let dirty = true;
    let elapsed = 0;

    const addFigure = (gltf: GLTF) => {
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
      figure.rotation.y = FIGURE_TURN;
      scene.add(figure);
      ready = true;
      dirty = true;
      onStatus('ready');
    };

    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const load = (index: number) => {
      loader.load(FIGURE_URLS[index], addFigure, undefined, () => {
        if (disposed) return;
        if (index + 1 < FIGURE_URLS.length) load(index + 1);
        else onStatus('failed');
      });
    };
    load(0);

    let tan = 0.466;
    let distance = 3.2;
    let width = 0;
    let height = 0;
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      width = w;
      height = h;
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

    const target = new THREE.Vector3();
    const view = framing(0);
    let light = 0;
    let previous = performance.now();

    renderer.setAnimationLoop((now: number) => {
      const delta = Math.min(Math.max(now - previous, 0) / 1000, 0.05);
      previous = now;
      if (reduced && !dirty) return;
      dirty = false;
      if (ready) elapsed += delta;
      if (!reduced) time.value += delta;

      const progress = reduced ? 1 : THREE.MathUtils.clamp((elapsed - INTRO_HOLD) / INTRO_MOVE, 0, 1);
      const t = progress * progress * progress * (progress * (progress * 6 - 15) + 10);
      if (ready) {
        photo.style.opacity = String(reduced ? 0 : 1 - THREE.MathUtils.smoothstep(progress, 0, 0.55));
        if (!introDone && progress > 0.85) {
          introDone = true;
          onIntroDone();
        }
      }

      const page = reduced ? 0 : pageRef.current;
      const goal = framing(page);
      const ease = 1 - Math.exp(-delta * 2.2);
      view.azimuth += (goal.azimuth - view.azimuth) * ease;
      view.pitch += (goal.pitch - view.pitch) * ease;
      view.zoom += (goal.zoom - view.zoom) * ease;
      // The sun sinks a little as the story goes on.
      light += (page / Math.max(pageCount - 1, 1) - light) * ease;
      key.color.lerpColors(noonKey, duskKey, light);
      key.intensity = 2.7 - 0.5 * light;
      rim.intensity = 2.2 + 0.7 * light;

      const drift = reduced ? 0 : Math.sin(Math.max(elapsed - INTRO_HOLD - INTRO_MOVE, 0) * 0.22) * 0.05;
      const azimuth = (view.azimuth + drift) * t;
      const pitch = (PITCH + view.pitch) * t;
      const startDistance = PHOTO_HEIGHT / (2 * tan * Math.max(1, camera.aspect));
      const radius = THREE.MathUtils.lerp(startDistance, distance * view.zoom, t);
      target.set(FIGURE_X, FLOOR_Y + THREE.MathUtils.lerp(PHOTO_CENTER, LOOK_HEIGHT, t), FIGURE_Z);
      camera.position.set(
        target.x + Math.sin(azimuth) * Math.cos(pitch) * radius,
        target.y + Math.sin(pitch) * radius,
        target.z + Math.cos(azimuth) * Math.cos(pitch) * radius,
      );
      camera.lookAt(target);
      // Make room for the card: he moves right on wide screens and up on phones.
      if (width) {
        const wide = width >= WIDE;
        const right = wide ? Math.min(CARD_RIGHT / 2 / width, 0.22) : 0;
        const up = wide ? 0 : 0.05;
        camera.setViewOffset(width, height, -right * width * t, up * height * t, width, height);
      }
      sky.position.copy(camera.position);
      gulls.update(time.value);
      renderer.render(scene, camera);
    });

    return () => {
      disposed = true;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      disposeObject(scene);
      environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [pageRef, pageCount, onStatus, onIntroDone]);

  return (
    <>
      <div ref={hostRef} className="absolute inset-0" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={photoRef}
        src="/pablo_leyva_casual.JPG"
        alt={status === 'failed' ? 'Pablo on a pier at golden hour' : ''}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
      />
    </>
  );
}
