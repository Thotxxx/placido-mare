import * as THREE from 'three';

export interface BoatColors {
  sailA: string;
  sailB: string;
  sailC: string;
  hull: string;
}

export const DEFAULT_COLORS: BoatColors = {
  sailA: '#e63946',
  sailB: '#f5efe2',
  sailC: '#1d6f8e',
  hull: '#f2f0ea',
};

export const SAIL_PRESETS: { name: string; colors: BoatColors }[] = [
  { name: 'Clássico Hobie', colors: { sailA: '#e63946', sailB: '#f5efe2', sailC: '#1d6f8e', hull: '#f2f0ea' } },
  { name: 'Pôr do Sol', colors: { sailA: '#f4842b', sailB: '#ffd9a0', sailC: '#8e2f4f', hull: '#fff4e0' } },
  { name: 'Maré Verde', colors: { sailA: '#1d8e6e', sailB: '#eafff5', sailC: '#0b3b4d', hull: '#eef7f2' } },
  { name: 'Meia-Noite', colors: { sailA: '#274690', sailB: '#dbe7ff', sailC: '#e8b04b', hull: '#dfe6f2' } },
];

function sailTexture(colors: BoatColors): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = colors.sailB;
  g.fillRect(0, 0, 256, 256);
  // Listras horizontais clássicas do Hobie 16
  const stripes: [string, number][] = [
    [colors.sailA, 0.30], [colors.sailB, 0.10], [colors.sailC, 0.16],
    [colors.sailB, 0.08], [colors.sailA, 0.14], [colors.sailB, 0.22],
  ];
  let y = 0;
  for (const [col, frac] of stripes) {
    g.fillStyle = col;
    g.fillRect(0, y, 256, 256 * frac + 1);
    y += 256 * frac;
  }
  // Talas (linhas sutis)
  g.strokeStyle = 'rgba(0,0,0,0.18)';
  g.lineWidth = 2;
  for (let i = 1; i < 6; i++) {
    g.beginPath(); g.moveTo(0, (256 / 6) * i); g.lineTo(256, (256 / 6) * i); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export interface BoatRig {
  group: THREE.Group;
  sailMesh: THREE.Mesh;
  jibMesh: THREE.Mesh;
  sailor: THREE.Group;
  sailorTorso: THREE.Mesh;
  rudderL: THREE.Mesh;
  rudderR: THREE.Mesh;
  setColors: (c: BoatColors) => void;
  setSailShape: (belly: number, luff: number) => void; // belly 0..1 pressão, luff 0..1 panejamento
}

function hullGeometry(): THREE.BufferGeometry {
  // Casco assimétrico simplificado: caixa afunilada via ExtrudeGeometry de perfil
  const shape = new THREE.Shape();
  shape.moveTo(-2.6, 0.32);
  shape.lineTo(2.2, 0.32);
  shape.quadraticCurveTo(2.9, 0.1, 2.6, -0.28);
  shape.lineTo(-2.2, -0.28);
  shape.quadraticCurveTo(-2.7, 0.05, -2.6, 0.32);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 1 });
  geo.translate(0, 0, -0.21);
  geo.rotateY(Math.PI / 2); // comprimento ao longo de Z (proa +Z local? ajustado no grupo)
  return geo;
}

