import * as THREE from 'three';
import { distanceToLand, safeZ, FINISH_X } from '../coastline/coastline';
import { windShadowFactor } from '../weather/weather';

export interface SailState {
  pos: THREE.Vector3;
  heading: number; // rad, 0 = +Z (proa), sentido horário visto de cima
  speedKt: number;
  speedMs: number;
  sailAngle: number; // 0 = caçada (centrada), ~1.35 rad = folgada
  sailInput: number; // -1 folgar .. 1 caçar (W/S)
  rudder: number; // -1..1
  heel: number; // rad (adernamento)
  hullLift: number; // 0..1 flying a hull
  luffing: number; // 0..1 panejamento
  efficiency: number; // 0..1
  inNoGo: boolean;
  optimal: boolean;
  apparentWindKt: number;
  apparentDirDeg: number;
  distToLand: number;
  repulsion: number; // 0..1 força da onda dos 50m
  gustFactor: number;
}

export interface SailingInput {
  rudder: number; // -1..1 (A/D)
  sheet: number; // -1 folgar .. 1 caçar (W/S)
  autoTrim: boolean;
  autopilot: boolean;
}

const KT_TO_MS = 0.514444;
const NO_GO_HALF = THREE.MathUtils.degToRad(38);

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Direção do vento real (para onde vai), em rad no mesmo referencial do heading. */
export function windTowardRad(windDirDegFrom: number): number {
  // Meteorológico: direção DE onde vem, 0=N. Nosso heading 0=+Z(sul→mar), π/2=+X(leste).
  // Convertemos: rumo-compass = headingRad*180/π (0=N=-Z). Vento "from" compass θ → toward = θ+180.
  const towardCompass = THREE.MathUtils.degToRad(windDirDegFrom + 180);
  return towardCompass; // heading rad ≡ compass rad neste modelo (0=N)
}

export class SailingSim {
  state: SailState;
  private tackCooldown = 0;
  private optimalHold = 0;

  constructor(start: THREE.Vector3) {
    this.state = {
      pos: start.clone(),
      heading: THREE.MathUtils.degToRad(95),
      speedKt: 0, speedMs: 0,
      sailAngle: 0.35, sailInput: 0, rudder: 0,
      heel: 0, hullLift: 0, luffing: 0, efficiency: 0,
      inNoGo: false, optimal: false,
      apparentWindKt: 0, apparentDirDeg: 0,
      distToLand: 999, repulsion: 0, gustFactor: 1,
    };
  }

  reset(pos: THREE.Vector3, headingDeg = 95) {
    this.state.pos.copy(pos);
    this.state.heading = THREE.MathUtils.degToRad(headingDeg);
    this.state.speedKt = 0; this.state.speedMs = 0;
    this.state.sailAngle = 0.35;
  }

