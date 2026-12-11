import * as THREE from 'three';
import { coastZ, WORLD_LENGTH } from './coastline';
import { heightAt } from './terrain';

/**
 * Orla urbana instanciada: prédios (InstancedMesh) com janelas emissivas que
 * acendem ao entardecer, calçadão, guarda-sóis coloridos e iluminação pública.
 */

export interface CityRig {
  group: THREE.Group;
  setNightFactor: (f: number) => void; // 0 dia → 1 noite
  update: (t: number) => void;
}

export function createCity(): CityRig {
  const group = new THREE.Group();

  // ── Prédios da orla (instanciados) ──
  const buildingGeo = new THREE.BoxGeometry(1, 1, 1);
  buildingGeo.translate(0, 0.5, 0);
  const buildingMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.85 });
  const COUNT = 420;
  const buildings = new THREE.InstancedMesh(buildingGeo, buildingMat, COUNT);
  buildings.castShadow = true;
  buildings.receiveShadow = true;

  // Janelas emissivas: plano instanciado na fachada voltada ao mar
  const windowGeo = new THREE.PlaneGeometry(0.7, 0.9);
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x2a3a44, emissive: 0xffc873, emissiveIntensity: 0, roughness: 0.4,
  });
  const WINDOWS_PER = 14;
  const windows = new THREE.InstancedMesh(windowGeo, windowMat, COUNT * WINDOWS_PER);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let bi = 0;
  let wi = 0;
  const palette = [0xe8e2d4, 0xd8cfbc, 0xc9bfa8, 0xe2ddd2, 0xbfae94, 0xd4c8b0];
  for (let x = 180; x < WORLD_LENGTH - 250 && bi < COUNT; x += 26) {
    // Densidade maior em Leblon/Ipanema/Copacabana
    const density = (x > 1800 && x < 3900) ? 1 : 0.45;
    if (Math.random() > density) continue;
    const cz = coastZ(x);
    const bz = cz - 55 - Math.random() * 40;
    const h = heightAt(x, bz);
    const w = 14 + Math.random() * 10;
    const d = 14 + Math.random() * 8;
    const bh = 18 + Math.random() * 42 * (x > 1800 && x < 3900 ? 1.3 : 0.7);
    dummy.position.set(x, Math.max(2, h - 1), bz);
    dummy.scale.set(w, bh, d);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    buildings.setMatrixAt(bi, dummy.matrix);
    buildings.setColorAt(bi, color.setHex(palette[bi % palette.length]));
    // Janelas na fachada sul (mar)
    for (let k = 0; k < WINDOWS_PER; k++) {
      const col = k % 5;
      const row = Math.floor(k / 5);
      dummy.position.set(
        x - w / 2 + (col + 0.5) * (w / 5),
        Math.max(2, h - 1) + 3 + row * (bh / 3.2),
        bz + d / 2 + 0.06,
      );
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      windows.setMatrixAt(wi++, dummy.matrix);
    }
    bi++;
  }
  buildings.count = bi;
  windows.count = wi;
  group.add(buildings, windows);

  // ── Calçadão (faixa clara ao longo da orla) ──
  const boardwalkPts: THREE.Vector3[] = [];
  for (let x = 120; x <= WORLD_LENGTH - 200; x += 60) {
    boardwalkPts.push(new THREE.Vector3(x, 2.2, coastZ(x) - 18));
  }
  const boardwalkCurve = new THREE.CatmullRomCurve3(boardwalkPts);
  const boardwalkGeo = new THREE.TubeGeometry(boardwalkCurve, 120, 5, 4, false);
  const boardwalk = new THREE.Mesh(boardwalkGeo, new THREE.MeshStandardMaterial({ color: 0xe6ddc8, roughness: 1 }));
  boardwalk.scale.y = 0.18;
  boardwalk.position.y = 1.2;
  group.add(boardwalk);

  // ── Guarda-sóis coloridos (instanciados) ──
  const umbrellaGeo = new THREE.ConeGeometry(1.6, 0.7, 8);
  const umbrellaMat = new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true });
  const UMB = 260;
  const umbrellas = new THREE.InstancedMesh(umbrellaGeo, umbrellaMat, UMB);
  const umbColors = [0xe63946, 0xf4842b, 0x1d8e6e, 0x274690, 0xf2c14e, 0xe8e2d4, 0x8e2f4f];
  for (let i = 0; i < UMB; i++) {
    const x = 200 + Math.random() * (WORLD_LENGTH - 500);
    const z = coastZ(x) - 6 - Math.random() * 14;
    dummy.position.set(x, 3.4, z);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set((Math.random() - 0.5) * 0.3, Math.random() * Math.PI, (Math.random() - 0.5) * 0.3);
    dummy.updateMatrix();
    umbrellas.setMatrixAt(i, dummy.matrix);
    umbrellas.setColorAt(i, color.setHex(umbColors[i % umbColors.length]));
  }
  group.add(umbrellas);

  // ── Postes de luz (esferas emissivas instanciadas) ──
  const lampGeo = new THREE.SphereGeometry(0.55, 8, 6);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff2cc, emissive: 0xffd98a, emissiveIntensity: 0 });
  const LAMPS = 160;
  const lamps = new THREE.InstancedMesh(lampGeo, lampMat, LAMPS);
  for (let i = 0; i < LAMPS; i++) {
    const x = 160 + (i / LAMPS) * (WORLD_LENGTH - 400);
    dummy.position.set(x, 7, coastZ(x) - 16);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    lamps.setMatrixAt(i, dummy.matrix);
  }
  group.add(lamps);

  return {
    group,
    setNightFactor(f: number) {
      windowMat.emissiveIntensity = f * 1.6;
      lampMat.emissiveIntensity = f * 2.2;
    },
    update(_t: number) { /* estático; luzes via setNightFactor */ },
  };
}

