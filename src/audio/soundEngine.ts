import type { HeroId } from '../data/heroes';

/**
 * Studio Web Audio synthesizer delivering:
 * 1. Five distinct 80s/90s anime hero theme soundtracks (DBZ shred-rock,
 *    ThunderCats heroic brass fanfare, ninja-funk synth, storm war-drums,
 *    and mystic shamanic arcane synth) with seamless character switching
 *    and automatic video ducking.
 * 2. Velocity-scaled 3D dice collision clacks, anime launch whooshes,
 *    cutscene impact booms, and critical roll fanfares.
 */

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface ThemeTrack {
  bpm: number;
  leadWave: OscillatorType;
  bassWave: OscillatorType;
  padWave: OscillatorType;
  leadFilterHz: number;
  leadGain: number;
  /** 32 sixteenth-note steps (2 bars); 0 = rest */
  lead: number[];
  /** 32 sixteenth-note steps; 0 = rest */
  bass: number[];
  /** 8 quarter-note chords (array of midi notes per beat) */
  chords: number[][];
  /** Kick pattern over 16 steps */
  kick: number[];
  /** Snare / taiko pattern over 16 steps */
  snare: number[];
  /** Hi-hat / shaker pattern over 16 steps */
  hat: number[];
  /** Optional arp/sparkle notes over 16 steps */
  arp: number[];
  driveDistortion?: boolean;
  reverbMix?: number;
}

