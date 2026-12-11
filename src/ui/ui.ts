import { t, getLang, setLang, LANGS, LANG_LABELS, type Lang } from '../i18n/i18n';
import { STAMP_IDS, loadStamps, loadCrossings } from '../logbook/logbook';
import type { Quality } from '../scene/scene';
import type { WeatherPreset } from '../weather/weather';

export interface UiCallbacks {
  onSail: () => void;
  onToggleAutoTrim: () => void;
  onToggleAutopilot: () => void;
  onCycleCamera: () => void;
  onPostcard: () => void;
  onTeleport: (x: number) => void;
  onPreset: (p: WeatherPreset) => void;
  onWindManual: (kt: number, dirDeg: number) => void;
  onQuality: (q: Quality) => void;
  onSailColors: (presetIndex: number) => void;
  onHullColor: (hex: string) => void;
  onMusicVolume: (v: number) => void;
  onSeaVolume: (v: number) => void;
  onPlayPause: () => void;
  onNextTrack: () => void;
  onTouchToggle: (on: boolean) => void;
  onContinueAfterArrival: () => void;
  onArrivalPostcard: () => void;
  onLangChange: (l: Lang) => void;
  // Touch controls
  touchState: { rudder: number; sheet: number };
}

const VERSION = typeof APP_VERSION !== 'undefined' ? APP_VERSION : '1.0.0';
const HASH = typeof GIT_HASH !== 'undefined' ? GIT_HASH : 'dev';

export class Ui {
  root: HTMLElement;
  private cb: UiCallbacks;
  private hudEls: Record<string, HTMLElement> = {};
  private menuOpen = false;
  private zen = false;
  private tipTimer = 0;
  private camToastTimer = 0;
  private stampTimer = 0;
  private started = false;

  constructor(container: HTMLElement, cb: UiCallbacks) {
    this.cb = cb;
    this.root = document.createElement('div');
    this.root.id = 'ui-root';
    container.appendChild(this.root);
    this.build();
    this.applyLang();
  }

  private el(html: string): HTMLElement {
    const d = document.createElement('div');
    d.innerHTML = html;
    return d.firstElementChild as HTMLElement;
  }

