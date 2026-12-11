import * as THREE from 'three';
import { coastZ, WORLD_LENGTH, ISLANDS } from './coastline';

/**
 * Terreno low-poly condensado da costa do Rio.
 * Pipeline pronto para heightmap real: substitua heightAt() por amostragem SRTM/GeoJSON.
 * Silhuetas icônicas modeladas como cones/maciços estilizados sobre a faixa costeira.
 */

function smoothstep(a: number, b: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function heightAt(x: number, z: number): number {
  const cz = coastZ(x);
  const inland = cz - z; // >0 terra adentro
  if (inland <= 0) return -3 - Math.min(6, -inland * 0.02);
  let h = smoothstep(0, 90, inland) * 7;
  // Maciços icônicos (gaussianas alongadas)
  const peaks: [number, number, number, number, number][] = [
    // x, zCentro, altura, raioX, raioZ
    [300, -520, 250, 420, 300],   // Pedra da Gávea
    [1150, -480, 180, 380, 280],  // Pedra Bonita
    [1600, -430, 210, 300, 260],  // Dois Irmãos
    [3350, -560, 230, 520, 340],  // Corcovado (fundo)
    [4120, -260, 150, 200, 200],  // Morro da Urca
    [4250, -180, 230, 170, 180],  // Pão de Açúcar
    [700, -420, 120, 300, 240],   // Joatinga encosta
    [2500, -380, 110, 420, 260],  // Ipanema fundo
  ];
  for (const [px, pz, ph, rx, rz] of peaks) {
    const d2 = Math.pow((x - px) / rx, 2) + Math.pow((z - pz) / rz, 2);
    h += ph * Math.exp(-d2 * 1.6);
  }
  // Dois Irmãos: dois picos gêmeos
  h += 60 * Math.exp(-(Math.pow((x - 1520) / 90, 2) + Math.pow((z + 430) / 90, 2)));
  h += 60 * Math.exp(-(Math.pow((x - 1700) / 90, 2) + Math.pow((z + 430) / 90, 2)));
  // Ruído low-poly
  h += Math.sin(x * 0.021) * Math.cos(z * 0.017) * 4 * smoothstep(0, 60, inland);
  return h;
}

const sandMat = new THREE.MeshStandardMaterial({ color: 0xe8d5a8, roughness: 1, flatShading: true });
const grassMat = new THREE.MeshStandardMaterial({ color: 0x4a7c59, roughness: 1, flatShading: true });
const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 1, flatShading: true });

export function createTerrain(): THREE.Group {
  const group = new THREE.Group();
  const W = WORLD_LENGTH + 900;
  const D = 1150;
  const segX = 150, segZ = 64;
  const geo = new THREE.PlaneGeometry(W, D, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cSand = new THREE.Color(0xe8d5a8);
  const cGrass = new THREE.Color(0x4a7c59);
  const cRock = new THREE.Color(0x8a8378);
  const cForest = new THREE.Color(0x2e5a3e);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    const wx = lx + WORLD_LENGTH / 2 - 200;
    const wz = lz - 420;
    const h = heightAt(wx, wz);
    pos.setY(i, h);
    pos.setX(i, wx);
    pos.setZ(i, wz);
    if (h < 4) tmp.copy(cSand);
    else if (h < 45) tmp.copy(cGrass).lerp(cSand, 1 - (h - 4) / 41);
    else if (h < 120) tmp.copy(cForest).lerp(cGrass, 1 - (h - 45) / 75);
    else tmp.copy(cRock).lerp(cForest, Math.max(0, 1 - (h - 120) / 120));
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
  const terrain = new THREE.Mesh(geo, mat);
  terrain.receiveShadow = true;
  group.add(terrain);
  void sandMat; void grassMat; void rockMat;

  // Ilhas Cagarras (cones rochosos)
  for (const isl of ISLANDS) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(isl.r, isl.r * 0.9, 7), rockMat);
    cone.position.set(isl.x, isl.r * 0.28, isl.z);
    cone.rotation.y = isl.x * 0.01;
    cone.castShadow = true;
    group.add(cone);
    const green = new THREE.Mesh(new THREE.ConeGeometry(isl.r * 0.55, isl.r * 0.5, 7), grassMat);
    green.position.set(isl.x, isl.r * 0.62, isl.z);
    group.add(green);
  }

  // Quebra-Mar da Barra (molhe de pedras)
  const breakwater = new THREE.Mesh(new THREE.BoxGeometry(150, 4, 14), rockMat);
  breakwater.position.set(-30, 1, 30);
  breakwater.rotation.y = 0.5;
  group.add(breakwater);

  // Pedra do Arpoador + Forte de Copacabana + Pedra do Leme (rochas costeiras)
  const rocks: [number, number, number][] = [[2850, 40, 26], [3050, -60, 30], [3780, 30, 24]];
  for (const [rx, rz, rr] of rocks) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rr, 0), rockMat);
    rock.position.set(rx, rr * 0.25, rz);
    rock.scale.y = 0.55;
    rock.castShadow = true;
    group.add(rock);
  }
  return group;
}

/** Cristo Redentor estilizado no Corcovado. */
export function createChrist(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.9 });
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(6, 8, 10, 8), mat);
  pedestal.position.y = 5;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.4, 16, 8), mat);
  body.position.y = 18;
  const arms = new THREE.Mesh(new THREE.BoxGeometry(20, 2.2, 2.2), mat);
  arms.position.y = 23;
  const head = new THREE.Mesh(new THREE.SphereGeometry(2.4, 10, 8), mat);
  head.position.y = 28;
  g.add(pedestal, body, arms, head);
  g.position.set(3350, heightAt(3350, -560) + 4, -560);
  return g;
}

/** Pão de Açúcar + Morro da Urca com bondinho animado. */
export function createSugarloaf(): { group: THREE.Group; cableCar: THREE.Group } {
  const group = new THREE.Group();
  const rock = new THREE.MeshStandardMaterial({ color: 0x9a8f7d, roughness: 1, flatShading: true });
  const urca = new THREE.Mesh(new THREE.ConeGeometry(120, 150, 8), rock);
  urca.position.set(4120, 60, -260);
  const sugar = new THREE.Mesh(new THREE.ConeGeometry(95, 230, 8), rock);
  sugar.position.set(4250, 100, -180);
  sugar.castShadow = true;
  group.add(urca, sugar);

  const cableCar = new THREE.Group();
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(7, 5, 7), new THREE.MeshStandardMaterial({ color: 0xd94f30, roughness: 0.5 }));
  const roof = new THREE.Mesh(new THREE.BoxGeometry(8, 1, 8), new THREE.MeshStandardMaterial({ color: 0x333333 }));
  roof.position.y = 3;
  cableCar.add(cabin, roof);
  group.add(cableCar);
  return { group, cableCar };
}
