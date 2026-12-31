import * as THREE from 'three';
import { seeded } from './structures';

// The polaroid's photo window, in world units.
export const PHOTO_SIZE = 1.14;
export const PHOTO_OFFSET_Y = 0.09;

const glowFragment = /* glsl */ `
  uniform float uStrength;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv - 0.5) * vec2(2.3, 2.5);
    vec2 q = abs(p) - vec2(0.63, 0.73);
    float d = length(max(q, 0.0));
    float a = exp(-d * 7.0) * 0.55 * uStrength;
    gl_FragColor = vec4(1.0, 0.72, 0.4, a);
  }
`;

const uvVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** A glowing polaroid of the real photo, leaning against the railing. */
export function createPrint(onSettled: () => void) {
  const group = new THREE.Group();

  const photo = new THREE.MeshBasicMaterial({ color: '#000000', fog: false });
  const texture = new THREE.TextureLoader().load(
    '/pablo_leyva_casual.JPG',
    () => {
      photo.map = texture;
      photo.color.set('#ffffff');
      photo.needsUpdate = true;
      onSettled();
    },
    undefined,
    onSettled,
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const glowStrength = { value: 1 };
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.3 * 1.75, 1.5 * 1.7),
    new THREE.ShaderMaterial({
      vertexShader: uvVertex,
      fragmentShader: glowFragment,
      uniforms: { uStrength: glowStrength },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glow.position.z = -0.03;

  const card = new THREE.Mesh(
    new THREE.BoxGeometry(1.28, 1.48, 0.02),
    new THREE.MeshBasicMaterial({ color: '#f4ecde', fog: false }),
  );
  card.position.z = -0.012;

  const image = new THREE.Mesh(new THREE.PlaneGeometry(PHOTO_SIZE, PHOTO_SIZE), photo);
  image.position.set(0, PHOTO_OFFSET_Y, 0.001);

  group.add(glow, card, image);
  return { group, glowStrength };
}

const moteVertex = /* glsl */ `
  uniform float uTime;
  uniform float uScale;
  attribute float seed;
  varying float vTwinkle;
  void main() {
    vec3 p = position;
    p.x += mod(uTime * (0.05 + seed * 0.08) + seed * 9.0, 9.0) - 4.5;
    p.y += sin(uTime * 0.4 + seed * 40.0) * 0.18;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vTwinkle = 0.5 + 0.5 * sin(uTime * (0.8 + seed) + seed * 80.0);
    gl_PointSize = uScale * (0.012 + seed * 0.022) / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const moteFragment = /* glsl */ `
  uniform float uOpacity;
  varying float vTwinkle;
  void main() {
    float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(1.0, 0.8, 0.52, a * vTwinkle * uOpacity * 0.6);
  }
`;

/** Dust and spray catching the low light. */
export function createMotes(time: { value: number }) {
  const count = 160;
  const rand = seeded(17);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions.set([0, 4 + rand() * 3.4, -0.5 - rand() * 6], i * 3);
    seeds[i] = rand();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
  const uniforms = { uTime: time, uScale: { value: 800 }, uOpacity: { value: 0 } };
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      vertexShader: moteVertex,
      fragmentShader: moteFragment,
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  points.frustumCulled = false; // positions move in the shader
  return { points, uniforms };
}

export function createGulls() {
  const group = new THREE.Group();
  const wing = new THREE.BufferGeometry();
  wing.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0.16, 0.5, 0.04, -0.02, 0, 0, -0.14, 0.5, 0.04, -0.02, 1.15, 0, 0.2, 0.45, 0, -0.1], 3),
  );
  const material = new THREE.MeshBasicMaterial({ color: '#2d2a38', side: THREE.DoubleSide });
  const birds = [
    { x: -4, y: 10.5, z: -34, size: 0.7, phase: 0 },
    { x: 2, y: 12, z: -40, size: 0.6, phase: 2.1 },
    { x: 6, y: 9, z: -46, size: 0.55, phase: 4 },
  ].map((spec) => {
    const bird = new THREE.Group();
    const right = new THREE.Mesh(wing, material);
    const left = new THREE.Mesh(wing, material);
    left.scale.x = -1;
    bird.add(right, left);
    bird.scale.setScalar(spec.size);
    bird.rotation.x = 0.35;
    group.add(bird);
    return { ...spec, bird, left, right };
  });

  const update = (t: number) => {
    for (const { bird, left, right, x, y, z, phase } of birds) {
      bird.position.set(x + Math.sin(t * 0.11 + phase) * 7, y + Math.sin(t * 0.5 + phase) * 0.4, z + Math.cos(t * 0.11 + phase) * 3);
      // Flap in bursts, glide in between.
      const burst = Math.max(0, Math.sin(t * 0.6 + phase));
      const flap = 0.12 + Math.sin(t * 7 + phase) * 0.45 * burst;
      right.rotation.z = flap;
      left.rotation.z = -flap;
    }
  };
  update(0);
  return { group, update };
}
