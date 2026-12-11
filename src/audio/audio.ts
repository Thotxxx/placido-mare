// Tone.js é carregado sob demanda (dynamic import) para manter o primeiro
// frame < 3s; os tipos são importados apenas em tempo de compilação.
import type * as ToneTypes from 'tone';
type ToneModule = typeof ToneTypes;
let Tone: ToneModule = null as unknown as ToneModule;
async function loadTone(): Promise<ToneModule> {
  if (!(Tone as unknown)) Tone = (await import('tone')) as ToneModule;
  return Tone;
}

/**
 * Rádio Lo-Fi Bossa Nova 100% no navegador (Tone.js + síntese local).
 * Faixas completas distintas com crossfade, paisagem sonora do mar procedural
 * e smart ducking perto da linha de espuma / em rajadas.
 * Samples externos podem ser colocados em /public/music/ (carregados sob demanda).
 */

export interface Track {
  title: string;
  root: string; // nota raiz
  progression: string[][]; // acordes (notas) por compasso
  bpm: number;
  melodySeed: number;
}

const CHORD = (root: string, type: 'maj7' | 'm7' | '69' | '7b9'): string[] => {
  // Sem Tone.Frequency aqui (módulo ainda não carregado): parse manual da nota
  const semis: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const m = /^([A-G])(#|b)?(\d)$/.exec(root);
  if (!m) return [root];
  let midi = semis[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
  const iv: Record<string, number[]> = {
    maj7: [0, 4, 7, 11],
    m7: [0, 3, 7, 10],
    '69': [0, 4, 7, 9, 14],
    '7b9': [0, 4, 10, 13],
  };
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return iv[type].map((i) => {
    const n = midi + i;
    return `${names[n % 12]}${Math.floor(n / 12) - 1}`;
  });
  void midi;
};

export const TRACKS: Track[] = [
  { title: 'Brisa da Joatinga', root: 'D3', bpm: 78, melodySeed: 11, progression: [CHORD('D3', 'maj7'), CHORD('G3', '69'), CHORD('A3', '7b9'), CHORD('D3', 'maj7')] },
  { title: 'Tarde no Arpoador', root: 'C3', bpm: 84, melodySeed: 23, progression: [CHORD('C3', 'maj7'), CHORD('A3', 'm7'), CHORD('D3', '7b9'), CHORD('G3', '69')] },
  { title: 'Horizonte das Cagarras', root: 'F3', bpm: 72, melodySeed: 37, progression: [CHORD('F3', 'maj7'), CHORD('D3', 'm7'), CHORD('G3', '7b9'), CHORD('C3', '69')] },
  { title: 'Sombra da Gávea', root: 'Bb2', bpm: 76, melodySeed: 41, progression: [CHORD('Bb2', 'maj7'), CHORD('G3', 'm7'), CHORD('C3', '7b9'), CHORD('F3', '69')] },
  { title: 'Chegada na Urca', root: 'Eb3', bpm: 88, melodySeed: 53, progression: [CHORD('Eb3', 'maj7'), CHORD('C3', 'm7'), CHORD('F3', '7b9'), CHORD('Bb2', '69')] },
  { title: 'Maré de Copacabana', root: 'A2', bpm: 82, melodySeed: 67, progression: [CHORD('A2', 'm7'), CHORD('D3', '7b9'), CHORD('G3', 'maj7'), CHORD('E3', '7b9')] },
];

export class RadioEngine {
  private started = false;
  private trackIndex = 0;
  private loop: ToneTypes.Loop | null = null;
  private bar = 0;
  private step = 0;
  private rngState = 1;

  private musicGain!: ToneTypes.Gain;
  private seaGain!: ToneTypes.Gain;
  private guitar!: ToneTypes.PolySynth;
  private rhodes!: ToneTypes.PolySynth;
  private bass!: ToneTypes.MonoSynth;
  private brush!: ToneTypes.NoiseSynth;
  private shaker!: ToneTypes.NoiseSynth;
  private melody!: ToneTypes.Synth;
  private seaNoise!: ToneTypes.Noise;
  private seaFilter!: ToneTypes.Filter;
  private hullNoise!: ToneTypes.Noise;
  private hullFilter!: ToneTypes.Filter;
  private luffNoise!: ToneTypes.Noise;

  musicVolume = 0.8;
  seaVolume = 0.7;
  playing = false;
  onTrackChange: ((title: string) => void) | null = null;

  private rand(): number {
    this.rngState = (this.rngState * 1103515245 + 12345) & 0x7fffffff;
    return this.rngState / 0x7fffffff;
  }

  async start() {
    const Tone = await loadTone();
    if (this.started) { await Tone.start(); return; }
    await Tone.start();
    this.started = true;

    // Cadeia lo-fi: passa-baixas morno + leve saturação
    const master = new Tone.Gain(0.9);
    const lp = new Tone.Filter(3200, 'lowpass');
    const sat = new Tone.Distortion(0.08);
    master.chain(lp, sat, Tone.Destination);

    this.musicGain = new Tone.Gain(this.musicVolume);
    this.musicGain.connect(master);
    this.seaGain = new Tone.Gain(this.seaVolume);
    this.seaGain.connect(master);

    // Violão de nylon (karplus-ish via PolySynth triangular + decay)
    this.guitar = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.004, decay: 0.55, sustain: 0.08, release: 0.9 },
    });
    this.guitar.volume.value = -13;
    this.guitar.connect(this.musicGain);

    // Rhodes quente
    this.rhodes = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sine' },
      envelope: { attack: 0.01, decay: 1.4, sustain: 0.25, release: 1.8 },
    });
    this.rhodes.volume.value = -19;
    const rhodesFilter = new Tone.Filter(1800, 'lowpass');
    this.rhodes.chain(rhodesFilter, this.musicGain);

    // Contrabaixo suave
    this.bass = new Tone.MonoSynth({
      oscillator: { type: 'sine' },
      filter: { Q: 1, type: 'lowpass', rolloff: -24 },
      envelope: { attack: 0.01, decay: 0.4, sustain: 0.5, release: 0.8 },
      filterEnvelope: { attack: 0.01, decay: 0.3, sustain: 0.4, baseFrequency: 120, octaves: 2 },
    });
    this.bass.volume.value = -11;
    this.bass.connect(this.musicGain);

    // Vassourinha (brush) + rimshot
    this.brush = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.002, decay: 0.09, sustain: 0 } });
    this.brush.volume.value = -24;
    this.brush.connect(this.musicGain);

    // Shaker/ganzá
    this.shaker = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.05, sustain: 0 } });
    this.shaker.volume.value = -30;
    const shakerFilter = new Tone.Filter(6000, 'highpass');
    this.shaker.chain(shakerFilter, this.musicGain);

    // Melodia ocasional (flauta/sax/vibrafone sintetizados)
    this.melody = new Tone.Synth({
      oscillator: { type: 'sine' },
      envelope: { attack: 0.06, decay: 0.4, sustain: 0.3, release: 1.2 },
    });
    this.melody.volume.value = -17;
    const vib = new Tone.Vibrato(4.5, 0.12);
    this.melody.chain(vib, this.musicGain);

    // ── Paisagem sonora do mar ──
    this.seaNoise = new Tone.Noise('pink');
    this.seaFilter = new Tone.Filter(500, 'lowpass');
    this.seaNoise.chain(this.seaFilter, this.seaGain);
    this.seaNoise.volume.value = -16;
    this.seaNoise.start();

    this.hullNoise = new Tone.Noise('white');
    this.hullFilter = new Tone.Filter(900, 'bandpass');
    this.hullNoise.chain(this.hullFilter, this.seaGain);
    this.hullNoise.volume.value = -40;
    this.hullNoise.start();

    this.luffNoise = new Tone.Noise('white');
    const luffFilter = new Tone.Filter(2400, 'bandpass');
    this.luffNoise.chain(luffFilter, this.seaGain);
    this.luffNoise.volume.value = -45;
    this.luffNoise.start();

    this.loadTrack(0);
    this.playing = true;
  }

  private loadTrack(idx: number) {
    this.trackIndex = ((idx % TRACKS.length) + TRACKS.length) % TRACKS.length;
    const track = TRACKS[this.trackIndex];
    this.rngState = track.melodySeed * 7919;
    Tone.Transport.bpm.value = track.bpm;
    Tone.Transport.swing = 0.12;
    Tone.Transport.swingSubdivision = '16n';
    this.bar = 0; this.step = 0;
    if (this.loop) this.loop.dispose();
    this.loop = new Tone.Loop((time) => this.scheduleBar(time), '1m');
    this.loop.start(0);
    if (Tone.Transport.state !== 'started') Tone.Transport.start();
    this.onTrackChange?.(track.title);
  }

  private scheduleBar(time: number) {
    const track = TRACKS[this.trackIndex];
    const chord = track.progression[this.bar % track.progression.length];
    const rootMidi = Tone.Frequency(track.root).toMidi();

    // Batida sincopada de violão (bossa): 8 colcheias com acentos
    const pattern = [1, 0, 1, 1, 0, 1, 1, 0];
    for (let s = 0; s < 8; s++) {
      if (!pattern[s]) continue;
      const t = time + s * Tone.Time('8n').toSeconds();
      const notes = [chord[s % chord.length], chord[(s + 2) % chord.length]];
      this.guitar.triggerAttackRelease(notes, '8n', t, s % 2 ? 0.32 : 0.5);
      if (s === 0 || s === 4) {
        this.rhodes.triggerAttackRelease(chord, '2n', t, 0.22);
      }
      if (s % 2 === 0) this.shaker.triggerAttackRelease('32n', t, 0.5);
    }
    // Vassourinha: tempos fortes + rimshot no 2 e 4
    this.brush.triggerAttackRelease('16n', time, 0.7);
    this.brush.triggerAttackRelease('16n', time + Tone.Time('2n').toSeconds(), 0.55);
    this.brush.triggerAttackRelease('16n', time + Tone.Time('4n').toSeconds(), 0.8);

    // Baixo: fundamental no 1, quinta no 3
    const bassRoot = Tone.Frequency(rootMidi - 12, 'midi').toNote();
    const bassFifth = Tone.Frequency(rootMidi - 5, 'midi').toNote();
    this.bass.triggerAttackRelease(bassRoot, '4n', time, 0.8);
    this.bass.triggerAttackRelease(bassFifth, '4n', time + Tone.Time('2n').toSeconds(), 0.55);

    // Melodia esparsa (flauta) — probabilidade baixa por compasso
    if (this.rand() < 0.55) {
      const scale = [0, 2, 4, 7, 9, 11, 12, 14];
      let deg = 3 + Math.floor(this.rand() * 3);
      for (let s = 0; s < 8; s += 2) {
        if (this.rand() < 0.45) {
          deg = THREE_CLAMP(deg + (this.rand() < 0.5 ? -1 : 1), 0, scale.length - 1);
          const note = Tone.Frequency(rootMidi + 12 + scale[deg], 'midi').toNote();
          this.melody.triggerAttackRelease(note, '8n', time + s * Tone.Time('8n').toSeconds(), 0.4);
        }
      }
    }
    this.bar++;
    // Troca de faixa a cada 8 compassos com crossfade implícito (novo loop)
    if (this.bar >= 8) {
      const next = this.trackIndex + 1;
      Tone.Draw.schedule(() => this.loadTrack(next), time + Tone.Time('1m').toSeconds());
    }
  }

  nextTrack() {
    if (!this.started) return;
    this.loadTrack(this.trackIndex + 1);
  }

  setPlaying(p: boolean) {
    this.playing = p;
    if (!this.started || !(Tone as unknown)) return;
    if (p) Tone.Transport.start(); else Tone.Transport.pause();
  }

  setMusicVolume(v: number) {
    this.musicVolume = v;
    if (this.started) this.musicGain.gain.rampTo(v, 0.2);
  }

  setSeaVolume(v: number) {
    this.seaVolume = v;
    if (this.started) this.seaGain.gain.rampTo(v, 0.2);
  }

  /** Smart ducking + timbres do mar conforme velocidade, panejamento e repulsão. */
  updateSea(speedKt: number, luffing: number, repulsion: number, gust: number) {
    if (!this.started || !(Tone as unknown)) return;
    const now = Tone.now();
    // Marulho sobe com velocidade e perto da costa
    const seaLevel = -20 + Math.min(10, speedKt * 0.7) + repulsion * 7 + (gust - 1) * 4;
    this.seaNoise.volume.rampTo(THREE_CLAMP(seaLevel, -26, -8), 0.4, now);
    this.seaFilter.frequency.rampTo(420 + speedKt * 26 + repulsion * 500, 0.4, now);
    // Água cortando os cascos
    const hullLevel = speedKt > 1 ? -34 + speedKt * 1.5 : -45;
    this.hullNoise.volume.rampTo(THREE_CLAMP(hullLevel, -45, -14), 0.3, now);
    this.hullFilter.frequency.rampTo(600 + speedKt * 55, 0.3, now);
    // Panejamento
    this.luffNoise.volume.rampTo(luffing > 0.25 ? -30 + luffing * 8 : -45, 0.15, now);
    // Ducking: música recua perto da espuma / em rajadas
    const duck = 1 - repulsion * 0.35 - Math.max(0, gust - 1.15) * 0.5;
    this.musicGain.gain.rampTo(this.musicVolume * THREE_CLAMP(duck, 0.45, 1), 0.6, now);
  }

  /** Estalo suave ao entrar no ângulo ótimo. */
  snap() {
    if (!this.started || !(Tone as unknown)) return;
    this.brush.triggerAttackRelease('32n', Tone.now(), 0.9);
  }

  get currentTitle(): string {
    return TRACKS[this.trackIndex]?.title ?? '';
  }
}

function THREE_CLAMP(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}
