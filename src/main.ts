import * as THREE from 'three';
import './ui/styles.css';
import { createScene, type Quality } from './scene/scene';
import { createWater, waveHeight } from './water/water';
import { createTerrain, createChrist, createSugarloaf } from './coastline/terrain';
import { createCity, createClouds, createHangGliders, createGulls, createDistantBoats } from './coastline/city';
import { createFoamLine, createIslandFoam } from './coastline/foam';
import { coastZ, distanceToLand, nearestLandmark, safeZ, START_X, FINISH_X, LANDMARKS } from './coastline/coastline';
import { createBoat, SAIL_PRESETS, DEFAULT_COLORS, type BoatColors } from './boat/boat';
import { SailingSim } from './physics/sailing';
import { CameraRig } from './cameras/cameras';
import { fetchLiveWeather, applyPreset, fallbackWeather, type WeatherState, type WeatherPreset } from './weather/weather';
import { RadioEngine } from './audio/audio';
import { Ui } from './ui/ui';
import { t, getLang } from './i18n/i18n';
import { unlockStamp, saveCrossing, formatDuration } from './logbook/logbook';
import { capturePostcard, shareOrDownload } from './postcard/postcard';

const app = document.getElementById('app')!;
const rig = createScene(app);
rig.renderer.domElement.classList.add('webgl');
const { scene, camera, sun } = rig;

// ── Água, terreno, cidade ──
const water = createWater();
scene.add(water.mesh);
scene.add(createTerrain());
scene.add(createChrist());
const sugarloaf = createSugarloaf();
scene.add(sugarloaf.group);
const city = createCity();
scene.add(city.group);
const clouds = createClouds();
scene.add(clouds.group);
const gliders = createHangGliders();
scene.add(gliders.group);
const gulls = createGulls();
scene.add(gulls.group);
const distantBoats = createDistantBoats();
scene.add(distantBoats.group);
const foam = createFoamLine();
scene.add(foam.mesh);
scene.add(createIslandFoam());

// ── Barco + rastro (wake) ──
const savedColors = (() => {
  try { return JSON.parse(localStorage.getItem('placidomare-boat') || 'null') as BoatColors | null; }
  catch { return null; }
})();
const boatColors: BoatColors = savedColors ?? { ...DEFAULT_COLORS };
const boat = createBoat(boatColors);
scene.add(boat.group);

const wakeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false });
const wakeGeo = new THREE.PlaneGeometry(1.1, 14);
wakeGeo.translate(0, -7, 0);
const wakeL = new THREE.Mesh(wakeGeo, wakeMat);
const wakeR = new THREE.Mesh(wakeGeo, wakeMat.clone());
wakeL.rotation.x = wakeR.rotation.x = -Math.PI / 2;
wakeL.renderOrder = wakeR.renderOrder = 3;
scene.add(wakeL, wakeR);

// Linhas de vento visíveis
const WIND_LINES = 90;
const windLineGeo = new THREE.BufferGeometry();
const windLinePos = new Float32Array(WIND_LINES * 2 * 3);
windLineGeo.setAttribute('position', new THREE.BufferAttribute(windLinePos, 3));
const windLines = new THREE.LineSegments(
  windLineGeo,
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28 }),
);
windLines.frustumCulled = false;
scene.add(windLines);
const windSeeds = Array.from({ length: WIND_LINES }, () => ({
  x: Math.random() * 500 - 250, y: 3 + Math.random() * 14, z: Math.random() * 500 - 250, len: 4 + Math.random() * 7,
}));

// ── Estado ──
let weather: WeatherState = fallbackWeather();
let started = false;
let autoTrim = false;
let autopilot = true; // tela inicial: piloto automático ao fundo (estilo slowroads)
let arrived = false;
let startTime = performance.now();
let distanceSailed = 0;
let lastPos = new THREE.Vector3(START_X, 0, safeZ(START_X));
let tipFlags = { luff: 0, noGo: 0, autoTrimHint: false, optimal: 0 };
const keys = new Set<string>();
const touchState = { rudder: 0, sheet: 0 };
let touchEnabled = false;

