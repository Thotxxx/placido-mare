import * as THREE from 'three';

/**
 * Costa condensada do Rio (oeste → leste) em coordenadas de mundo (metros).
 * Eixo X = leste (Barra x≈0 → Praia Vermelha x≈4200). Z positivo = mar aberto (sul),
 * Z negativo = terra. A linha de costa é uma curva suave; a distância à costa
 * (SDF aproximado) alimenta a faixa de espuma de 50 m e a repulsão orgânica.
 */

export interface Landmark {
  id: string;
  x: number;
  nameKey: string;
}

export const LANDMARKS: Landmark[] = [
  { id: 'barra', x: 0, nameKey: 'lm_barra' },
  { id: 'joatinga', x: 520, nameKey: 'lm_joatinga' },
  { id: 'saoconrado', x: 1050, nameKey: 'lm_saoconrado' },
  { id: 'doisirmaos', x: 1550, nameKey: 'lm_doisirmaos' },
  { id: 'leblon', x: 1950, nameKey: 'lm_leblon' },
  { id: 'ipanema', x: 2450, nameKey: 'lm_ipanema' },
  { id: 'arpoador', x: 2850, nameKey: 'lm_arpoador' },
  { id: 'copacabana', x: 3300, nameKey: 'lm_copacabana' },
  { id: 'leme', x: 3750, nameKey: 'lm_leme' },
  { id: 'urca', x: 4050, nameKey: 'lm_urca' },
  { id: 'praiavermelha', x: 4250, nameKey: 'lm_praiavermelha' },
];

export const WORLD_LENGTH = 4400;
export const START_X = 60;
export const FINISH_X = 4180;

/** Z da linha de costa (areia) para um dado x. Terra fica em z < coastZ(x). */
export function coastZ(x: number): number {
  const t = THREE.MathUtils.clamp(x / WORLD_LENGTH, 0, 1);
  // Ondulação suave da orla + enseadas (Copacabana curva, Urca recua)
  let z = -140 + Math.sin(t * Math.PI * 3.1) * 55 + Math.sin(t * Math.PI * 9.0) * 18;
  // Enseada da Praia Vermelha: a costa recua para norte no fim
  if (x > 3950) z -= (x - 3950) * 0.55;
  // Ponta do Arpoador avança para o mar
  z += Math.exp(-Math.pow((x - 2850) / 90, 2)) * 70;
  // Ponta do Leme
  z += Math.exp(-Math.pow((x - 3780) / 110, 2)) * 60;
  return z;
}

/** Ilhas (Cagarras) como círculos no SDF. */
export const ISLANDS: { x: number; z: number; r: number }[] = [
  { x: 2380, z: 260, r: 55 },
  { x: 2520, z: 330, r: 42 },
  { x: 2280, z: 340, r: 34 },
  { x: 2620, z: 250, r: 28 },
];

/** Distância assinada até a terra/ilhas (metros). Positivo = mar aberto. */
export function distanceToLand(x: number, z: number): number {
  let d = z - coastZ(x);
  for (const isl of ISLANDS) {
    const di = Math.hypot(x - isl.x, z - isl.z) - isl.r;
    if (di < d) d = di;
  }
  // Quebra-mar da Barra (oeste)
  const dBreak = Math.hypot(x - 10, z - 40) - 30;
  if (dBreak < d) d = dBreak;
  return d;
}

export function nearestLandmark(x: number): Landmark {
  let best = LANDMARKS[0];
  let bd = Infinity;
  for (const lm of LANDMARKS) {
    const d = Math.abs(lm.x - x);
    if (d < bd) { bd = d; best = lm; }
  }
  return best;
}

/** Ponto seguro em mar aberto para um dado x (para piloto automático/teleporte). */
export function safeZ(x: number): number {
  return Math.max(coastZ(x) + 130, 90);
}
