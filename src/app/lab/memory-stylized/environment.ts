import * as THREE from 'three';

// The visible sun: low and to the left, kept inside a phone's narrow field of view.
export const SUN_DIR = new THREE.Vector3(-0.29, 0.13, -0.95).normalize();
export const HAZE = new THREE.Color('#e9bd9c');
export const SHORE_Z = -150;

const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const skyFragment = /* glsl */ `
  uniform vec3 uSun;
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uLow;
  uniform vec3 uHaze;
  uniform vec3 uGold;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.0);
    vec3 col = mix(uHaze, uLow, smoothstep(0.0, 0.09, h));
    col = mix(col, uMid, smoothstep(0.07, 0.24, h));
    col = mix(col, uZenith, smoothstep(0.2, 0.7, h));
    float s = max(dot(d, uSun), 0.0);
    col = mix(col, uGold, pow(s, 10.0) * 0.6 * (1.0 - smoothstep(0.1, 0.5, h)));
    col += uGold * pow(s, 220.0) * 0.55;
    col += vec3(1.0, 0.86, 0.6) * smoothstep(0.99955, 0.99975, s);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export function createSky(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    vertexShader: skyVertex,
    fragmentShader: skyFragment,
    uniforms: {
      uSun: { value: SUN_DIR },
      uZenith: { value: new THREE.Color('#1f4f93') },
      uMid: { value: new THREE.Color('#6f9fd0') },
      uLow: { value: new THREE.Color('#c3c6cf') },
      uHaze: { value: HAZE },
      uGold: { value: new THREE.Color('#ffc47a') },
    },
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 20), material);
  sky.renderOrder = -1;
  return sky;
}

const oceanVertex = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    float near = 1.0 - smoothstep(20.0, 90.0, length(world.xz));
    world.y += near * (
      0.22 * sin(world.x * 0.23 + world.z * 0.41 + uTime * 1.1) +
      0.12 * sin(world.x * -0.57 + world.z * 0.66 + uTime * 1.5)
    );
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const oceanFragment = /* glsl */ `
  uniform float uTime;
  uniform float uShore;
  uniform vec3 uSun;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uReflect;
  uniform vec3 uHaze;
  uniform vec3 uGold;
  varying vec3 vWorld;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
  }
  // Slope of one travelling sine wave.
  vec2 wave(vec2 p, vec2 dir, float freq, float speed, float amp) {
    return dir * cos(dot(dir, p) * freq + uTime * speed) * amp * freq;
  }

  void main() {
    vec2 p = vWorld.xz;
    vec3 toEye = cameraPosition - vWorld;
    float dist = length(toEye);
    vec3 view = toEye / dist;
    // Fine ripples fade with distance so the far water doesn't shimmer.
    float detail = 1.0 - smoothstep(15.0, 110.0, dist);
    vec2 warp = p + vec2(noise(p * 0.21), noise(p * 0.21 + 7.3)) * 2.6;
    vec2 slope = wave(warp, normalize(vec2(0.25, 1.0)), 0.55, 1.1, 0.13)
      + wave(warp, normalize(vec2(-0.6, 0.8)), 1.05, 1.5, 0.06)
      + detail * (wave(warp, normalize(vec2(0.8, 0.6)), 2.3, 2.2, 0.026)
                + wave(warp, normalize(vec2(-0.9, 0.3)), 4.1, 2.9, 0.012));
    slope += detail * (vec2(noise(p * 2.7 + uTime * 0.6), noise(p * 2.7 - uTime * 0.5)) - 0.5) * 0.22;
    slope *= mix(0.35, 1.0, 1.0 - smoothstep(40.0, 200.0, dist));
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));

    float fresnel = pow(1.0 - max(dot(n, view), 0.0), 4.0);
    vec3 col = mix(uDeep, uShallow, clamp(slope.y * 1.6 + 0.35, 0.0, 1.0));
    col = mix(col, uReflect, clamp(fresnel * 0.85, 0.0, 1.0));

    vec3 r = reflect(-view, n);
    float s = max(dot(r, uSun), 0.0);
    float sparkle = 0.35 + 1.3 * smoothstep(0.55, 0.9, noise(p * 3.1 + uTime * 1.4));
    col += uGold * (pow(s, 260.0) * 2.4 * sparkle + pow(s, 24.0) * 0.18);

    float cap = noise(p * vec2(0.09, 0.3) + vec2(uTime * 0.07, uTime * 0.16));
    float grain = noise(p * vec2(1.3, 2.6) - uTime * 0.3);
    float foam = smoothstep(0.76, 0.9, cap) * smoothstep(0.45, 0.8, grain) * detail;
    // Surf rolling in along the beach.
    float surfZ = vWorld.z - uShore + noise(vec2(p.x * 0.12, uTime * 0.25)) * 3.0;
    float surf = (1.0 - smoothstep(1.0, 16.0, surfZ))
      * smoothstep(0.35, 0.95, sin(surfZ * 0.9 - uTime * 1.3) * 0.5 + 0.5);
    col = mix(col, vec3(0.85, 0.76, 0.68), clamp(foam * 0.7 + surf * 0.75, 0.0, 1.0));

    col = mix(col, uHaze, smoothstep(90.0, 520.0, dist) * 0.85);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export function createOcean(time: { value: number }): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(2, 1, 96, 120);
  // Pack vertices near the pier, where waves are actually visible as geometry.
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i);
    const v = 0.5 - pos.getY(i);
    pos.setXYZ(i, u * (30 + 370 * u * u), 0, 14 - v * v * (14 - SHORE_Z));
  }
  geometry.computeBoundingSphere();
  const material = new THREE.ShaderMaterial({
    vertexShader: oceanVertex,
    fragmentShader: oceanFragment,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: time,
      uShore: { value: SHORE_Z },
      uSun: { value: SUN_DIR },
      uDeep: { value: new THREE.Color('#0b2445') },
      uShallow: { value: new THREE.Color('#1d4a70') },
      uReflect: { value: new THREE.Color('#8ea6c4') },
      uHaze: { value: HAZE },
      uGold: { value: new THREE.Color('#ffb866') },
    },
  });
  return new THREE.Mesh(geometry, material);
}