const sim = new SailingSim(new THREE.Vector3(START_X, 0, safeZ(START_X)));
const camRig = new CameraRig(camera, rig.renderer.domElement);
const radio = new RadioEngine();
radio.onTrackChange = (title) => ui.setNowTrack(title);

function rioTimeString(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function compassPt(deg: number): string {
  const dirs = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
  return dirs[Math.round(((deg % 360) / 45)) % 8];
}

function teleport(x: number) {
  const z = safeZ(x);
  sim.reset(new THREE.Vector3(x, 0, z), 95);
  camRig.snapTo(sim.state.pos, sim.state.heading);
  lastPos.copy(sim.state.pos);
  if (x < 200) { startTime = performance.now(); distanceSailed = 0; arrived = false; }
}

const ui = new Ui(app, {
  touchState,
  onSail: async () => {
    started = true;
    autopilot = false;
    ui.showHud();
    ui.setStatus(autoTrim, autopilot, camRig.mode);
    await radio.start();
    radio.setPlaying(true);
    ui.setPlayPauseLabel(true);
    ui.setNowTrack(radio.currentTitle);
    setTimeout(() => { if (!tipFlags.autoTrimHint) { ui.showTip('tipAutoTrim'); tipFlags.autoTrimHint = true; } }, 6000);
  },
  onToggleAutoTrim: () => { autoTrim = !autoTrim; ui.setStatus(autoTrim, autopilot, camRig.mode); },
  onToggleAutopilot: () => { autopilot = !autopilot; ui.setStatus(autoTrim, autopilot, camRig.mode); },
  onCycleCamera: () => { const m = camRig.cycle(); ui.showCameraToast(m); ui.setStatus(autoTrim, autopilot, camRig.mode); },
  onPostcard: () => void doPostcard(),
  onTeleport: (x) => teleport(x),
  onPreset: (p: WeatherPreset) => {
    if (p === 'live') {
      void fetchLiveWeather().then((w) => { weather = w; rig.applyWeatherLighting(w); ui.setSplashWind(w.label); });
    } else {
      weather = applyPreset(p, weather);
      rig.applyWeatherLighting(weather);
    }
  },
  onWindManual: (kt, dir) => {
    weather = { ...weather, windSpeedKt: kt, windDirDeg: dir, preset: weather.preset, isLive: false, label: `${compassPt(dir)} ${kt} kt` };
  },
  onQuality: (q: Quality) => rig.setQuality(q),
  onSailColors: (idx) => {
    const preset = SAIL_PRESETS[idx];
    if (!preset) return;
    Object.assign(boatColors, preset.colors);
    boat.setColors(boatColors);
    localStorage.setItem('placidomare-boat', JSON.stringify(boatColors));
  },
  onHullColor: (hex) => {
    boatColors.hull = hex;
    boat.setColors(boatColors);
    localStorage.setItem('placidomare-boat', JSON.stringify(boatColors));
  },
  onMusicVolume: (v) => radio.setMusicVolume(v),
  onSeaVolume: (v) => radio.setSeaVolume(v),
  onPlayPause: () => {
    const p = !radio.playing;
    radio.setPlaying(p);
    ui.setPlayPauseLabel(p);
  },
  onNextTrack: () => { radio.nextTrack(); ui.setNowTrack(radio.currentTitle); },
  onTouchToggle: (on) => { touchEnabled = on; ui.setTouchVisible(on); },
  onContinueAfterArrival: () => { arrived = false; },
  onArrivalPostcard: () => void doPostcard(),
  onLangChange: () => { /* UI já reaplicou textos */ },
});

async function doPostcard() {
  const lm = nearestLandmark(sim.state.pos.x);
  const wasZen = ui.isZen;
  ui.setZen(true);
  rig.renderer.render(scene, camera);
  const canvas = await capturePostcard(
    rig.renderer,
    t(lm.nameKey),
    `${weather.windSpeedKt} kt ${compassPt(weather.windDirDeg)}`,
    rioTimeString(weather.hour),
  );
  ui.setZen(wasZen);
  await shareOrDownload(canvas);
}

// ── Entradas ──
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k === 't') { autoTrim = !autoTrim; ui.setStatus(autoTrim, autopilot, camRig.mode); }
  if (k === 'p' || (k === ' ' && started)) { autopilot = !autopilot; ui.setStatus(autoTrim, autopilot, camRig.mode); e.preventDefault(); }
  if (k === 'c') { const m = camRig.cycle(); ui.showCameraToast(m); ui.setStatus(autoTrim, autopilot, camRig.mode); }
  if (k === 'f') void doPostcard();
  if (k === 'h') ui.setZen(!ui.isZen);
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

