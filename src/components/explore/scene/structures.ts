import * as THREE from 'three';
import { SHORE_Z } from './environment';

export const RAIL_TOP = 4.95;
export const RAIL_Z = -1.45;
const DECK_Y = 3.6;

// Deterministic, so the town and the wood look the same on every visit.
export function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function woodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const rand = seeded(11);
  ctx.fillStyle = '#c9a57e';
  ctx.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 90; i++) {
    const y = rand() * 128;
    ctx.strokeStyle = rand() > 0.3 ? `rgba(80,45,20,${0.12 + rand() * 0.3})` : 'rgba(255,230,190,0.25)';
    ctx.lineWidth = 0.6 + rand() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(170, y + rand() * 10 - 5, 340, y + rand() * 10 - 5, 512, y + rand() * 6 - 3);
    ctx.stroke();
  }
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = 'rgba(70,38,16,0.55)';
    ctx.beginPath();
    ctx.ellipse(rand() * 512, rand() * 128, 6 + rand() * 9, 3 + rand() * 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

type Placement = { p: [number, number, number]; s: [number, number, number]; r?: [number, number, number]; c?: string };

function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, items: Placement[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  items.forEach((item, i) => {
    dummy.position.set(...item.p);
    dummy.scale.set(...item.s);
    dummy.rotation.set(...(item.r ?? [0, 0, 0]));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (item.c) mesh.setColorAt(i, color.set(item.c));
  });
  mesh.computeBoundingSphere();
  return mesh;
}

/** Foreground railing and deck, the pier running out on the left, and its lamp posts. */
export function createPier(): THREE.Group {
  const group = new THREE.Group();
  const rand = seeded(5);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const wood = new THREE.MeshLambertMaterial({ map: woodTexture() });
  const tones = ['#ffffff', '#f1ddc4', '#ffe9cf', '#d9c3a8', '#fff3e0'];
  const tone = () => tones[Math.floor(rand() * tones.length)];
  const planks: Placement[] = [];
  // A vertical member is a plank stood on end, so the grain runs up it.
  const post = (x: number, y: number, z: number, height: number, width: number, depth = width) =>
    planks.push({ p: [x, y, z], s: [height, width, depth], r: [0, 0, Math.PI / 2], c: tone() });

  const bay = 2.3;
  for (let i = -5; i <= 4; i++) {
    const x = i * bay + bay / 2;
    planks.push({ p: [x, RAIL_TOP - 0.07, RAIL_Z], s: [bay - 0.015, 0.14, 0.34], c: tone() });
    planks.push({ p: [x, RAIL_TOP - 0.31, RAIL_Z + 0.05], s: [bay - 0.02, 0.26, 0.09], c: tone() });
    planks.push({ p: [x, RAIL_TOP - 0.72, RAIL_Z + 0.05], s: [bay - 0.03, 0.22, 0.09], c: tone() });
    planks.push({ p: [x, RAIL_TOP - 1.09, RAIL_Z + 0.05], s: [bay - 0.02, 0.2, 0.09], c: tone() });
    post(i * bay + 0.4, DECK_Y + 0.6, RAIL_Z - 0.07, 1.34, 0.2, 0.16);
  }
  for (let i = 0; i < 12; i++) {
    planks.push({ p: [0, DECK_Y - 0.06, RAIL_Z + 0.2 + i * 0.4], s: [24, 0.12, 0.37], c: '#b89d84' });
  }

  // The far pier: a straight run from beside the viewer toward the town.
  const start = new THREE.Vector3(-7.4, 3.1, -7);
  const end = new THREE.Vector3(-20, 3.1, -118);
  const along = end.clone().sub(start);
  const length = along.length();
  along.normalize();
  const yaw = Math.atan2(-along.z, along.x);
  const side = new THREE.Vector3(-along.z, 0, along.x); // toward the open water on the right
  const at = (d: number, off: number) => start.clone().addScaledVector(along, d).addScaledVector(side, off);
  const beam = (d: number, off: number, y: number, len: number, h: number, w: number, c: string) => {
    const v = at(d, off);
    planks.push({ p: [v.x, y, v.z], s: [len, h, w], r: [0, yaw, 0], c });
  };
  beam(length / 2, -1.4, start.y, length, 0.4, 3.2, '#a68a70');
  const piles: Placement[] = [];
  for (let d = 0; d < length; d += 3.4) {
    for (const off of [0.15, -1.4, -2.9]) {
      const v = at(d, off);
      piles.push({ p: [v.x, start.y / 2 - 0.5, v.z], s: [1, start.y + 1, 1], r: [0, 0, (rand() - 0.5) * 0.14] });
    }
    for (const off of [0.15, -2.9]) {
      const v = at(d, off);
      post(v.x, start.y + 0.75, v.z, 1.1, 0.14);
    }
  }
  for (const off of [0.15, -2.9]) {
    beam(length / 2, off, start.y + 1.3, length, 0.13, 0.18, '#d6b18a');
    beam(length / 2, off, start.y + 0.82, length, 0.09, 0.1, '#b89878');
  }
  const pileGeometry = new THREE.CylinderGeometry(0.13, 0.17, 1, 7);
  group.add(instanced(pileGeometry, new THREE.MeshLambertMaterial({ color: '#4a3527' }), piles));
  group.add(instanced(box, wood, planks));

  const iron = new THREE.MeshLambertMaterial({ color: '#161a1f' });
  const glass = new THREE.MeshBasicMaterial({ color: '#ffd28a' });
  const pole = new THREE.CylinderGeometry(0.06, 0.1, 4.4, 8);
  const arm = new THREE.TorusGeometry(0.36, 0.045, 6, 16, Math.PI);
  const shade = new THREE.ConeGeometry(0.3, 0.26, 10);
  const bulb = new THREE.SphereGeometry(0.13, 10, 8);
  for (const d of [8, 30]) {
    const lamp = new THREE.Group();
    lamp.position.copy(at(d, 0.15));
    lamp.position.y = start.y;
    const parts: [THREE.BufferGeometry, THREE.Material, number, number][] = [
      [pole, iron, 0, 2.2],
      [arm, iron, 0.36, 4.4],
      [shade, iron, 0.72, 4.3],
      [bulb, glass, 0.72, 4.12],
    ];
    for (const [geometry, material, x, y] of parts) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, 0);
      lamp.add(mesh);
    }
    group.add(lamp);
  }
  return group;
}