export function createBoat(initial: BoatColors): BoatRig {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: initial.hull, roughness: 0.35, metalness: 0.05 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22303a, roughness: 0.6 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xb8c4cc, roughness: 0.3, metalness: 0.8 });

  const hullGeo = hullGeometry();
  const hullL = new THREE.Mesh(hullGeo, hullMat);
  hullL.position.set(-1.15, 0.25, 0);
  hullL.castShadow = true;
  const hullR = new THREE.Mesh(hullGeo, hullMat);
  hullR.position.set(1.15, 0.25, 0);
  hullR.castShadow = true;
  group.add(hullL, hullR);

  // Travessas (beams) + trampolim
  const beamGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.5, 8);
  beamGeo.rotateZ(Math.PI / 2);
  for (const z of [-1.1, 1.15]) {
    const beam = new THREE.Mesh(beamGeo, metalMat);
    beam.position.set(0, 0.72, z);
    group.add(beam);
  }
  const tramp = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.05, 1.9),
    new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.9 }),
  );
  tramp.position.set(0, 0.62, 0.05);
  tramp.receiveShadow = true;
  group.add(tramp);

  // Mastro
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 8.2, 10), metalMat);
  mast.position.set(0, 4.6, 1.15);
  mast.castShadow = true;
  group.add(mast);

  // Vela mestra (plano deformável)
  const sailGeo = new THREE.PlaneGeometry(3.4, 7.4, 10, 14);
  const sailTex = sailTexture(initial);
  const sailMat = new THREE.MeshStandardMaterial({
    map: sailTex, side: THREE.DoubleSide, roughness: 0.85, metalness: 0,
  });
  const sailMesh = new THREE.Mesh(sailGeo, sailMat);
  sailMesh.castShadow = true;
  // Triângulo: posiciona vértices — base no mastro, topo no mastro, valuma curva
  const pos = sailGeo.attributes.position as THREE.BufferAttribute;
  const baseSail: { x: number; y: number }[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); // -1.7..1.7
    const y = pos.getY(i); // -3.7..3.7
    const v = (y + 3.7) / 7.4; // 0 base → 1 topo
    const widthAtV = 3.4 * (1 - v * 0.92);
    const nx = (x + 1.7) / 3.4; // 0..1
    const newX = -widthAtV / 2 + nx * widthAtV;
    pos.setX(i, newX);
    baseSail.push({ x: newX, y });
  }
  sailGeo.computeVertexNormals();
  sailMesh.position.set(0, 4.55, 1.15);
  sailMesh.rotation.y = Math.PI / 2; // plano ao longo do barco (Z)
  group.add(sailMesh);

  // Buja (jib)
  const jibGeo = new THREE.PlaneGeometry(1.9, 5.2, 6, 10);
  const jibMat = new THREE.MeshStandardMaterial({ map: sailTex, side: THREE.DoubleSide, roughness: 0.85 });
  const jibMesh = new THREE.Mesh(jibGeo, jibMat);
  const jpos = jibGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < jpos.count; i++) {
    const x = jpos.getX(i); const y = jpos.getY(i);
    const v = (y + 2.6) / 5.2;
    const w = 1.9 * (1 - v * 0.9);
    jpos.setX(i, -w / 2 + ((x + 0.95) / 1.9) * w);
  }
  jibGeo.computeVertexNormals();
  jibMesh.position.set(0, 3.4, 2.6);
  jibMesh.rotation.y = Math.PI / 2;
  group.add(jibMesh);

  // Leme duplo (atrás)
  const rudderGeo = new THREE.BoxGeometry(0.06, 0.9, 0.35);
  const rudderL = new THREE.Mesh(rudderGeo, darkMat);
  rudderL.position.set(-1.15, 0.1, -2.75);
  const rudderR = new THREE.Mesh(rudderGeo, darkMat);
  rudderR.position.set(1.15, 0.1, -2.75);
  group.add(rudderL, rudderR);

  // Velejador low-poly
  const sailor = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a066, roughness: 0.8 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.8 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.5, 4, 8), shirtMat);
  torso.position.y = 0.75;
  torso.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), skinMat);
  head.position.y = 1.35;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.1, 12), new THREE.MeshStandardMaterial({ color: 0xf5efe2 }));
  cap.position.y = 1.5;
  const legGeo = new THREE.CapsuleGeometry(0.09, 0.45, 3, 6);
  const legL = new THREE.Mesh(legGeo, darkMat); legL.position.set(-0.14, 0.25, 0.15); legL.rotation.x = 1.2;
  const legR = new THREE.Mesh(legGeo, darkMat); legR.position.set(0.14, 0.25, 0.15); legR.rotation.x = 1.2;
  const armGeo = new THREE.CapsuleGeometry(0.07, 0.4, 3, 6);
  const armL = new THREE.Mesh(armGeo, shirtMat); armL.position.set(-0.32, 0.95, 0.1); armL.rotation.z = 0.7;
  const armR = new THREE.Mesh(armGeo, shirtMat); armR.position.set(0.32, 0.95, -0.25); armR.rotation.x = -0.9;
  sailor.add(torso, head, cap, legL, legR, armL, armR);
  sailor.position.set(0.7, 0.65, -0.5);
  group.add(sailor);

  const baseSailPos = (sailGeo.attributes.position as THREE.BufferAttribute).array.slice() as Float32Array;

  return {
    group, sailMesh, jibMesh, sailor, sailorTorso: torso, rudderL, rudderR,
    setColors(c: BoatColors) {
      const tex = sailTexture(c);
      (sailMat.map as THREE.Texture | null)?.dispose();
      sailMat.map = tex; sailMat.needsUpdate = true;
      jibMat.map = tex; jibMat.needsUpdate = true;
      hullMat.color.set(c.hull);
    },
    setSailShape(belly: number, luff: number) {
      const p = sailGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const bx = baseSailPos[i * 3];
        const by = baseSailPos[i * 3 + 1];
        const v = (by + 3.7) / 7.4;
        const bulge = Math.sin(v * Math.PI) * belly * 0.55;
        const flutter = Math.sin(by * 4.0 + bx * 3.0) * luff * 0.16 * (1 - v * 0.4);
        p.setZ(i, bulge + flutter);
      }
      p.needsUpdate = true;
      sailGeo.computeVertexNormals();
    },
  };
}
