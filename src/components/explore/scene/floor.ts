import * as THREE from 'three';
import { RAIL_TOP, RAIL_Z } from './structures';

// B's deck sits 1.35 below the rail, chest-high on a 1.75 m figure. A raised floor puts the rail at his elbow.
export const FLOOR_Y = RAIL_TOP - 1.1;

/** B's deck again, raised, sharing B's wood material. */
export function createFloor(pier: THREE.Group): THREE.Group {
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
