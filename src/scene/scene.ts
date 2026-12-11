import * as THREE from 'three';
import type { WeatherState } from '../weather/weather';

export type Quality = 'low' | 'medium' | 'high';

export interface SceneRig {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  sunDir: THREE.Vector3;
  setQuality: (q: Quality) => void;
  applyWeatherLighting: (w: WeatherState) => void;
  updateSun: (hour: number) => void;
}

export function createScene(container: HTMLElement): SceneRig {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xcfe8ee, 0.00055);

  const camera = new THREE.PerspectiveCamera(58, container.clientWidth / container.clientHeight, 0.1, 9000);
  camera.position.set(-30, 14, 60);

  const sun = new THREE.DirectionalLight(0xfff2d8, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -160; sun.shadow.camera.right = 160;
  sun.shadow.camera.top = 160; sun.shadow.camera.bottom = -160;
  sun.shadow.camera.near = 10; sun.shadow.camera.far = 1200;
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);

  const hemi = new THREE.HemisphereLight(0xbfe3f2, 0x2e5a4a, 0.75);
  scene.add(hemi);

  const sunDir = new THREE.Vector3(0.5, 0.8, 0.3);

  const rig: SceneRig = {
    renderer, scene, camera, sun, hemi, sunDir,
    setQuality(q: Quality) {
      const dpr = q === 'low' ? 1 : q === 'medium' ? Math.min(window.devicePixelRatio, 1.5) : Math.min(window.devicePixelRatio, 2);
      renderer.setPixelRatio(dpr);
      renderer.shadowMap.enabled = q !== 'low';
      sun.castShadow = q !== 'low';
      const sz = q === 'high' ? 2048 : 1024;
      if (sun.shadow.mapSize.x !== sz) {
        sun.shadow.mapSize.set(sz, sz);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      }
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.material) (m.material as THREE.Material).needsUpdate = true;
      });
    },
    applyWeatherLighting(w: WeatherState) {
      rig.updateSun(w.hour);
      const isNight = w.hour < 6 || w.hour >= 18.6;
      const isFog = w.preset === 'fog';
      if (isFog) {
        (scene.fog as THREE.FogExp2).density = 0.0022;
        (scene.fog as THREE.FogExp2).color.set(0xd8dee2);
      } else if (isNight) {
        (scene.fog as THREE.FogExp2).density = 0.00045;
        (scene.fog as THREE.FogExp2).color.set(0x16283d);
      } else {
        (scene.fog as THREE.FogExp2).density = 0.00055;
        (scene.fog as THREE.FogExp2).color.set(0xcfe8ee);
      }
      sun.intensity = isNight ? 0.25 : isFog ? 1.1 : 2.6;
      hemi.intensity = isNight ? 0.25 : isFog ? 0.9 : 0.75;
    },
    updateSun(hour: number) {
      // Arco solar: nasce ~6h (leste), se põe ~18h30 (oeste)
      const t = THREE.MathUtils.clamp((hour - 6) / 12.5, 0, 1);
      const az = THREE.MathUtils.lerp(-Math.PI * 0.45, Math.PI * 0.55, t);
      const el = Math.sin(t * Math.PI) * 1.05 + 0.06;
      sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), 0.55).normalize();
      const sunsetWarmth = 1 - Math.abs(t - 0.5) * 2; // 1 ao meio-dia
      const golden = hour > 17.2 && hour < 19.2;
      sun.color.set(golden ? 0xffb066 : sunsetWarmth > 0.4 ? 0xfff2d8 : 0xffd9a8);
      if (hour < 6 || hour >= 18.6) sun.color.set(0x8fb4e8); // luar
    },
  };
  return rig;
}