  update(dt: number, input: SailingInput, windKt: number, windDirDegFrom: number, time: number): SailState {
    const s = this.state;
    dt = Math.min(dt, 0.05);

    // Rajada suave + sombra de vento dos morros
    const gust = 1 + Math.sin(time * 0.35) * 0.18 + Math.sin(time * 1.3) * 0.08;
    const shadow = windShadowFactor(s.pos.x);
    const trueKt = Math.max(0, windKt * gust * shadow);
    s.gustFactor = gust * shadow;

    // Vento aparente (vetorial): aparente = real - velocidade do barco
    const windToward = windTowardRad(windDirDegFrom);
    const boatVx = Math.sin(s.heading) * s.speedMs;
    const boatVz = Math.cos(s.heading) * s.speedMs;
    const windVx = Math.sin(windToward) * trueKt * KT_TO_MS;
    const windVz = Math.cos(windToward) * trueKt * KT_TO_MS;
    const appVx = windVx - boatVx;
    const appVz = windVz - boatVz;
    const appMs = Math.hypot(appVx, appVz);
    s.apparentWindKt = appMs / KT_TO_MS;
    s.apparentDirDeg = (THREE.MathUtils.radToDeg(Math.atan2(appVx, appVz)) + 360) % 360;

    // Ângulo entre proa e direção DE onde vem o vento aparente
    const appFrom = Math.atan2(-appVx, -appVz);
    const angleToWind = Math.abs(wrapAngle(s.heading - appFrom));
    s.inNoGo = angleToWind < NO_GO_HALF;

    // Piloto automático: rumo alvo ao longo da costa + cambadas
    let rudderCmd = input.rudder;
    let sheetCmd = input.sheet;
    if (input.autopilot) {
      const targetZ = safeZ(s.pos.x + 60);
      const desired = Math.atan2(60, targetZ - s.pos.z + 40);
      let err = wrapAngle(desired - s.heading);
      // Se contra o vento, cambar: alterna bordo a cada ~14s
      this.tackCooldown -= dt;
      if (s.inNoGo && this.tackCooldown <= 0) {
        err = (s.heading > Math.PI ? -1 : 1) * 0.9;
        this.tackCooldown = 14;
      }
      rudderCmd = THREE.MathUtils.clamp(err * 1.6, -1, 1);
      sheetCmd = 0; // auto-trim assume
    }

    // Leme (resposta menor em baixa velocidade)
    const rudderAuthority = THREE.MathUtils.clamp(s.speedKt / 6, 0.15, 1);
    s.rudder += (rudderCmd - s.rudder) * Math.min(1, dt * 6);
    s.heading += s.rudder * 0.85 * rudderAuthority * dt * (s.speedKt > 0.5 ? 1 : 0.4);

    // Vela: manual W/S ou auto-trim (T / piloto)
    const autoTrim = input.autoTrim || input.autopilot;
    if (autoTrim) {
      // Ângulo ideal ≈ metade do ângulo ao vento aparente
      const ideal = THREE.MathUtils.clamp(angleToWind * 0.52, 0.06, 1.35);
      s.sailAngle += (ideal - s.sailAngle) * Math.min(1, dt * 2.2);
    } else {
      s.sailAngle = THREE.MathUtils.clamp(s.sailAngle - sheetCmd * dt * 0.9, 0.02, 1.4);
    }
    s.sailInput = sheetCmd;

    // Eficiência: pico quando sailAngle ≈ ideal; panejamento se folgada demais ou contra o vento
    const idealAngle = THREE.MathUtils.clamp(angleToWind * 0.52, 0.06, 1.35);
    const trimErr = Math.abs(s.sailAngle - idealAngle);
    let eff = THREE.MathUtils.clamp(1 - trimErr * 1.5, 0, 1);
    if (s.inNoGo) eff *= 0.12;
    const luffTarget = s.inNoGo ? 1 : THREE.MathUtils.clamp((trimErr - 0.18) * 2.2, 0, 1);
    s.luffing += (luffTarget - s.luffing) * Math.min(1, dt * 5);
    eff *= 1 - s.luffing * 0.55;
    s.efficiency = eff;
    const wasOptimal = s.optimal;
    s.optimal = eff > 0.82 && !s.inNoGo;
    if (s.optimal && !wasOptimal) this.optimalHold = 0.35; // janela do "estalo"
    this.optimalHold = Math.max(0, this.optimalHold - dt);

    // Força propulsiva → velocidade alvo (Hobie 16: até ~18 kt em rajada)
    const pointOfSail = 0.55 + 0.45 * Math.sin(Math.min(angleToWind, Math.PI * 0.75));
    const targetKt = THREE.MathUtils.clamp(trueKt * 1.35 * eff * pointOfSail + (s.inNoGo ? 0.4 : 0), 0, 19);
    const accel = targetKt > s.speedKt ? 0.55 : 1.1;
    s.speedKt += (targetKt - s.speedKt) * Math.min(1, dt * accel);
    if (s.inNoGo) s.speedKt *= Math.pow(0.55, dt);
    s.speedMs = s.speedKt * KT_TO_MS;

    // Movimento
    s.pos.x += Math.sin(s.heading) * s.speedMs * dt;
    s.pos.z += Math.cos(s.heading) * s.speedMs * dt;
    s.pos.x = THREE.MathUtils.clamp(s.pos.x, -120, FINISH_X + 260);

    // Limite de 50 m: SDF + repulsão orgânica (onda sob os cascos)
    const dist = distanceToLand(s.pos.x, s.pos.z);
    s.distToLand = dist;
    const repTarget = THREE.MathUtils.clamp(1 - (dist - 38) / 26, 0, 1);
    s.repulsion += (repTarget - s.repulsion) * Math.min(1, dt * 4);
    if (dist < 62) {
      // Empurra para mar aberto (gradiente aproximado: +Z e longe das ilhas)
      const push = (62 - dist) * 1.4 * dt * (0.4 + s.repulsion);
      s.pos.z += push;
      // Redireciona suavemente para leste/mar aberto
      const away = Math.atan2(0.7, 1.0);
      s.heading += wrapAngle(away - s.heading) * Math.min(1, dt * 0.8) * s.repulsion;
      s.speedKt *= Math.pow(0.7, dt);
    }
    if (s.pos.z > 900) s.pos.z = 900;
    if (s.pos.z < -400) s.pos.z = -400;

    // Adernamento + casco de barlavento em rajadas (sem capotar)
    const heelTarget = THREE.MathUtils.clamp(eff * (trueKt / 22) * 0.22 * (s.sailAngle > 0.1 ? 1 : 0.4), 0, 0.2);
    s.heel += (heelTarget - s.heel) * Math.min(1, dt * 2.5);
    const liftTarget = THREE.MathUtils.clamp((trueKt - 15) / 8, 0, 1) * eff * 0.7;
    s.hullLift += (liftTarget - s.hullLift) * Math.min(1, dt * 1.8);

    return s;
  }

  get optimalSnap(): boolean { return this.optimalHold > 0; }
}