window.addEventListener('resize', () => {
  camera.aspect = app.clientWidth / app.clientHeight;
  camera.updateProjectionMatrix();
  rig.renderer.setSize(app.clientWidth, app.clientHeight);
});

// ── Clima ao vivo ──
void fetchLiveWeather().then((w) => {
  weather = w;
  rig.applyWeatherLighting(w);
  ui.setSplashWind(w.label);
  water.uniforms.uGust.value = 0.4 + w.cloudCover * 0.5;
});
rig.applyWeatherLighting(weather);
ui.setSplashWind(weather.label);
ui.setStatus(autoTrim, autopilot, camRig.mode);

// Selos por marco
function checkStamps(x: number, hour: number) {
  const near = (id: string, lx: number, tol = 160) => {
    if (Math.abs(x - lx) < tol && unlockStamp(id)) ui.showStampToast(id);
  };
  near('stamp_largada', LANDMARKS[0].x, 220);
  near('stamp_gavea', 420, 200);
  near('stamp_doisirmaos', 1550, 200);
  near('stamp_cagarras', 2450, 260);
  near('stamp_arpoador', 2850, 200);
  near('stamp_leme', 3750, 200);
  if ((hour >= 18.6 || hour < 6) && x > 2900 && x < 3800 && unlockStamp('stamp_noite')) ui.showStampToast('stamp_noite');
  if (hour > 17.2 && hour < 19.2 && Math.abs(x - 2850) < 220 && unlockStamp('stamp_arpoador')) ui.showStampToast('stamp_arpoador');
}

