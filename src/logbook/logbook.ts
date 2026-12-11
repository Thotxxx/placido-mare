export interface Crossing {
  date: string; // ISO
  label: string; // ex: "11 Dez • 14 kt SE • 6m 42s"
  durationSec: number;
  windLabel: string;
}

const STAMPS_KEY = 'placidomare-stamps';
const CROSSINGS_KEY = 'placidomare-crossings';

export const STAMP_IDS = [
  'stamp_largada', 'stamp_gavea', 'stamp_doisirmaos', 'stamp_cagarras',
  'stamp_arpoador', 'stamp_leme', 'stamp_noite', 'stamp_chegada',
] as const;

export function loadStamps(): string[] {
  try { return JSON.parse(localStorage.getItem(STAMPS_KEY) || '[]') as string[]; }
  catch { return []; }
}

export function unlockStamp(id: string): boolean {
  const stamps = loadStamps();
  if (stamps.includes(id)) return false;
  stamps.push(id);
  localStorage.setItem(STAMPS_KEY, JSON.stringify(stamps));
  return true;
}

export function loadCrossings(): Crossing[] {
  try { return JSON.parse(localStorage.getItem(CROSSINGS_KEY) || '[]') as Crossing[]; }
  catch { return []; }
}

export function saveCrossing(c: Crossing): void {
  const all = loadCrossings();
  all.unshift(c);
  localStorage.setItem(CROSSINGS_KEY, JSON.stringify(all.slice(0, 20)));
}

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}m ${String(s).padStart(2, '0')}s`;
}
