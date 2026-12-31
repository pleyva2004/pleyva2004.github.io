import * as THREE from 'three';

export const FIGURE_HEIGHT = 1.75;
const MAX_TEXTURE = 2048;

function texturesOf(material: THREE.Material): THREE.Texture[] {
  return Object.values(material).filter((value): value is THREE.Texture => value instanceof THREE.Texture);
}

/** Redraws oversized textures smaller, before they are first uploaded to the GPU. */
export function downscaleTextures(root: THREE.Object3D) {
  const done = new Set<THREE.Texture['source']>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const texture of [object.material].flat().flatMap(texturesOf)) {
      if (done.has(texture.source)) continue;
      done.add(texture.source);
      const image = texture.image as HTMLImageElement | ImageBitmap | undefined;
      if (!image) continue;
      const k = MAX_TEXTURE / Math.max(image.width, image.height);
      if (k >= 1) continue;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * k);
      canvas.height = Math.round(image.height * k);
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      if (image instanceof ImageBitmap) image.close();
      texture.source.data = canvas;
      texture.needsUpdate = true;
    }
  });
}

/**
 * Which way the model faces, snapped to a quarter turn: shoes reach forward of the ankles.
 * Returns the yaw that turns it to face +Z.
 */
function facingCorrection(root: THREE.Object3D, bounds: THREE.Box3): number {
  const height = bounds.max.y - bounds.min.y;
  const soles = new THREE.Box3();
  const ankles = new THREE.Box3();
  const point = new THREE.Vector3();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const position = object.geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
      const h = (point.y - bounds.min.y) / height;
      if (h < 0.03) soles.expandByPoint(point);
      else if (h > 0.07 && h < 0.13) ankles.expandByPoint(point);
    }
  });
  if (soles.isEmpty() || ankles.isEmpty()) return 0;
  const forward = soles.getCenter(new THREE.Vector3()).sub(ankles.getCenter(point));
  const yaw = Math.atan2(forward.x, forward.z);
  return -Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2);
}

/** Wraps the model so it is FIGURE_HEIGHT tall, faces +Z and has its feet at the origin. */
export function normalizeFigure(model: THREE.Object3D): THREE.Group {
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model, true);
  const yaw = facingCorrection(model, bounds);
  const center = bounds.getCenter(new THREE.Vector3());

  const centered = new THREE.Group();
  centered.position.set(-center.x, -bounds.min.y, -center.z);
  centered.add(model);
  const turned = new THREE.Group();
  turned.rotation.y = yaw;
  turned.scale.setScalar(FIGURE_HEIGHT / (bounds.max.y - bounds.min.y));
  turned.add(centered);
  const figure = new THREE.Group();
  figure.add(turned);
  return figure;
}

/** A soft dark patch that keeps the feet from floating. */
export function createContactShadow(): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(20,10,5,0.65)');
  gradient.addColorStop(1, 'rgba(20,10,5,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.6),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  return shadow;
}

export function disposeObject(root: THREE.Object3D) {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat() as THREE.Material[]) {
      for (const texture of texturesOf(material)) {
        texture.dispose();
        if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close();
      }
      material.dispose();
    }
    if (object instanceof THREE.InstancedMesh) object.dispose();
    if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose();
  });
}
