import * as THREE from 'three';
import { t } from '../i18n/i18n';

/** Modo Postal: captura o WebGL em alta resolução e compõe cartão compartilhável. */
export async function capturePostcard(
  renderer: THREE.WebGLRenderer,
  landmarkName: string,
  windLabel: string,
  rioTime: string,
): Promise<HTMLCanvasElement> {
  // O chamador renderiza um frame dedicado antes (preserveDrawingBuffer ativo)
  const src = renderer.domElement;
  const W = 1600, H = 1000;
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const g = out.getContext('2d')!;
  // Fundo
  g.fillStyle = '#0b3b4d';
  g.fillRect(0, 0, W, H);
  // Crop central da captura
  const scale = Math.max(W / src.width, H / src.height);
  const dw = src.width * scale, dh = src.height * scale;
  g.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
  // Moldura minimalista
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 3;
  g.strokeRect(18, 18, W - 36, H - 36);
  // Carimbo tipográfico
  const stamp = `Plácido Maré • ${landmarkName} • ${windLabel} • ${rioTime}`;
  g.font = '600 30px Georgia, serif';
  g.textAlign = 'right';
  const tw = g.measureText(stamp).width;
  g.fillStyle = 'rgba(8,32,44,0.55)';
  g.fillRect(W - tw - 70, H - 92, tw + 44, 52);
  g.fillStyle = '#ffffff';
  g.fillText(stamp, W - 48, H - 56);
  g.font = '400 22px sans-serif';
  g.textAlign = 'left';
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fillText(location.origin + location.pathname, 48, H - 56);
  void t;
  return out;
}

export async function shareOrDownload(canvas: HTMLCanvasElement, filename = 'placido-mare-postal.png') {
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) return;
  const file = new File([blob], filename, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Plácido Maré' }); return; }
    catch { /* cai para download */ }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
