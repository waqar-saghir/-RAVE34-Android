import { CarSpec } from '../data/cars';
import { AudioSettings } from '../data/storage';
import { PhysicsState } from '../sim/physics';

export interface RadioTrack {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  bpm: number;
  rootMidi: number;
  isFile?: boolean;
  fileUrl?: string;
}

export const BUILTIN_TRACKS: RadioTrack[] = [
  { id: 't1', title: 'Midnight E34', artist: 'RAVE34 FM', durationSec: 214, bpm: 96, rootMidi: 38 },
  { id: 't2', title: 'Packed Ruts', artist: 'North Tape', durationSec: 188, bpm: 108, rootMidi: 41 },
  { id: 't3', title: '-34°C Static', artist: 'Cold Idle', durationSec: 242, bpm: 84, rootMidi: 36 },
];

function midiHz(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

/**
 * 100% procedural Web Audio synthesizer for BMW engines (I4/I6/V8),
 * cold-start cranking, snow/tire drift crunch, wind, wipers, chimes,
 * crash thuds, and Pioneer MVH-150UB stereo playback (built-in + local files).
 */
export class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private exhaustGain: GainNode | null = null;
  private tyreGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private radioGain: GainNode | null = null;
  private radioFilter: BiquadFilterNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;

  // Engine oscillators
  private oscPrimary: OscillatorNode | null = null;
  private oscHarmonic: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private exhaustFilter: BiquadFilterNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  // Noise sources
  private tyreFilter: BiquadFilterNode | null = null;
  private windFilter: BiquadFilterNode | null = null;

  // Radio state
  tracks: RadioTrack[] = [...BUILTIN_TRACKS];
  currentTrackIndex = 0;
  radioPlaying = true;
  radioElapsed = 0;
  private lastBeatStep = -1;
  private fileAudioEl: HTMLAudioElement | null = null;
  private fileMediaNode: MediaElementAudioSourceNode | null = null;
  private lastWiperHalf = -1;
  private lastCrankState = 'off';
  private initialized = false;
  private settings: AudioSettings = { master: 0.8, tyres: 1, engine: 1, exhaust: 1, radio: 0.35, muted: false };

  unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.initialized = true;
    } catch {
      return;
    }
    const ctx = this.ctx!;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.settings.muted ? 0 : this.settings.master;
    this.masterGain.connect(ctx.destination);

    try {
      this.mediaDest = ctx.createMediaStreamDestination();
      this.masterGain.connect(this.mediaDest);
    } catch {
      this.mediaDest = null;
    }

    // Engine intake + exhaust synth
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.exhaustGain = ctx.createGain();
    this.exhaustGain.gain.value = 0;

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineFilter.Q.value = 2.1;

    this.exhaustFilter = ctx.createBiquadFilter();
    this.exhaustFilter.type = 'bandpass';
    this.exhaustFilter.frequency.value = 240;
    this.exhaustFilter.Q.value = 1.4;

    // Gentle waveshaper for metallic rasp
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 127.5) - 1;
      curve[i] = Math.tanh(x * 2.4);
    }
    shaper.curve = curve;

    this.oscPrimary = ctx.createOscillator();
    this.oscPrimary.type = 'sawtooth';
    this.oscHarmonic = ctx.createOscillator();
    this.oscHarmonic.type = 'triangle';
    this.oscSub = ctx.createOscillator();
    this.oscSub.type = 'sawtooth';

    this.oscPrimary.connect(this.engineFilter);
    this.oscHarmonic.connect(this.engineFilter);
    this.oscSub.connect(shaper);
    shaper.connect(this.exhaustFilter);

    this.engineFilter.connect(this.engineGain);
    this.exhaustFilter.connect(this.exhaustGain);
    this.engineGain.connect(this.masterGain);
    this.exhaustGain.connect(this.masterGain);

    this.oscPrimary.start();
    this.oscHarmonic.start();
    this.oscSub.start();

    // Shared looping pink/white noise buffer for tires & wind
    const bufLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.992 * b0 + white * 0.08;
      b1 = 0.96 * b1 + white * 0.14;
      data[i] = (b0 + b1 + white * 0.25) * 0.65;
    }

    const tyreSrc = ctx.createBufferSource();
    tyreSrc.buffer = noiseBuf;
    tyreSrc.loop = true;
    this.tyreFilter = ctx.createBiquadFilter();
    this.tyreFilter.type = 'bandpass';
    this.tyreFilter.frequency.value = 600;
    this.tyreFilter.Q.value = 0.7;
    this.tyreGain = ctx.createGain();
    this.tyreGain.gain.value = 0;
    tyreSrc.connect(this.tyreFilter);
    this.tyreFilter.connect(this.tyreGain);
    this.tyreGain.connect(this.masterGain);
    tyreSrc.start();

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 280;
    this.windFilter.Q.value = 1.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    windSrc.start();

    // Radio bus
    this.radioFilter = ctx.createBiquadFilter();
    this.radioFilter.type = 'lowpass';
    this.radioFilter.frequency.value = 4200;
    this.radioGain = ctx.createGain();
    this.radioGain.gain.value = this.settings.radio * 0.45;
    this.radioFilter.connect(this.radioGain);
    this.radioGain.connect(this.masterGain);

    // Optional file audio element
    this.fileAudioEl = new Audio();
    this.fileAudioEl.crossOrigin = 'anonymous';
    this.fileAudioEl.addEventListener('ended', () => this.nextTrack());
    this.fileMediaNode = ctx.createMediaElementSource(this.fileAudioEl);
    this.fileMediaNode.connect(this.radioFilter);
  }

  getAudioStream(): MediaStream | null {
    return this.mediaDest?.stream ?? null;
  }

  applySettings(s: AudioSettings): void {
    this.settings = { ...s };
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(s.muted ? 0 : s.master, now, 0.04);
    this.radioGain?.gain.setTargetAtTime(s.radio * 0.45, now, 0.05);
  }

  getCurrentTrack(): RadioTrack {
    return this.tracks[this.currentTrackIndex % this.tracks.length];
  }

  toggleRadioPlay(): void {
    this.radioPlaying = !this.radioPlaying;
    const track = this.getCurrentTrack();
    if (track.isFile && this.fileAudioEl) {
      if (this.radioPlaying) this.fileAudioEl.play().catch(() => {});
      else this.fileAudioEl.pause();
    }
  }

  nextTrack(): void {
    this.selectTrack((this.currentTrackIndex + 1) % this.tracks.length);
  }

  prevTrack(): void {
    this.selectTrack((this.currentTrackIndex - 1 + this.tracks.length) % this.tracks.length);
  }

  selectTrack(index: number): void {
    this.currentTrackIndex = ((index % this.tracks.length) + this.tracks.length) % this.tracks.length;
    this.radioElapsed = 0;
    this.lastBeatStep = -1;
    const track = this.getCurrentTrack();
    if (this.fileAudioEl) {
      if (track.isFile && track.fileUrl) {
        this.fileAudioEl.src = track.fileUrl;
        if (this.radioPlaying) this.fileAudioEl.play().catch(() => {});
      } else {
        this.fileAudioEl.pause();
        this.fileAudioEl.removeAttribute('src');
      }
    }
  }

  addLocalFiles(files: FileList): void {
    for (const f of Array.from(files)) {
      if (!f.type.startsWith('audio/')) continue;
      const url = URL.createObjectURL(f);
      const cleanName = f.name.replace(/\.[^.]+$/, '');
      this.tracks.push({
        id: `local-${Date.now()}-${Math.random()}`,
        title: cleanName,
        artist: 'Local file',
        durationSec: 180,
        bpm: 100,
        rootMidi: 38,
        isFile: true,
        fileUrl: url,
      });
    }
    if (this.tracks.length > BUILTIN_TRACKS.length) {
      this.selectTrack(this.tracks.length - 1);
      this.radioPlaying = true;
    }
  }

  playChime(freq = 740, dur = 0.22): void {
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playCrash(severity = 1): void {
    if (!this.ctx || !this.masterGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.35);
    g.gain.setValueAtTime(0.45 * severity, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.44);
  }

  private triggerRadioStep(track: RadioTrack, step: number): void {
    if (!this.ctx || !this.radioFilter || !this.radioPlaying || track.isFile) return;
    const now = this.ctx.currentTime;
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;

    // Kick on 0, 6, 10 or four-on-floor depending on track
    const kickHits = track.bpm > 100 ? s === 0 || s === 4 || s === 8 || s === 12 : s === 0 || s === 6 || s === 10;
    if (kickHits) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.frequency.setValueAtTime(125, now);
      o.frequency.exponentialRampToValueAtTime(42, now + 0.16);
      g.gain.setValueAtTime(0.26, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      o.connect(g);
      g.connect(this.radioFilter);
      o.start(now);
      o.stop(now + 0.24);
    }

    // Sub bassline progression
    const rootShifts = [0, -2, -4, -5];
    const bassMidi = track.rootMidi + rootShifts[bar];
    if (s === 0 || s === 3 || s === 8 || s === 11) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(midiHz(bassMidi), now);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      o.connect(g);
      g.connect(this.radioFilter);
      o.start(now);
      o.stop(now + 0.36);
    }

    // Atmospheric minor chord pad on beat 0 of every bar
    if (s === 0) {
      for (const semi of [12, 15, 19]) {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(midiHz(bassMidi + semi), now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.04, now + 0.18);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 1.9);
        o.connect(g);
        g.connect(this.radioFilter);
        o.start(now);
        o.stop(now + 1.95);
      }
    }

    // Soft hi-hat tick
    if (s % 2 === 1) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(3400 + (s % 4) * 300, now);
      g.gain.setValueAtTime(0.015, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.03);
      o.connect(g);
      g.connect(this.radioFilter);
      o.start(now);
      o.stop(now + 0.035);
    }
  }

  update(
    st: PhysicsState,
    car: CarSpec,
    throttle: number,
    inMenu: boolean,
    radioModalOpen: boolean,
    dt: number,
  ): void {
    // Advance Pioneer track clock regardless of Web Audio availability so LCD scrolls smoothly
    const track = this.getCurrentTrack();
    if (this.radioPlaying) {
      if (track.isFile && this.fileAudioEl) {
        this.radioElapsed = this.fileAudioEl.currentTime || 0;
        if (this.fileAudioEl.duration) track.durationSec = this.fileAudioEl.duration;
      } else {
        this.radioElapsed += dt;
        if (this.radioElapsed >= track.durationSec) {
          this.nextTrack();
        }
      }
    }

    if (!this.ctx || !this.engineGain || !this.exhaustGain || !this.tyreGain || !this.windGain) return;
    const now = this.ctx.currentTime;

    // Radio step sequencer
    if (!track.isFile && this.radioPlaying && !this.settings.muted) {
      const stepsPerSec = (track.bpm / 60) * 4;
      const step = Math.floor(this.radioElapsed * stepsPerSec);
      if (step !== this.lastBeatStep) {
        this.lastBeatStep = step;
        this.triggerRadioStep(track, step);
      }
    }
    this.radioFilter?.frequency.setTargetAtTime(radioModalOpen ? 9000 : inMenu ? 1400 : 3200, now, 0.12);

    // Chime on key-on transition
    if (st.ignitionState !== this.lastCrankState) {
      if (st.ignitionState === 'cranking') {
        this.playChime(660, 0.16);
      }
      if (st.ignitionState === 'running' && this.lastCrankState === 'cranking') {
        this.playChime(880, 0.18);
      }
      this.lastCrankState = st.ignitionState;
    }

    // Engine frequency based on real cylinder firing order!
    const cylFactor = car.cylinders === 8 ? 4 : car.cylinders === 6 ? 3 : 2;
    const baseHz = Math.max(24, (st.rpm / 60) * cylFactor * 0.5);
    const activeFactor = inMenu ? 0.18 : 1.0;

    if (st.ignitionState === 'off') {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.exhaustGain.gain.setTargetAtTime(0, now, 0.08);
    } else if (st.ignitionState === 'cranking') {
      this.oscPrimary?.frequency.setTargetAtTime(34 + Math.sin(now * 26) * 8, now, 0.02);
      this.oscHarmonic?.frequency.setTargetAtTime(68, now, 0.02);
      this.oscSub?.frequency.setTargetAtTime(17, now, 0.02);
      this.engineGain.gain.setTargetAtTime(0.08 * this.settings.engine, now, 0.03);
      this.exhaustGain.gain.setTargetAtTime(0.04 * this.settings.exhaust, now, 0.03);
    } else {
      const rpmNorm = Math.min(1, st.rpm / car.redline);
      this.oscPrimary?.frequency.setTargetAtTime(baseHz, now, 0.02);
      this.oscHarmonic?.frequency.setTargetAtTime(baseHz * (car.cylinders === 4 ? 1.5 : 2.0), now, 0.02);
      this.oscSub?.frequency.setTargetAtTime(baseHz * 0.5, now, 0.02);

      this.engineFilter?.frequency.setTargetAtTime(240 + rpmNorm * 1450 + throttle * 450, now, 0.04);
      this.exhaustFilter?.frequency.setTargetAtTime(160 + rpmNorm * 720, now, 0.04);

      const loadVol = 0.045 + rpmNorm * 0.085 + throttle * 0.065;
      const winBoost = 1.0 + st.windowOpen * 0.45;
      this.engineGain.gain.setTargetAtTime(loadVol * this.settings.engine * activeFactor, now, 0.04);
      this.exhaustGain.gain.setTargetAtTime(loadVol * 0.72 * this.settings.exhaust * winBoost * activeFactor, now, 0.04);
    }

    // Tire & snow crunch/drift roar
    const speedFrac = Math.min(1, st.speedKmh / 140);
    const slipFrac = Math.min(1, Math.abs(st.slipAngleDeg) / 38);
    const snowBoost = st.onSnowbank ? 0.55 : 0;
    const tVol = st.airborne ? 0 : (speedFrac * 0.14 + slipFrac * 0.24 + snowBoost * speedFrac * 0.28) * this.settings.tyres * activeFactor;
    this.tyreGain.gain.setTargetAtTime(tVol, now, 0.05);
    this.tyreFilter?.frequency.setTargetAtTime(st.onSnowbank ? 340 : 480 + slipFrac * 780 + speedFrac * 240, now, 0.05);

    // Night wind (intensifies when side window rolls down!)
    const wVol = (0.015 + speedFrac * (0.07 + st.windowOpen * 0.18)) * activeFactor;
    this.windGain.gain.setTargetAtTime(wVol, now, 0.08);
    this.windFilter?.frequency.setTargetAtTime(220 + speedFrac * 420 + st.windowOpen * 260, now, 0.08);

    // Soft wiper tick
    const wHalf = st.wiperPhase > 0.05 && st.wiperPhase < 0.95 ? Math.floor(st.wiperPhase * 2) : -1;
    if (wHalf !== this.lastWiperHalf && wHalf >= 0 && !inMenu) {
      this.playChime(140, 0.06);
    }
    this.lastWiperHalf = wHalf;

    // Landing thud
    if (st.lastJumpLanded) {
      this.playCrash(Math.min(0.65, 0.25 + st.landingImpact * 0.45));
    }
  }
}
