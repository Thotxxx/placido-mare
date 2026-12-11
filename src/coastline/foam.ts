import * as THREE from 'three';
import { coastZ, WORLD_LENGTH, ISLANDS } from './coastline';

/**
 * Faixa contínua de espuma/arrebentação na linha de 50 m da costa e ao redor
 * das ilhas. Construída como fita (ribbon) seguindo o SDF: para cada x, o ponto
 * a 50 m da costa; ao redor das ilhas, anéis.
 */
export function createFoamLine(): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const STEP = 22;
  let vi = 0;
  const halfW = 9;
  for (let x = -80; x <= WORLD_LENGTH + 120; x += STEP) {
    const cz = coastZ(x) + 50;
    positions.push(x, 0.55, cz - halfW, x, 0.55, cz + halfW);
    uvs.push(x / STEP, 0, x / STEP, 1);
    if (vi >= 2) {
      const a = vi - 2, b = vi - 1, c = vi, d = vi + 1;
      indices.push(a, b, c, b, d, c);
    }
    vi += 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float across = sin(vUv.y * 3.14159);
        float flow = sin(vUv.x * 2.2 - uTime * 2.2) * 0.5 + 0.5;
        float flow2 = sin(vUv.x * 5.7 - uTime * 3.4 + vUv.y * 4.0) * 0.5 + 0.5;
        float a = across * (0.35 + flow * 0.4 + flow2 * 0.25);
        gl_FragColor = vec4(vec3(0.97, 0.99, 1.0), a * 0.85);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return { mesh, material };
}

export function createIslandFoam(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false });
  for (const isl of ISLANDS) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(isl.r + 42, isl.r + 58, 40), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(isl.x, 0.5, isl.z);
    ring.renderOrder = 2;
    group.add(ring);
  }
  return group;
}