// ── Loop principal ──
const clock = new THREE.Clock();
let elapsed = 0;
let minimapTick = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  const time = elapsed;

  // Entradas
  let rudder = touchState.rudder;
  let sheet = touchState.sheet;
  if (keys.has('a') || keys.has('arrowleft')) rudder = -1;
  if (keys.has('d') || keys.has('arrowright')) rudder = 1;
  if (keys.has('w') || keys.has('arrowup')) sheet = 1;
  if (keys.has('s') || keys.has('arrowdown')) sheet = -1;

  const s = sim.update(dt, { rudder, sheet, autoTrim, autopilot }, weather.windSpeedKt, weather.windDirDeg, time);
  distanceSailed += s.pos.distanceTo(lastPos);
  lastPos.copy(s.pos);

  // Pose do barco: ondas + repulsão (onda sob os cascos) + adernamento
  const hC = waveHeight(s.pos.x, s.pos.z, time);
  const hF = waveHeight(s.pos.x + Math.sin(s.heading) * 3, s.pos.z + Math.cos(s.heading) * 3, time);
  const hL = waveHeight(s.pos.x - Math.cos(s.heading) * 1.2, s.pos.z + Math.sin(s.heading) * 1.2, time);
  const hR = waveHeight(s.pos.x + Math.cos(s.heading) * 1.2, s.pos.z - Math.sin(s.heading) * 1.2, time);
  const repLift = s.repulsion * 1.1;
  boat.group.position.set(s.pos.x, hC * 0.55 + 0.35 + repLift, s.pos.z);
  boat.group.rotation.set(0, 0, 0);
  boat.group.rotateY(s.heading);
  boat.group.rotateX(THREE.MathUtils.clamp((hF - hC) * 0.22, -0.12, 0.12) - s.repulsion * 0.1);
  boat.group.rotateZ(THREE.MathUtils.clamp((hR - hL) * 0.18, -0.1, 0.1) + s.heel + s.hullLift * 0.16);
  // Vela: enfuna com pressão, paneja quando mal regulada; boom segue o ângulo da vela
  boat.setSailShape(s.efficiency * (0.5 + s.gustFactor * 0.4), s.luffing);
  boat.sailMesh.rotation.y = Math.PI / 2 - s.sailAngle * 0.85;
  boat.jibMesh.rotation.y = Math.PI / 2 - s.sailAngle * 0.5;
  boat.rudderL.rotation.y = boat.rudderR.rotation.y = -s.rudder * 0.5;
  // Velejador muda de lado nas cambadas (suave)
  const sailorSide = Math.sin(s.heading) > 0 ? 0.7 : -0.7;
  boat.sailor.position.x += (sailorSide - boat.sailor.position.x) * Math.min(1, dt * 1.5);
  boat.sailor.rotation.y = s.rudder * 0.4;

  // Wake proporcional à velocidade
  const wakeLen = 4 + s.speedKt * 0.9;
  for (const [wake, side] of [[wakeL, -1.15], [wakeR, 1.15]] as const) {
    const off = new THREE.Vector3(side, 0, -2.5).applyAxisAngle(new THREE.Vector3(0, 1, 0), s.heading);
    wake.position.set(s.pos.x + off.x, 0.45, s.pos.z + off.z);
    wake.rotation.set(-Math.PI / 2, 0, -s.heading);
    wake.scale.set(1, wakeLen / 14, 1);
    (wake.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(s.speedKt / 14, 0, 0.65);
  }

  // Água / espuma / ambiente
  water.uniforms.uTime.value = time;
  water.uniforms.uSunDir.value.copy(rig.sunDir);
  water.uniforms.uFogDensity.value = (scene.fog as THREE.FogExp2).density;
  water.uniforms.uFogColor.value.copy((scene.fog as THREE.FogExp2).color);
  const isNight = weather.hour < 6 || weather.hour >= 18.6;
  water.uniforms.uDeepColor.value.set(isNight ? 0x0a2e44 : 0x0a4a63);
  water.uniforms.uShallowColor.value.set(isNight ? 0x1d5a66 : 0x3fb8a8);
  water.uniforms.uSkyColor.value.set(isNight ? 0x2a4a6b : weather.preset === 'sunset' ? 0xf2b183 : 0x9fd8e8);
  foam.material.uniforms.uTime.value = time;
  city.setNightFactor(isNight ? 1 : weather.hour >= 17.2 ? 0.45 : 0);
  clouds.update(dt, THREE.MathUtils.degToRad(weather.windDirDeg + 180));
  gliders.update(time);
  gulls.update(time, dt);
  distantBoats.update(time);

  // Bondinho Urca ↔ Pão de Açúcar
  const cableT = (Math.sin(time * 0.05) + 1) / 2;
  sugarloaf.cableCar.position.set(
    THREE.MathUtils.lerp(4120, 4250, cableT),
    THREE.MathUtils.lerp(150, 225, cableT) + 6,
    THREE.MathUtils.lerp(-260, -180, cableT),
  );

  // Sol segue o barco (sombras locais)
  sun.position.copy(s.pos).addScaledVector(rig.sunDir, 400);
  sun.target.position.copy(s.pos);

  // Linhas de vento ao redor do barco
  {
    const windToward = THREE.MathUtils.degToRad(weather.windDirDeg + 180);
    const vx = Math.sin(windToward), vz = Math.cos(windToward);
    const arr = windLineGeo.attributes.position as THREE.BufferAttribute;
    windSeeds.forEach((sd, i) => {
      sd.x += vx * dt * (4 + weather.windSpeedKt * 0.5);
      sd.z += vz * dt * (4 + weather.windSpeedKt * 0.5);
      // Recicla ao redor do barco
      let lx = sd.x, lz = sd.z;
      if (lx > 260) lx -= 520; if (lx < -260) lx += 520;
      if (lz > 260) lz -= 520; if (lz < -260) lz += 520;
      sd.x = lx; sd.z = lz;
      const wx = s.pos.x + lx, wz = s.pos.z + lz;
      arr.setXYZ(i * 2, wx, sd.y + waveHeight(wx, wz, time) * 0.4, wz);
      arr.setXYZ(i * 2 + 1, wx + vx * sd.len, sd.y + waveHeight(wx, wz, time) * 0.4, wz + vz * sd.len);
    });
    arr.needsUpdate = true;
    (windLines.material as THREE.LineBasicMaterial).opacity = 0.12 + weather.windSpeedKt / 28 * 0.22;
  }

  // Câmera
  camRig.update(dt, boat.group.position, s.heading, time);

  // Áudio: mar + ducking + estalo
  if (started) {
    radio.updateSea(s.speedKt, s.luffing, s.repulsion, s.gustFactor);
    if (sim.optimalSnap) radio.snap();
  }

  // Dicas contextuais (discretas, com cooldown)
  if (started) {
    tipFlags.luff -= dt; tipFlags.noGo -= dt; tipFlags.optimal -= dt;
    if (s.luffing > 0.55 && tipFlags.luff <= 0) { ui.showTip('tipLuff'); tipFlags.luff = 14; }
    else if (s.inNoGo && tipFlags.noGo <= 0) { ui.showTip('tipNoGo'); tipFlags.noGo = 14; }
    else if (s.optimal && tipFlags.optimal <= 0) { ui.showTip('tipOptimal'); tipFlags.optimal = 18; }
  }

  // HUD (throttle minimapa)
  if (started && !ui.isZen) {
    const lm = nearestLandmark(s.pos.x);
    ui.updateTelemetry({
      windLabel: `${compassPt(weather.windDirDeg)} ${weather.windSpeedKt} kt`,
      appLabel: `${compassPt(s.apparentDirDeg)} ${s.apparentWindKt.toFixed(0)} kt`,
      speedKt: s.speedKt,
      headingDeg: (THREE.MathUtils.radToDeg(s.heading) + 360) % 360,
      landmark: t(lm.nameKey),
      sailAngle: s.sailAngle,
      optimal: s.optimal,
      trueDirDeg: weather.windDirDeg,
      appDirDeg: s.apparentDirDeg,
    });
    minimapTick += dt;
    if (minimapTick > 0.12) { minimapTick = 0; ui.drawMinimap(s.pos.x, s.pos.z, s.heading); }
  }

  // Selos + chegada
  if (started) checkStamps(s.pos.x, weather.hour);
  if (started && !arrived && s.pos.x >= FINISH_X - 30 && distanceToLand(s.pos.x, s.pos.z) > 40) {
    arrived = true;
    const dur = (performance.now() - startTime) / 1000;
    const avgKt = dur > 0 ? (distanceSailed / 1852) / (dur / 3600) : 0;
    ui.showArrival({
      time: formatDuration(dur),
      distance: `${(distanceSailed / 1000).toFixed(1)} km`,
      avg: `${avgKt.toFixed(1)} kt`,
      wind: weather.label,
    });
    if (unlockStamp('stamp_chegada')) ui.showStampToast('stamp_chegada');
    if (weather.isLive) {
      const now = new Date();
      const day = now.toLocaleDateString(getLang() === 'zh-CN' ? 'zh-CN' : getLang() === 'en-US' ? 'en-US' : 'pt-BR', { day: '2-digit', month: 'short' });
      saveCrossing({
        date: now.toISOString(),
        label: `${day} • ${weather.windSpeedKt} kt ${compassPt(weather.windDirDeg)} • ${formatDuration(dur)}`,
        durationSec: Math.round(dur),
        windLabel: weather.label,
      });
    }
    ui.refreshLogbook();
  }

  rig.renderer.render(scene, camera);
}
animate();
void coastZ; // referência para tree-shaking explícito
