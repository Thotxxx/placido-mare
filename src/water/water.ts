import * as THREE from 'three';
import { coastZ, WORLD_LENGTH } from '../coastline/coastline';

const vertexShader = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vElev;

  float waveH(vec2 p, float t) {
    float h = 0.0;
    h += sin(p.x * 0.055 + t * 0.9) * 0.55;
    h += sin(p.y * 0.075 - t * 1.15) * 0.42;
    h += sin((p.x + p.y) * 0.032 + t * 0.55) * 0.7;
    h += sin(p.x * 0.21 - t * 1.7) * 0.12;
    h += sin(p.y * 0.26 + t * 2.1) * 0.09;
    return h;
  }

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float h = waveH(wp.xz, uTime);
    float e = 2.5;
    float hx = waveH(wp.xz + vec2(e, 0.0), uTime) - h;
    float hz = waveH(wp.xz + vec2(0.0, e), uTime) - h;
    wp.y += h;
    vElev = h;
    vWorld = wp.xyz;
    vNormalW = normalize(vec3(-hx / e, 1.0, -hz / e));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyColor;
  uniform float uFogDensity;
  uniform vec3 uFogColor;
  uniform float uGust;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vElev;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 N = normalize(vNormalW);
    // Detalhe de normal animado (sparkle)
    float n1 = sin(vWorld.x * 1.4 + uTime * 1.8) * sin(vWorld.z * 1.7 - uTime * 1.4);
    float n2 = sin(vWorld.x * 3.1 - uTime * 2.6) * sin(vWorld.z * 2.7 + uTime * 2.2);
    N = normalize(N + vec3(n1 * 0.06, 0.0, n2 * 0.06));

    // Gradiente por profundidade: usa distância aproximada à costa via coastZ embutido por faixa
    float shore = smoothstep(-260.0, 60.0, vWorld.z);
    vec3 col = mix(uShallowColor, uDeepColor, shore);

    // Rajadas visíveis: faixas de escurecimento que deslizam com o vento
    float gustBand = sin(vWorld.x * 0.012 - uTime * 0.7 + sin(vWorld.z * 0.02) * 2.0);
    float gust = smoothstep(0.35, 0.95, gustBand) * uGust;
    col *= 1.0 - gust * 0.18;

    // Reflexo do céu (Fresnel) + especular do sol
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    col = mix(col, uSkyColor, fres * 0.55);
    vec3 H = normalize(uSunDir + V);
    float spec = pow(max(dot(N, H), 0.0), 220.0) * 1.6;
    float glitter = pow(max(dot(N, H), 0.0), 40.0) * 0.25;
    col += (spec + glitter) * vec3(1.0, 0.92, 0.78);

    // Espuma nas cristas
    float foam = smoothstep(1.05, 1.55, vElev + n1 * 0.15);
    col = mix(col, vec3(0.95), foam * 0.35);

    // FogExp2 manual (combina com a cena)
    float dist = length(cameraPosition - vWorld);
    float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    col = mix(col, uFogColor, clamp(f, 0.0, 1.0));

    gl_FragColor = vec4(col, 1.0);
  }
`;

export interface WaterUniforms {
  uTime: THREE.IUniform<number>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uDeepColor: THREE.IUniform<THREE.Color>;
  uShallowColor: THREE.IUniform<THREE.Color>;
  uSkyColor: THREE.IUniform<THREE.Color>;
  uFogDensity: THREE.IUniform<number>;
  uFogColor: THREE.IUniform<THREE.Color>;
  uGust: THREE.IUniform<number>;
}

export function createWater(): { mesh: THREE.Mesh; uniforms: WaterUniforms } {
  const uniforms: WaterUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.5, 0.8, 0.3) },
    uDeepColor: { value: new THREE.Color(0x0a4a63) },
    uShallowColor: { value: new THREE.Color(0x3fb8a8) },
    uSkyColor: { value: new THREE.Color(0x9fd8e8) },
    uFogDensity: { value: 0.00055 },
    uFogColor: { value: new THREE.Color(0xcfe8ee) },
    uGust: { value: 0.6 },
  };
  const geo = new THREE.PlaneGeometry(WORLD_LENGTH + 1600, 1500, 220, 90);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(WORLD_LENGTH / 2, 0, 320);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

/** Altura da onda (mesma função do shader, simplificada) para flutuação do barco. */
export function waveHeight(x: number, z: number, t: number): number {
  return (
    Math.sin(x * 0.055 + t * 0.9) * 0.55 +
    Math.sin(z * 0.075 - t * 1.15) * 0.42 +
    Math.sin((x + z) * 0.032 + t * 0.55) * 0.7 +
    Math.sin(x * 0.21 - t * 1.7) * 0.12 +
    Math.sin(z * 0.26 + t * 2.1) * 0.09
  );
}

export { coastZ };