const HERO_THEMES: Record<HeroId, ThemeTrack> = {
  // TIGER: High-octane DBZ electric synth-guitar rock in D minor (142 BPM)
  tiger: {
    bpm: 142,
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    padWave: 'sawtooth',
    leadFilterHz: 2600,
    leadGain: 0.14,
    driveDistortion: true,
    lead: [
      74, 0, 74, 77, 79, 0, 81, 0, 79, 77, 74, 0, 72, 0, 74, 0,
      81, 0, 81, 84, 86, 0, 84, 81, 79, 0, 77, 79, 81, 0, 0, 0,
    ],
    bass: [
      38, 38, 0, 38, 38, 0, 41, 0, 43, 43, 0, 43, 45, 0, 43, 41,
      38, 38, 0, 38, 46, 0, 46, 46, 48, 48, 0, 48, 45, 0, 43, 41,
    ],
    chords: [
      [50, 57, 62],
      [50, 57, 62],
      [55, 62, 67],
      [53, 60, 65],
      [58, 65, 70],
      [58, 65, 70],
      [60, 67, 72],
      [57, 64, 69],
    ],
    kick:  [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat:   [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    arp:   [62, 69, 74, 69, 65, 72, 77, 72, 67, 74, 79, 74, 69, 76, 81, 76],
  },

  // GOOSE: ThunderCats heroic golden brass fanfare in Bb Major (128 BPM)
  goose: {
    bpm: 128,
    leadWave: 'sawtooth',
    bassWave: 'triangle',
    padWave: 'triangle',
    leadFilterHz: 2100,
    leadGain: 0.15,
    lead: [
      70, 0, 70, 70, 77, 0, 0, 0, 75, 0, 74, 72, 74, 0, 77, 0,
      82, 0, 82, 81, 79, 0, 77, 75, 77, 0, 74, 0, 70, 0, 0, 0,
    ],
    bass: [
      46, 0, 46, 0, 46, 0, 41, 0, 43, 0, 43, 0, 41, 0, 43, 45,
      46, 0, 46, 0, 51, 0, 51, 0, 48, 0, 53, 0, 46, 0, 41, 0,
    ],
    chords: [
      [58, 62, 65, 70],
      [58, 62, 65, 70],
      [55, 58, 62, 67],
      [53, 57, 60, 65],
      [63, 67, 70, 75],
      [63, 67, 70, 75],
      [60, 65, 69, 72],
      [58, 62, 65, 70],
    ],
    kick:  [1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 1],
    hat:   [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1],
    arp:   [70, 74, 77, 82, 77, 74, 70, 74, 75, 79, 82, 87, 82, 79, 77, 74],
  },

  // FOX: Agile emerald ninja-funk / wind-blade synth in E Dorian (150 BPM)
  fox: {
    bpm: 150,
    leadWave: 'square',
    bassWave: 'sawtooth',
    padWave: 'triangle',
    leadFilterHz: 2900,
    leadGain: 0.11,
    lead: [
      76, 79, 83, 0, 81, 79, 76, 0, 74, 76, 79, 81, 83, 0, 0, 0,
      88, 0, 86, 83, 81, 79, 76, 79, 81, 0, 79, 76, 74, 0, 76, 0,
    ],
    bass: [
      40, 0, 40, 52, 0, 40, 43, 0, 45, 0, 47, 0, 50, 0, 47, 45,
      40, 0, 40, 52, 0, 43, 45, 0, 47, 0, 50, 47, 45, 0, 43, 42,
    ],
    chords: [
      [52, 55, 59, 64],
      [52, 55, 59, 64],
      [57, 61, 64, 69],
      [57, 61, 64, 69],
      [55, 59, 62, 67],
      [57, 61, 64, 69],
      [59, 62, 66, 71],
      [52, 55, 59, 64],
    ],
    kick:  [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hat:   [1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1],
    arp:   [64, 67, 71, 76, 74, 71, 67, 64, 69, 73, 76, 81, 79, 76, 71, 67],
  },

  // BEAR: Heavy storm-thunder war drums & colossal low-brass power anthem in C Minor (114 BPM)
  bear: {
    bpm: 114,
    leadWave: 'sawtooth',
    bassWave: 'sawtooth',
    padWave: 'sawtooth',
    leadFilterHz: 1600,
    leadGain: 0.15,
    driveDistortion: true,
    lead: [
      60, 0, 0, 63, 67, 0, 66, 0, 67, 0, 70, 0, 72, 0, 0, 0,
      72, 0, 70, 67, 65, 0, 63, 0, 67, 0, 63, 62, 60, 0, 0, 0,
    ],
    bass: [
      36, 36, 0, 36, 36, 0, 39, 0, 43, 0, 43, 0, 41, 0, 39, 0,
      36, 36, 0, 36, 44, 0, 44, 0, 46, 0, 43, 0, 36, 36, 0, 34,
    ],
    chords: [
      [48, 55, 60],
      [48, 55, 60],
      [51, 58, 63],
      [55, 62, 67],
      [56, 63, 68],
      [56, 63, 68],
      [58, 65, 70],
      [48, 55, 60],
    ],
    kick:  [1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0],
    hat:   [1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1],
    arp:   [60, 67, 72, 75, 79, 75, 72, 67, 68, 72, 75, 80, 79, 75, 72, 67],
  },

  // ELEPHANT: Mystic arcane Phrygian Dominant shaman synth & ritual percussion in E Phrygian Dominant (120 BPM)
  elephant: {
    bpm: 120,
    leadWave: 'triangle',
    bassWave: 'sine',
    padWave: 'sawtooth',
    leadFilterHz: 2300,
    leadGain: 0.16,
    lead: [
      64, 0, 65, 68, 69, 0, 68, 65, 64, 0, 71, 0, 72, 71, 68, 0,
      76, 0, 77, 76, 72, 71, 68, 65, 68, 0, 65, 64, 64, 0, 0, 0,
    ],
    bass: [
      40, 0, 0, 40, 41, 0, 40, 0, 40, 0, 47, 0, 48, 0, 47, 45,
      40, 0, 0, 40, 41, 0, 44, 0, 45, 0, 41, 0, 40, 0, 35, 0,
    ],
    chords: [
      [52, 56, 59, 64],
      [52, 56, 59, 64],
      [53, 57, 60, 65],
      [52, 56, 59, 64],
      [57, 60, 64, 69],
      [53, 57, 60, 65],
      [56, 59, 62, 68],
      [52, 56, 59, 64],
    ],
    kick:  [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 1],
    snare: [0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0],
    hat:   [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1],
    arp:   [64, 68, 71, 76, 77, 76, 71, 68, 69, 72, 76, 81, 77, 76, 71, 68],
  },
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private distortionCurve: Float32Array<ArrayBuffer> | null = null;

  private musicEnabled = true;
  private sfxEnabled = true;
  private currentHero: HeroId = 'tiger';
  private isPlayingMusic = false;
  private isDucked = false;

  private stepIndex = 0;
  private nextStepTime = 0;
  private schedulerTimer: number | null = null;
  private lastCollideSfxTime = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled ? 0.34 : 0;
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxEnabled ? 0.78 : 0;
      this.sfxGain.connect(this.masterGain);

      // Shared white noise buffer for snares, hi-hats, wind whooshes, dice impacts
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 1.2;
      const buf = this.ctx.createBuffer(1, length, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;

      // Soft guitar overdrive waveshaper curve
      const curveLen = 256;
      const curve = new Float32Array(new ArrayBuffer(curveLen * 4));
      for (let i = 0; i < curveLen; i++) {
        const x = (i * 2) / curveLen - 1;
        curve[i] = ((3 + 18) * x * 20 * (Math.PI / 180)) / (Math.PI + 18 * Math.abs(x));
      }
      this.distortionCurve = curve;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public unlockAndStartMusic(hero: HeroId): void {
    this.currentHero = hero;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.isPlayingMusic) {
      this.startSequencer();
    }
    this.updateMusicGain();
  }

  public setHeroTheme(hero: HeroId): void {
    const changed = this.currentHero !== hero;
    this.currentHero = hero;
    if (changed && this.ctx && this.isPlayingMusic) {
      // Restart phrase cleanly on bar boundary for punchy theme switch
      this.stepIndex = 0;
      this.nextStepTime = Math.max(this.nextStepTime, this.ctx.currentTime + 0.04);
    }
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    const ctx = this.ensureContext();
    if (ctx && enabled && !this.isPlayingMusic) {
      this.startSequencer();
    }
    this.updateMusicGain();
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    if (this.ctx && this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(enabled ? 0.78 : 0, this.ctx.currentTime, 0.03);
    }
  }

  public setMusicDucked(ducked: boolean): void {
    this.isDucked = ducked;
    this.updateMusicGain();
  }

  private updateMusicGain(): void {
    if (!this.ctx || !this.musicGain) return;
    const target = !this.musicEnabled ? 0 : this.isDucked ? 0.08 : 0.34;
    this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.14);
  }

  private startSequencer(): void {
    if (!this.ctx || this.isPlayingMusic) return;
    this.isPlayingMusic = true;
    this.stepIndex = 0;
    this.nextStepTime = this.ctx.currentTime + 0.06;

    const scheduleAhead = 0.14;
    const lookaheadMs = 35;

    const tick = () => {
      if (!this.ctx || !this.isPlayingMusic) return;
      if (this.ctx.state === 'running') {
        while (this.nextStepTime < this.ctx.currentTime + scheduleAhead) {
          this.scheduleStep(this.stepIndex, this.nextStepTime);
          const theme = HERO_THEMES[this.currentHero];
          const sixteenthSec = 60 / theme.bpm / 4;
          this.nextStepTime += sixteenthSec;
          this.stepIndex = (this.stepIndex + 1) % 32;
        }
      } else {
        this.nextStepTime = this.ctx.currentTime + 0.06;
      }
      this.schedulerTimer = window.setTimeout(tick, lookaheadMs);
    };

    this.schedulerTimer = window.setTimeout(tick, lookaheadMs);
  }

  private scheduleStep(step: number, time: number): void {
    if (!this.ctx || !this.musicGain || !this.musicEnabled) return;
    const theme = HERO_THEMES[this.currentHero];
    const stepDur = 60 / theme.bpm / 4;
    const step16 = step % 16;

    // 1. Driving Bass
    const bassMidi = theme.bass[step];
    if (bassMidi > 0) {
      this.playSynthNote(
        midiToFreq(bassMidi),
        time,
        stepDur * 1.4,
        theme.bassWave,
        0.22,
        620,
        this.musicGain
      );
    }

    // 2. Heroic Lead Melody
    const leadMidi = theme.lead[step];
    if (leadMidi > 0) {
      this.playLeadNote(
        midiToFreq(leadMidi),
        time,
        stepDur * 1.85,
        theme.leadWave,
        theme.leadGain,
        theme.leadFilterHz,
        !!theme.driveDistortion
      );
    }

    // 3. Power Chord / Brass Pad on quarter notes
    if (step % 4 === 0) {
      const chordIdx = Math.floor(step / 4) % theme.chords.length;
      const chord = theme.chords[chordIdx];
      chord.forEach((m) => {
        this.playSynthNote(
          midiToFreq(m),
          time,
          stepDur * 3.8,
          theme.padWave,
          0.052,
          1350,
          this.musicGain!
        );
      });
    }

    // 4. Shimmering Anime Arp
    const arpMidi = theme.arp[step16];
    if (arpMidi > 0 && step % 2 === 0) {
      this.playSynthNote(
        midiToFreq(arpMidi),
        time,
        stepDur * 1.1,
        'triangle',
        0.045,
        3200,
        this.musicGain
      );
    }

    // 5. Punchy Drums
    if (theme.kick[step16]) {
      this.playKick(time, this.currentHero === 'bear' ? 0.42 : 0.34);
    }
    if (theme.snare[step16]) {
      this.playSnare(time, this.currentHero === 'elephant' ? 0.16 : 0.22);
    }
    if (theme.hat[step16]) {
      this.playHat(time, step16 % 4 === 2 ? 0.065 : 0.04);
    }
  }

  private playLeadNote(
    freq: number,
    time: number,
    dur: number,
    wave: OscillatorType,
    volume: number,
    cutoff: number,
    drive: boolean
  ): void {
    if (!this.ctx || !this.musicGain) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = wave;
    osc2.type = wave === 'sawtooth' ? 'square' : 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.004, time); // lush anime chorus detune

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff * 1.45, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, cutoff * 0.65), time + dur);
    filter.Q.value = 2.2;

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc1.connect(filter);
    osc2.connect(filter);

    if (drive && this.distortionCurve) {
      const shaper = this.ctx.createWaveShaper();
      shaper.curve = this.distortionCurve;
      filter.connect(shaper);
      shaper.connect(gain);
    } else {
      filter.connect(gain);
    }

    gain.connect(this.musicGain);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.02);
    osc2.stop(time + dur + 0.02);
  }

  private playSynthNote(
    freq: number,
    time: number,
    dur: number,
    wave: OscillatorType,
    volume: number,
    cutoff: number,
    dest: AudioNode
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = wave;
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private playKick(time: number, volume: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.12);

    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);

    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.18);
  }

  private playSnare(time: number, volume: number): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, time);
    filter.Q.value = 0.9;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    src.start(time);
    src.stop(time + 0.15);
  }

  private playHat(time: number, volume: number): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6800, time);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    src.start(time);
    src.stop(time + 0.055);
  }

  // ==================== SOUND EFFECTS ====================

  public playHeroSelect(hero: HeroId): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const heroBaseNotes: Record<HeroId, number[]> = {
      tiger: [62, 69, 74],
      goose: [70, 74, 82],
      fox: [64, 71, 79],
      bear: [48, 55, 67],
      elephant: [64, 68, 76],
    };

    const notes = heroBaseNotes[hero];
    notes.forEach((midi, idx) => {
      this.playSynthNote(
        midiToFreq(midi),
        now + idx * 0.045,
        0.22,
        'triangle',
        0.18,
        3200,
        this.sfxGain!
      );
    });
  }

  public playUiTap(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;
    this.playSynthNote(880, now, 0.06, 'sine', 0.12, 3400, this.sfxGain);
  }

  /** Rising DBZ-style elemental power-up surge during 3D hero windup */
  public playHeroCharge(hero: HeroId): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const baseHz: Record<HeroId, number> = {
      tiger: 146,
      goose: 233,
      fox: 196,
      bear: 98,
      elephant: 164,
    };
    const startHz = baseHz[hero];

    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(startHz * 2.5, now + 0.55);
    osc2.frequency.setValueAtTime(startHz * 1.5, now);
    osc2.frequency.exponentialRampToValueAtTime(startHz * 3.75, now + 0.55);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(3400, now + 0.55);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.65);
    osc2.stop(now + 0.65);
  }

  /** Dramatic anime mid-air leap swoosh */
  public playHeroLeap(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(2600, now + 0.28);
    filter.Q.value = 2.0;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.35);
  }

  /** Dramatic DBZ-style cut transition boom + energy whoosh into 3D arena */
  public playCutImpact(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    // Deep sub-drop boom
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.34);
    g.gain.setValueAtTime(0.55, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.45);

    // Sweeping anime whoosh
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2800, now);
      filter.frequency.exponentialRampToValueAtTime(280, now + 0.35);
      filter.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.32, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      src.connect(filter);
      filter.connect(ng);
      ng.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.38);
    }
  }

  /** Velocity-scaled realistic 3D dice clack (bone/resin die on carved stone or die-on-die) */
  public playDiceImpact(impactSpeed: number, isDieToDie: boolean): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    // Slight throttle so rapid micro-bounces don't distort
    if (now - this.lastCollideSfxTime < 0.022) return;
    this.lastCollideSfxTime = now;

    const intensity = Math.min(1, Math.max(0.08, impactSpeed / 13));
    const jitter = 0.86 + Math.random() * 0.28;

    // Crisp resin/ivory transient click
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = isDieToDie ? 1480 * jitter : 640 * jitter;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.36, now + 0.045);

    gain.gain.setValueAtTime(0.34 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.065);

    // Secondary high harmonic woody/stone knock
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime((isDieToDie ? 3400 : 1850) * jitter, now);
      filter.Q.value = 3.2;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.28 * intensity, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);

      src.connect(filter);
      filter.connect(ng);
      ng.connect(this.sfxGain);
      src.start(now);
      src.stop(now + 0.045);
    }
  }

  /** Triumphant result reveal fanfare */
  public playResultFanfare(outcome: 'crit' | 'fumble' | 'normal'): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    if (outcome === 'crit') {
      // Heroic blazing chord + sparkling arpeggio
      const notes = [62, 66, 69, 74, 78, 86];
      notes.forEach((m, i) => {
        this.playSynthNote(
          midiToFreq(m),
          now + i * 0.045,
          0.55,
          'sawtooth',
          0.14,
          3600,
          this.sfxGain!
        );
      });
    } else if (outcome === 'fumble') {
      // Dramatic low anime tension hit
      this.playSynthNote(midiToFreq(46), now, 0.45, 'sawtooth', 0.22, 650, this.sfxGain);
      this.playSynthNote(midiToFreq(43), now + 0.14, 0.55, 'sawtooth', 0.24, 520, this.sfxGain);
    } else {
      // Crisp heroic resolve fifth
      this.playSynthNote(midiToFreq(67), now, 0.24, 'triangle', 0.16, 2600, this.sfxGain);
      this.playSynthNote(midiToFreq(74), now + 0.06, 0.34, 'triangle', 0.18, 3000, this.sfxGain);
    }
  }

  public dispose(): void {
    if (this.schedulerTimer !== null) {
      window.clearTimeout(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.isPlayingMusic = false;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export const soundEngine = new SoundEngine();