/** Nuvens 3D estilizadas (grupos de esferas achatadas) deslizando sobre os morros. */
export function createClouds(): { group: THREE.Group; update: (dt: number, windDirRad: number) => void } {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, transparent: true, opacity: 0.92 });
  const clouds: THREE.Mesh[] = [];
  for (let i = 0; i < 16; i++) {
    const cloud = new THREE.Group();
    const n = 4 + Math.floor(Math.random() * 4);
    for (let k = 0; k < n; k++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(18 + Math.random() * 26, 7, 5), mat);
      s.position.set(k * 26 - n * 13, Math.random() * 8, (Math.random() - 0.5) * 30);
      s.scale.y = 0.45;
      cloud.add(s);
    }
    cloud.position.set(Math.random() * WORLD_LENGTH, 260 + Math.random() * 160, -200 + Math.random() * 500);
    group.add(cloud);
    clouds.push(cloud as unknown as THREE.Mesh);
  }
  return {
    group,
    update(dt: number, windDirRad: number) {
      const vx = Math.sin(windDirRad) * 3.2 * dt;
      const vz = Math.cos(windDirRad) * 3.2 * dt;
      for (const c of clouds) {
        c.position.x += vx; c.position.z += vz;
        if (c.position.x > WORLD_LENGTH + 300) c.position.x = -300;
        if (c.position.x < -300) c.position.x = WORLD_LENGTH + 300;
      }
    },
  };
}