  private build() {
    // ── Tela inicial no mar ──
    const splash = this.el(`
      <div class="splash" id="splash">
        <div class="splash-card">
          <h1 data-i18n="title">Plácido Maré</h1>
          <p class="tagline" data-i18n="tagline"></p>
          <p class="live-wind"><span data-i18n="liveWind"></span>: <strong id="splash-wind">—</strong></p>
          <div class="splash-row">
            <button id="btn-sail" class="btn-primary" data-i18n="sail">Velejar</button>
            <select id="splash-lang" class="select-glass" aria-label="Idioma"></select>
          </div>
          <p class="controls-hint" data-i18n="controlsHint"></p>
        </div>
        <p class="version-foot"><span data-i18n="version"></span> v${VERSION} • ${HASH}</p>
      </div>`);
    this.root.appendChild(splash);
    this.hudEls.splash = splash;

    const langSel = splash.querySelector('#splash-lang') as HTMLSelectElement;
    for (const l of LANGS) {
      const o = document.createElement('option');
      o.value = l; o.textContent = LANG_LABELS[l];
      langSel.appendChild(o);
    }
    langSel.value = getLang();
    langSel.addEventListener('change', () => { setLang(langSel.value as Lang); this.applyLang(); this.cb.onLangChange(langSel.value as Lang); });
    (splash.querySelector('#btn-sail') as HTMLButtonElement).addEventListener('click', () => {
      this.started = true;
      splash.classList.add('hidden');
      this.cb.onSail();
    });

    // ── HUD ──
    const hud = this.el(`
      <div class="hud hidden" id="hud">
        <canvas id="minimap" width="220" height="86" class="minimap glass"></canvas>
        <div class="hud-top glass">
          <div class="wind-compass">
            <svg viewBox="0 0 64 64" class="compass-svg">
              <circle cx="32" cy="32" r="29" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="1.5"/>
              <g id="compass-optimal"><path d="M32 6 A26 26 0 0 1 52 20 L32 32 Z" fill="rgba(127,212,201,.35)"/></g>
              <line id="compass-true" x1="32" y1="32" x2="32" y2="8" stroke="#ffd166" stroke-width="3" stroke-linecap="round"/>
              <line id="compass-app" x1="32" y1="32" x2="32" y2="14" stroke="#7fd4c9" stroke-width="2" stroke-linecap="round"/>
              <circle cx="32" cy="32" r="3.5" fill="#fff"/>
            </svg>
            <div class="compass-labels">
              <span><i class="dot dot-true"></i><span data-i18n="wind"></span> <b id="hud-wind">—</b></span>
              <span><i class="dot dot-app"></i><span data-i18n="apparent"></span> <b id="hud-app">—</b></span>
            </div>
          </div>
          <div class="telemetry">
            <div class="tele-item"><label data-i18n="speed"></label><strong id="hud-speed">0 kt</strong></div>
            <div class="tele-item"><label data-i18n="heading"></label><strong id="hud-heading">—</strong></div>
            <div class="tele-item wide"><label data-i18n="landmark"></label><strong id="hud-landmark">—</strong></div>
          </div>
          <div class="sail-gauge">
            <label data-i18n="sheet"></label>
            <div class="gauge-track"><div class="gauge-optimal"></div><div id="gauge-needle" class="gauge-needle"></div></div>
            <div class="gauge-labels"><span>caçar</span><span>ótimo</span><span>folgar</span></div>
          </div>
        </div>
        <div class="hud-status glass">
          <button id="st-autotrim" class="status-chip" data-i18n="autoSail"></button>
          <button id="st-autopilot" class="status-chip" data-i18n="autopilot"></button>
          <button id="st-camera" class="status-chip" data-i18n="camera"></button>
          <button id="st-postcard" class="status-chip" data-i18n="postcard"></button>
          <button id="st-menu" class="status-chip icon-only" aria-label="Menu">☰</button>
        </div>
        <div id="tip" class="tip glass hidden"></div>
        <div id="cam-toast" class="cam-toast glass hidden"></div>
        <div id="stamp-toast" class="stamp-toast glass hidden"></div>
        <div id="track-toast" class="track-toast glass hidden"></div>
        <div id="touch-controls" class="touch-controls hidden">
          <div class="touch-left">
            <button id="touch-left" class="touch-btn">◀</button>
            <button id="touch-right" class="touch-btn">▶</button>
          </div>
          <div class="touch-right">
            <button id="touch-sheet-in" class="touch-btn">＋</button>
            <button id="touch-sheet-out" class="touch-btn">－</button>
          </div>
        </div>
      </div>`);
    this.root.appendChild(hud);
    this.hudEls.hud = hud;

    (hud.querySelector('#st-autotrim') as HTMLButtonElement).addEventListener('click', () => this.cb.onToggleAutoTrim());
    (hud.querySelector('#st-autopilot') as HTMLButtonElement).addEventListener('click', () => this.cb.onToggleAutopilot());
    (hud.querySelector('#st-camera') as HTMLButtonElement).addEventListener('click', () => this.cb.onCycleCamera());
    (hud.querySelector('#st-postcard') as HTMLButtonElement).addEventListener('click', () => this.cb.onPostcard());
    (hud.querySelector('#st-menu') as HTMLButtonElement).addEventListener('click', () => this.toggleMenu());

    // Touch
    const bindHold = (id: string, fn: (down: boolean) => void) => {
      const b = hud.querySelector(id) as HTMLButtonElement;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(true); });
      b.addEventListener('pointerup', () => fn(false));
      b.addEventListener('pointerleave', () => fn(false));
      b.addEventListener('pointercancel', () => fn(false));
    };
    bindHold('#touch-left', (d) => { this.cb.touchState.rudder = d ? -1 : 0; });
    bindHold('#touch-right', (d) => { this.cb.touchState.rudder = d ? 1 : 0; });
    bindHold('#touch-sheet-in', (d) => { this.cb.touchState.sheet = d ? 1 : 0; });
    bindHold('#touch-sheet-out', (d) => { this.cb.touchState.sheet = d ? -1 : 0; });

    // ── Menu lateral ──
    const menu = this.el(`
      <aside class="side-menu glass hidden" id="side-menu">
        <div class="menu-head">
          <strong data-i18n="menu">Menu</strong>
          <button id="menu-close" class="icon-btn" data-i18n="close">Fechar</button>
        </div>
        <section>
          <h3 data-i18n="weather"></h3>
          <div class="btn-row" id="preset-row">
            <button data-preset="live" data-i18n="live"></button>
            <button data-preset="morning" data-i18n="morning"></button>
            <button data-preset="afternoon" data-i18n="afternoon"></button>
            <button data-preset="sunset" data-i18n="sunset"></button>
            <button data-preset="night" data-i18n="night"></button>
            <button data-preset="fog" data-i18n="fog"></button>
          </div>
          <label class="range-label"><span data-i18n="windSpeed"></span> <b id="wind-kt-label">12 kt</b>
            <input type="range" id="wind-kt" min="2" max="28" step="1" value="12"></label>
          <label class="range-label"><span data-i18n="windDir"></span> <b id="wind-dir-label">140°</b>
            <input type="range" id="wind-dir" min="0" max="359" step="5" value="140"></label>
        </section>
        <section>
          <h3 data-i18n="boat"></h3>
          <label><span data-i18n="sailColors"></span>
            <select id="sail-preset" class="select-glass">
              <option value="0">Clássico Hobie</option><option value="1">Pôr do Sol</option>
              <option value="2">Maré Verde</option><option value="3">Meia-Noite</option>
            </select></label>
          <label><span data-i18n="hullColor"></span>
            <input type="color" id="hull-color" value="#f2f0ea"></label>
        </section>
        <section>
          <h3 data-i18n="audio"></h3>
          <div class="now-playing"><span data-i18n="track"></span>: <b id="now-track">—</b></div>
          <div class="btn-row">
            <button id="audio-playpause" data-i18n="play"></button>
            <button id="audio-next" data-i18n="nextTrack"></button>
          </div>
          <label class="range-label"><span data-i18n="musicVol"></span>
            <input type="range" id="vol-music" min="0" max="100" value="80"></label>
          <label class="range-label"><span data-i18n="seaVol"></span>
            <input type="range" id="vol-sea" min="0" max="100" value="70"></label>
        </section>
        <section>
          <h3 data-i18n="logbook"></h3>
          <div id="stamps" class="stamps"></div>
          <h4 data-i18n="crossings"></h4>
          <div id="crossings" class="crossings"></div>
        </section>
        <section>
          <h3 data-i18n="teleport"></h3>
          <div class="btn-row" id="teleport-row">
            <button data-x="60">Barra</button><button data-x="1050">São Conrado</button>
            <button data-x="2450">Ipanema</button><button data-x="3300">Copacabana</button>
            <button data-x="4180">Praia Vermelha</button>
          </div>
        </section>
        <section>
          <h3 data-i18n="quality"></h3>
          <div class="btn-row" id="quality-row">
            <button data-q="low" data-i18n="low"></button>
            <button data-q="medium" data-i18n="medium"></button>
            <button data-q="high" data-i18n="high"></button>
          </div>
          <label class="check-label"><input type="checkbox" id="touch-toggle"> <span data-i18n="touch"></span></label>
          <label><span>Idioma</span>
            <select id="menu-lang" class="select-glass"></select></label>
        </section>
        <section class="about">
          <h3 data-i18n="about"></h3>
          <p>Plácido Maré v${VERSION} • ${HASH}<br>Three.js + TypeScript + Vite • Cloudflare Workers</p>
          <p class="controls-hint" data-i18n="controlsHint"></p>
        </section>
      </aside>`);
    this.root.appendChild(menu);
    this.hudEls.menu = menu;

    (menu.querySelector('#menu-close') as HTMLButtonElement).addEventListener('click', () => this.toggleMenu(false));
    menu.querySelectorAll('[data-preset]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onPreset((b as HTMLElement).dataset.preset as WeatherPreset));
    });
    const windKt = menu.querySelector('#wind-kt') as HTMLInputElement;
    const windDir = menu.querySelector('#wind-dir') as HTMLInputElement;
    const emitWind = () => {
      (menu.querySelector('#wind-kt-label') as HTMLElement).textContent = `${windKt.value} kt`;
      (menu.querySelector('#wind-dir-label') as HTMLElement).textContent = `${windDir.value}°`;
      this.cb.onWindManual(Number(windKt.value), Number(windDir.value));
    };
    windKt.addEventListener('input', emitWind);
    windDir.addEventListener('input', emitWind);
    (menu.querySelector('#sail-preset') as HTMLSelectElement).addEventListener('change', (e) => {
      this.cb.onSailColors(Number((e.target as HTMLSelectElement).value));
    });
    (menu.querySelector('#hull-color') as HTMLInputElement).addEventListener('input', (e) => {
      this.cb.onHullColor((e.target as HTMLInputElement).value);
    });
    (menu.querySelector('#audio-playpause') as HTMLButtonElement).addEventListener('click', (e) => {
      this.cb.onPlayPause();
      (e.target as HTMLButtonElement).textContent = this.cb.touchState ? (e.target as HTMLButtonElement).textContent : '';
    });
    (menu.querySelector('#audio-next') as HTMLButtonElement).addEventListener('click', () => this.cb.onNextTrack());
    (menu.querySelector('#vol-music') as HTMLInputElement).addEventListener('input', (e) => {
      this.cb.onMusicVolume(Number((e.target as HTMLInputElement).value) / 100);
    });
    (menu.querySelector('#vol-sea') as HTMLInputElement).addEventListener('input', (e) => {
      this.cb.onSeaVolume(Number((e.target as HTMLInputElement).value) / 100);
    });
    menu.querySelectorAll('[data-x]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onTeleport(Number((b as HTMLElement).dataset.x)));
    });
    menu.querySelectorAll('[data-q]').forEach((b) => {
      b.addEventListener('click', () => this.cb.onQuality((b as HTMLElement).dataset.q as Quality));
    });
    (menu.querySelector('#touch-toggle') as HTMLInputElement).addEventListener('change', (e) => {
      this.cb.onTouchToggle((e.target as HTMLInputElement).checked);
    });
    const menuLang = menu.querySelector('#menu-lang') as HTMLSelectElement;
    for (const l of LANGS) {
      const o = document.createElement('option');
      o.value = l; o.textContent = LANG_LABELS[l];
      menuLang.appendChild(o);
    }
    menuLang.value = getLang();
    menuLang.addEventListener('change', () => {
      setLang(menuLang.value as Lang);
      this.applyLang();
      this.cb.onLangChange(menuLang.value as Lang);
    });

    // ── Cartão de chegada ──
    const arrival = this.el(`
      <div class="arrival glass hidden" id="arrival">
        <h2 data-i18n="arrivalTitle"></h2>
        <p data-i18n="arrivalBody"></p>
        <div class="arrival-stats">
          <span><label data-i18n="time"></label><b id="arr-time">—</b></span>
          <span><label data-i18n="distance"></label><b id="arr-dist">—</b></span>
          <span><label data-i18n="avgSpeed"></label><b id="arr-avg">—</b></span>
          <span><label data-i18n="wind"></label><b id="arr-wind">—</b></span>
        </div>
        <div class="btn-row">
          <button id="arr-postcard" class="btn-primary" data-i18n="arrivalPostcard"></button>
          <button id="arr-continue" data-i18n="continueSailing"></button>
        </div>
      </div>`);
    this.root.appendChild(arrival);
    this.hudEls.arrival = arrival;
    (arrival.querySelector('#arr-continue') as HTMLButtonElement).addEventListener('click', () => {
      arrival.classList.add('hidden');
      this.cb.onContinueAfterArrival();
    });
    (arrival.querySelector('#arr-postcard') as HTMLButtonElement).addEventListener('click', () => this.cb.onArrivalPostcard());

    this.refreshLogbook();
  }

  applyLang() {
    this.root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n || '');
    });
    const splashLang = this.root.querySelector('#splash-lang') as HTMLSelectElement | null;
    const menuLang = this.root.querySelector('#menu-lang') as HTMLSelectElement | null;
    if (splashLang) splashLang.value = getLang();
    if (menuLang) menuLang.value = getLang();
    this.refreshLogbook();
  }

  showHud() {
    this.hudEls.hud?.classList.remove('hidden');
  }

  setZen(on: boolean) {
    this.zen = on;
    this.hudEls.hud?.classList.toggle('hidden', on);
    if (!on && this.started) this.hudEls.hud?.classList.remove('hidden');
  }
  get isZen() { return this.zen; }

  toggleMenu(force?: boolean) {
    this.menuOpen = force ?? !this.menuOpen;
    this.hudEls.menu?.classList.toggle('hidden', !this.menuOpen);
    if (this.menuOpen) this.refreshLogbook();
  }

  setSplashWind(label: string) {
    const el = this.root.querySelector('#splash-wind');
    if (el) el.textContent = label;
  }

  setNowTrack(title: string) {
    const el = this.root.querySelector('#now-track');
    if (el) el.textContent = title;
    this.showTrackToast(title);
  }

  private showTrackToast(title: string) {
    const el = this.hudEls.hud?.querySelector('#track-toast') as HTMLElement | null;
    if (!el) return;
    el.textContent = `♪ ${title}`;
    el.classList.remove('hidden');
    setTimeout(() => el.classList.add('hidden'), 3500);
  }

  showTip(key: string) {
    const el = this.hudEls.hud?.querySelector('#tip') as HTMLElement | null;
    if (!el) return;
    el.textContent = t(key);
    el.classList.remove('hidden');
    clearTimeout(this.tipTimer);
    this.tipTimer = window.setTimeout(() => el.classList.add('hidden'), 4200);
  }

  showCameraToast(mode: number) {
    const el = this.hudEls.hud?.querySelector('#cam-toast') as HTMLElement | null;
    if (!el) return;
    el.textContent = t(`cam${mode}`);
    el.classList.remove('hidden');
    clearTimeout(this.camToastTimer);
    this.camToastTimer = window.setTimeout(() => el.classList.add('hidden'), 2000);
  }

  showStampToast(stampKey: string) {
    const el = this.hudEls.hud?.querySelector('#stamp-toast') as HTMLElement | null;
    if (!el) return;
    el.innerHTML = `${t('stampUnlocked')}<br><b>${t(stampKey)}</b>`;
    el.classList.remove('hidden');
    clearTimeout(this.stampTimer);
    this.stampTimer = window.setTimeout(() => el.classList.add('hidden'), 3000);
  }

  setStatus(autoTrim: boolean, autopilot: boolean, camMode: number) {
    const at = this.hudEls.hud?.querySelector('#st-autotrim') as HTMLElement | null;
    const ap = this.hudEls.hud?.querySelector('#st-autopilot') as HTMLElement | null;
    const cam = this.hudEls.hud?.querySelector('#st-camera') as HTMLElement | null;
    at?.classList.toggle('on', autoTrim);
    ap?.classList.toggle('on', autopilot);
    if (cam) cam.textContent = `${t('camera')}: ${t(`cam${camMode}`)}`;
  }

  updateTelemetry(o: {
    windLabel: string; appLabel: string; speedKt: number; headingDeg: number;
    landmark: string; sailAngle: number; optimal: boolean;
    trueDirDeg: number; appDirDeg: number;
  }) {
    const q = (s: string) => this.hudEls.hud?.querySelector(s) as HTMLElement | null;
    const w = q('#hud-wind'); if (w) w.textContent = o.windLabel;
    const a = q('#hud-app'); if (a) a.textContent = o.appLabel;
    const sp = q('#hud-speed'); if (sp) sp.textContent = `${o.speedKt.toFixed(1)} kt`;
    const hd = q('#hud-heading'); if (hd) hd.textContent = `${Math.round(o.headingDeg)}°`;
    const lm = q('#hud-landmark'); if (lm) lm.textContent = o.landmark;
    const needle = q('#gauge-needle');
    if (needle) {
      const pct = Math.min(100, Math.max(0, (o.sailAngle / 1.4) * 100));
      needle.style.left = `${pct}%`;
      needle.classList.toggle('optimal', o.optimal);
    }
    const ct = this.hudEls.hud?.querySelector('#compass-true') as SVGLineElement | null;
    const ca = this.hudEls.hud?.querySelector('#compass-app') as SVGLineElement | null;
    if (ct) ct.setAttribute('transform', `rotate(${o.trueDirDeg} 32 32)`);
    if (ca) ca.setAttribute('transform', `rotate(${o.appDirDeg} 32 32)`);
  }

  drawMinimap(boatX: number, boatZ: number, heading: number) {
    const canvas = this.hudEls.hud?.querySelector('#minimap') as HTMLCanvasElement | null;
    if (!canvas) return;
    const g = canvas.getContext('2d');
    if (!g) return;
    const W = canvas.width, H = canvas.height;
    g.clearRect(0, 0, W, H);
    // Mar
    g.fillStyle = 'rgba(20,90,110,0.55)';
    g.fillRect(0, 0, W, H);
    // Terra (faixa superior) — forma simplificada da costa
    g.fillStyle = 'rgba(232,213,168,0.9)';
    g.beginPath();
    g.moveTo(0, 0);
    for (let px = 0; px <= W; px += 8) {
      const wx = (px / W) * 4400;
      const py = 26 + Math.sin(wx * 0.004) * 6;
      g.lineTo(px, py);
    }
    g.lineTo(W, 0);
    g.closePath();
    g.fill();
    // Linha de espuma 50m
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 1.5;
    g.beginPath();
    for (let px = 0; px <= W; px += 8) {
      const wx = (px / W) * 4400;
      const py = 34 + Math.sin(wx * 0.004) * 6;
      if (px === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.stroke();
    // Ilhas Cagarras
    g.fillStyle = 'rgba(138,131,120,0.95)';
    for (const [ix, iz] of [[2380, 300], [2520, 360]] as const) {
      const px = (ix / 4400) * W;
      const py = 34 + ((iz - 50) / 700) * (H - 44);
      g.beginPath(); g.arc(px, py, 4, 0, Math.PI * 2); g.fill();
    }
    // Barco + rumo
    const bx = (boatX / 4400) * W;
    const by = 34 + Math.max(0, Math.min(1, (boatZ - 50) / 700)) * (H - 44);
    g.save();
    g.translate(bx, by);
    g.rotate(heading);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(0, -6); g.lineTo(4, 5); g.lineTo(-4, 5); g.closePath();
    g.fill();
    g.restore();
    // Início/fim
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.font = '9px sans-serif';
    g.fillText('Barra', 4, H - 6);
    g.textAlign = 'right';
    g.fillText('Praia Vermelha', W - 4, H - 6);
    g.textAlign = 'left';
  }

  showArrival(stats: { time: string; distance: string; avg: string; wind: string }) {
    const a = this.hudEls.arrival;
    if (!a) return;
    (a.querySelector('#arr-time') as HTMLElement).textContent = stats.time;
    (a.querySelector('#arr-dist') as HTMLElement).textContent = stats.distance;
    (a.querySelector('#arr-avg') as HTMLElement).textContent = stats.avg;
    (a.querySelector('#arr-wind') as HTMLElement).textContent = stats.wind;
    a.classList.remove('hidden');
  }

  hideArrival() { this.hudEls.arrival?.classList.add('hidden'); }

  setTouchVisible(on: boolean) {
    const el = this.hudEls.hud?.querySelector('#touch-controls') as HTMLElement | null;
    el?.classList.toggle('hidden', !on);
  }

  refreshLogbook() {
    const stampsEl = this.root.querySelector('#stamps') as HTMLElement | null;
    const crossEl = this.root.querySelector('#crossings') as HTMLElement | null;
    if (stampsEl) {
      const owned = loadStamps();
      stampsEl.innerHTML = STAMP_IDS.map((id) =>
        `<span class="stamp ${owned.includes(id) ? 'owned' : 'locked'}" title="${t(id)}">${owned.includes(id) ? '✦' : '·'} ${t(id)}</span>`,
      ).join('');
    }
    if (crossEl) {
      const all = loadCrossings();
      crossEl.innerHTML = all.length
        ? all.map((c) => `<div class="crossing">${c.label}</div>`).join('')
        : `<p class="muted">${t('noCrossings')}</p>`;
    }
  }

  setPlayPauseLabel(playing: boolean) {
    const b = this.root.querySelector('#audio-playpause') as HTMLButtonElement | null;
    if (b) b.textContent = playing ? t('pause') : t('play');
  }
}