function ridge(seed: number, z: number, base: number, amp: number, color: string): THREE.Mesh {
  const rand = seeded(seed);
  const shape = new THREE.Shape();
  shape.moveTo(-460, -2);
  for (let x = -460; x <= 460; x += 20) {
    // Low on the left, where the sun sets, rising toward the right.
    const rise = 0.55 + 0.45 * THREE.MathUtils.smoothstep(x, -80, 180);
    shape.lineTo(x, (base + Math.sin(x * 0.021 + seed) * amp * 0.5 + rand() * amp * 0.5) * rise);
  }
  shape.lineTo(460, -2);
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color, fog: false }));
  mesh.position.z = z;
  return mesh;
}

function frondGeometry(): THREE.BufferGeometry {
  const points: number[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const mid = [c * 1.5, 0.55, s * 1.5];
    const tip = [c * 2.8, -0.75, s * 2.8];
    const left = [mid[0] - s * 0.45, mid[1] - 0.2, mid[2] + c * 0.45];
    const right = [mid[0] + s * 0.45, mid[1] - 0.2, mid[2] - c * 0.45];
    points.push(0, 0, 0, ...left, ...mid, 0, 0, 0, ...mid, ...right, ...left, ...tip, ...mid, ...mid, ...tip, ...right);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return geometry;
}

/** The beach town across the water: hills, sand, white blocks with lit windows, palms. */
export function createShore(): THREE.Group {
  const group = new THREE.Group();
  const rand = seeded(29);
  const box = new THREE.BoxGeometry(1, 1, 1);

  group.add(ridge(3, -290, 17, 9, '#a79aae'));
  group.add(ridge(8, -235, 9, 7, '#7d6b72'));

  const land: Placement[] = [
    { p: [0, 0.3, SHORE_Z - 5], s: [700, 1.4, 10], c: '#d9a878' },
    { p: [0, 0.8, SHORE_Z - 34], s: [700, 2.8, 48], c: '#6b4f43' },
  ];
  const walls = ['#fff1dc', '#f6dfc0', '#ffffff', '#e9c9a6', '#cfe0d6'];
  const blocks: Placement[] = [];
  const windows: Placement[] = [];
  for (const [z, base] of [[SHORE_Z - 13, 1], [SHORE_Z - 30, 3]]) {
    for (let x = -105; x < 115; ) {
      const w = 4 + rand() * 9;
      const h = 2.6 + rand() * 4.2;
      const cx = x + w / 2;
      blocks.push({ p: [cx, base + h / 2, z], s: [w, h, 5], c: walls[Math.floor(rand() * walls.length)] });
      blocks.push({ p: [cx, base + h + 0.2, z], s: [w + 0.5, 0.4, 5.4], c: rand() > 0.5 ? '#a95f45' : '#8d7568' });
      for (let wy = base + 1.1; wy < base + h - 0.5; wy += 1.6) {
        for (let wx = x + 0.9; wx < x + w - 0.6; wx += 1.3) {
          if (rand() > 0.3) {
            windows.push({ p: [wx, wy, z + 2.56], s: [0.55, 0.75, 0.1], c: rand() > 0.55 ? '#ffc56e' : '#5b4a52' });
          }
        }
      }
      x += w + 0.4 + rand() * 2.2;
    }
  }
  group.add(instanced(box, new THREE.MeshLambertMaterial(), [...land, ...blocks]));
  group.add(instanced(box, new THREE.MeshBasicMaterial(), windows));

  const trunks: Placement[] = [];
  const crowns: Placement[] = [];
  for (let i = 0; i < 34; i++) {
    const x = -55 + rand() * 135;
    const z = SHORE_Z - 7 - rand() * 16;
    const h = 7 + rand() * 7;
    const lean = (rand() - 0.5) * 0.12;
    trunks.push({ p: [x, 1 + h / 2, z], s: [1, h, 1], r: [0, 0, lean] });
    const k = 0.65 + rand() * 0.35;
    crowns.push({ p: [x - Math.sin(lean) * (h / 2), 1 + h, z], s: [k, k, k], r: [0, rand() * 6, 0] });
  }
  const palm = new THREE.MeshBasicMaterial({ color: '#3a2f38', side: THREE.DoubleSide });
  group.add(instanced(new THREE.CylinderGeometry(0.16, 0.3, 1, 5), palm, trunks));
  group.add(instanced(frondGeometry(), palm, crowns));
  return group;
}