/** Asas-delta / parapentes sobre São Conrado–Pedra Bonita. */
export function createHangGliders(): { group: THREE.Group; update: (t: number) => void } {
  const group = new THREE.Group();
  const gliders: { mesh: THREE.Group; phase: number; cx: number; cz: number; r: number; h: number }[] = [];
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xf4842b, roughness: 0.7, side: THREE.DoubleSide });
  const wingMat2 = new THREE.MeshStandardMaterial({ color: 0x274690, roughness: 0.7, side: THREE.DoubleSide });
  for (let i = 0; i < 5; i++) {
    const g = new THREE.Group();
    const wing = new THREE.Mesh(new THREE.ConeGeometry(7, 1.6, 3), i % 2 ? wingMat : wingMat2);
    wing.scale.set(1.6, 1, 0.7);
    const pilot = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 1.4, 3, 6), new THREE.MeshStandardMaterial({ color: 0x222222 }));
    pilot.position.y = -1.4;
    pilot.rotation.x = Math.PI / 2.4;
    g.add(wing, pilot);
    group.add(g);
    gliders.push({ mesh: g, phase: i * 1.7, cx: 1050 + (i - 2) * 90, cz: -60 + i * 30, r: 130 + i * 25, h: 150 + i * 22 });
  }
  return {
    group,
    update(t: number) {
      for (const gl of gliders) {
        const a = t * 0.07 + gl.phase;
        gl.mesh.position.set(gl.cx + Math.cos(a) * gl.r, gl.h + Math.sin(t * 0.4 + gl.phase) * 8, gl.cz + Math.sin(a) * gl.r * 0.6);
        gl.mesh.rotation.y = -a;
        gl.mesh.rotation.z = 0.25;
      }
    },
  };
}

/** Gaivotas planando (dois triângulos batendo). */
export function createGulls(): { group: THREE.Group; update: (t: number, dt: number) => void } {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const gulls: { mesh: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh; phase: number; cx: number; cz: number; r: number; h: number }[] = [];
  for (let i = 0; i < 10; i++) {
    const g = new THREE.Group();
    const wingGeo = new THREE.PlaneGeometry(2.6, 0.7);
    wingGeo.translate(1.3, 0, 0);
    const wl = new THREE.Mesh(wingGeo, mat);
    const wr = new THREE.Mesh(wingGeo, mat);
    wr.rotation.y = Math.PI;
    g.add(wl, wr);
    group.add(g);
    gulls.push({ mesh: g, wingL: wl, wingR: wr, phase: i * 1.3, cx: 300 + i * 380, cz: 120 + (i % 3) * 90, r: 60 + (i % 4) * 30, h: 22 + (i % 5) * 6 });
  }
  return {
    group,
    update(t: number) {
      for (const gu of gulls) {
        const a = t * 0.12 + gu.phase;
        gu.mesh.position.set(gu.cx + Math.cos(a) * gu.r, gu.h + Math.sin(t * 0.7 + gu.phase) * 2.5, gu.cz + Math.sin(a) * gu.r);
        gu.mesh.rotation.y = -a + Math.PI / 2;
        const flap = Math.sin(t * 6 + gu.phase) * 0.55;
        gu.wingL.rotation.z = flap;
        gu.wingR.rotation.z = -flap;
      }
    },
  };
}

/** Barcos distantes no horizonte. */
export function createDistantBoats(): { group: THREE.Group; update: (t: number) => void } {
  const group = new THREE.Group();
  const boats: THREE.Group[] = [];
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.7 });
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide });
  for (let i = 0; i < 7; i++) {
    const b = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3, 1.2, 10), hullMat);
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 9), sailMat);
    sail.geometry = new THREE.PlaneGeometry(5, 9);
    sail.position.set(0, 5.5, 0.5);
    sail.rotation.y = Math.PI / 2;
    b.add(hull, sail);
    b.position.set(400 + i * 550, 0.5, 620 + (i % 3) * 120);
    b.rotation.y = 0.6 + i * 0.4;
    group.add(b);
    boats.push(b);
  }
  return {
    group,
    update(t: number) {
      boats.forEach((b, i) => {
        b.position.y = 0.5 + Math.sin(t * 0.8 + i * 2) * 0.4;
        b.rotation.z = Math.sin(t * 0.6 + i) * 0.05;
      });
    },
  };
}
