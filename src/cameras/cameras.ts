import * as THREE from 'three';

export type CameraMode = 0 | 1 | 2 | 3 | 4;
export const CAMERA_COUNT = 5;

export class CameraRig {
  mode: CameraMode = 0;
  private orbitTheta = 0.6;
  private orbitPhi = 1.05;
  private orbitDist = 42;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private smoothPos = new THREE.Vector3(-30, 14, 60);
  private smoothLook = new THREE.Vector3(0, 2, 0);
  private initialized = false;

  constructor(private camera: THREE.PerspectiveCamera, private dom: HTMLElement) {
    dom.addEventListener('pointerdown', (e) => {
      if (this.mode !== 2) return;
      this.dragging = true; this.lastX = e.clientX; this.lastY = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging || this.mode !== 2) return;
      this.orbitTheta -= (e.clientX - this.lastX) * 0.005;
      this.orbitPhi = THREE.MathUtils.clamp(this.orbitPhi - (e.clientY - this.lastY) * 0.005, 0.15, 1.5);
      this.lastX = e.clientX; this.lastY = e.clientY;
    });
    window.addEventListener('pointerup', () => { this.dragging = false; });
    dom.addEventListener('wheel', (e) => {
      if (this.mode !== 2) return;
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.05, 12, 160);
    }, { passive: true });
  }

  cycle(): CameraMode {
    this.mode = ((this.mode + 1) % CAMERA_COUNT) as CameraMode;
    return this.mode;
  }

  update(dt: number, boatPos: THREE.Vector3, heading: number, time: number) {
    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();
    const fwd = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const right = new THREE.Vector3(fwd.z, 0, -fwd.x);

    switch (this.mode) {
      case 0: { // Terceira pessoa dinâmica
        targetPos.copy(boatPos).addScaledVector(fwd, -13).add(new THREE.Vector3(0, 6.5, 0));
        targetLook.copy(boatPos).addScaledVector(fwd, 10).add(new THREE.Vector3(0, 2.2, 0));
        break;
      }
      case 1: { // A bordo / veleijador
        targetPos.copy(boatPos).addScaledVector(fwd, -1.5).add(new THREE.Vector3(0, 2.6, 0));
        targetLook.copy(boatPos).addScaledVector(fwd, 30).add(new THREE.Vector3(0, 3.2, 0));
        break;
      }
      case 2: { // Orbital livre
        const sp = Math.sin(this.orbitPhi), cp = Math.cos(this.orbitPhi);
        targetPos.set(
          boatPos.x + Math.sin(this.orbitTheta) * sp * this.orbitDist,
          boatPos.y + cp * this.orbitDist + 4,
          boatPos.z + Math.cos(this.orbitTheta) * sp * this.orbitDist,
        );
        targetLook.copy(boatPos).add(new THREE.Vector3(0, 2, 0));
        break;
      }
      case 3: { // Cinematográfica lateral (perfil contra os morros)
        const side = Math.sin(time * 0.05) > 0 ? 1 : -1;
        targetPos.copy(boatPos).addScaledVector(right, 20 * side).add(new THREE.Vector3(0, 3.5, 0));
        targetLook.copy(boatPos).add(new THREE.Vector3(0, 3, 0));
        break;
      }
      case 4: { // Panorâmica / aérea
        targetPos.copy(boatPos).add(new THREE.Vector3(-40, 85, 95));
        targetLook.copy(boatPos).add(new THREE.Vector3(30, 0, -30));
        break;
      }
    }

    if (!this.initialized) {
      this.smoothPos.copy(targetPos);
      this.smoothLook.copy(targetLook);
      this.initialized = true;
    }
    const k = this.mode === 1 ? 1 : Math.min(1, dt * 3.2);
    this.smoothPos.lerp(targetPos, k);
    this.smoothLook.lerp(targetLook, Math.min(1, dt * 4.5));
    this.camera.position.copy(this.smoothPos);
    this.camera.lookAt(this.smoothLook);
  }

  snapTo(boatPos: THREE.Vector3, heading: number) {
    this.initialized = false;
    this.update(0.016, boatPos, heading, 0);
  }
}
