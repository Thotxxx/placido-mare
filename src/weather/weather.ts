export type WeatherPreset = 'live' | 'morning' | 'afternoon' | 'sunset' | 'night' | 'fog';

export interface WeatherState {
  preset: WeatherPreset;
  windSpeedKt: number; // nós
  windDirDeg: number; // direção DE onde o vento vem (meteorológica), graus
  cloudCover: number; // 0..1
  hour: number; // hora local do Rio (0..24)
  label: string;
  isLive: boolean;
}

export const PRESETS: Record<Exclude<WeatherPreset, 'live'>, Partial<WeatherState>> = {
  morning: { windSpeedKt: 9, windDirDeg: 135, cloudCover: 0.25, hour: 8.2 },
  afternoon: { windSpeedKt: 13, windDirDeg: 150, cloudCover: 0.15, hour: 15.5 },
  sunset: { windSpeedKt: 11, windDirDeg: 160, cloudCover: 0.3, hour: 18.4 },
  night: { windSpeedKt: 8, windDirDeg: 120, cloudCover: 0.2, hour: 20.5 },
  fog: { windSpeedKt: 6, windDirDeg: 180, cloudCover: 0.85, hour: 10.0 },
};

export function fallbackWeather(): WeatherState {
  const now = new Date();
  const hour = now.getHours() + now.getMinutes() / 60;
  return {
    preset: 'live', windSpeedKt: 12, windDirDeg: 140, cloudCover: 0.3,
    hour, label: 'SE 12 kt', isLive: true,
  };
}

function compass(deg: number): string {
  const dirs = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
  return dirs[Math.round(((deg % 360) / 45)) % 8];
}

/** Open-Meteo (sem API key) para a costa do Rio. Retorna fallback em caso de falha. */
export async function fetchLiveWeather(): Promise<WeatherState> {
  try {
    const url =
      'https://api.open-meteo.com/v1/forecast?latitude=-22.98&longitude=-43.22' +
      '&current=wind_speed_10m,wind_direction_10m,cloud_cover,weather_code&wind_speed_unit=kn' +
      '&timezone=America%2FSao_Paulo';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error('weather http ' + res.status);
    const json = (await res.json()) as {
      current: { wind_speed_10m: number; wind_direction_10m: number; cloud_cover: number; time: string };
    };
    const c = json.current;
    const hour = Number(c.time.slice(11, 13)) + Number(c.time.slice(14, 16)) / 60;
    const kt = Math.round(c.wind_speed_10m);
    return {
      preset: 'live',
      windSpeedKt: Math.max(2, kt),
      windDirDeg: c.wind_direction_10m,
      cloudCover: (c.cloud_cover ?? 30) / 100,
      hour: Number.isFinite(hour) ? hour : fallbackWeather().hour,
      label: `${compass(c.wind_direction_10m)} ${kt} kt`,
      isLive: true,
    };
  } catch {
    return fallbackWeather();
  }
}

/** Sombra de vento (microclima) perto da Pedra da Gávea e do Pão de Açúcar. */
export function windShadowFactor(x: number): number {
  const gavea = Math.exp(-Math.pow((x - 420) / 260, 2)) * 0.45;
  const sugarloaf = Math.exp(-Math.pow((x - 4080) / 220, 2)) * 0.4;
  return 1 - Math.max(gavea, sugarloaf);
}

export function applyPreset(p: Exclude<WeatherPreset, 'live'>, current: WeatherState): WeatherState {
  const base = PRESETS[p];
  return {
    ...current,
    preset: p,
    isLive: false,
    windSpeedKt: base.windSpeedKt ?? current.windSpeedKt,
    windDirDeg: base.windDirDeg ?? current.windDirDeg,
    cloudCover: base.cloudCover ?? current.cloudCover,
    hour: base.hour ?? current.hour,
    label: `${p} • ${base.windSpeedKt ?? current.windSpeedKt} kt`,
  };
}
