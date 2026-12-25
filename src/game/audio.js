// Procedural Web Audio API sound effects (zero external audio files).

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _tone({ freq = 440, endFreq = null, dur = 0.14, type = 'triangle', gain = 0.08, delay = 0 }) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
    }
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(gain, t + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp);
    amp.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  playStep(indoor = false) {
    const pitchJitter = 0.92 + Math.random() * 0.16;
    this._tone({
      freq: (indoor ? 165 : 120) * pitchJitter,
      endFreq: (indoor ? 95 : 70) * pitchJitter,
      dur: 0.065,
      type: 'sine',
      gain: 0.032,
    });
  }

  playDoor(opening = true) {
    this._tone({
      freq: opening ? 190 : 240,
      endFreq: opening ? 290 : 140,
      dur: 0.16,
      type: 'triangle',
      gain: 0.06,
    });
    this._tone({
      freq: opening ? 420 : 300,
      dur: 0.06,
      type: 'sine',
      gain: 0.035,
      delay: 0.08,
    });
  }

  playFlashlight(on) {
    this._tone({
      freq: on ? 680 : 480,
      endFreq: on ? 920 : 310,
      dur: 0.055,
      type: 'square',
      gain: 0.028,
    });
  }

  playMicrowaveStart() {
    this._tone({ freq: 520, dur: 0.06, type: 'sine', gain: 0.05 });
    this._tone({ freq: 120, dur: 0.55, type: 'sawtooth', gain: 0.015, delay: 0.08 });
  }

  playDing() {
    this._tone({ freq: 1175, dur: 0.42, type: 'sine', gain: 0.07 });
    this._tone({ freq: 2350, dur: 0.25, type: 'triangle', gain: 0.022 });
  }

  playAc(on) {
    this._tone({
      freq: on ? 420 : 360,
      endFreq: on ? 640 : 210,
      dur: 0.14,
      type: 'sine',
      gain: 0.045,
    });
  }

  playTaskDone() {
    this._tone({ freq: 523.25, dur: 0.12, type: 'triangle', gain: 0.055 });
    this._tone({ freq: 659.25, dur: 0.18, type: 'triangle', gain: 0.055, delay: 0.09 });
  }

  playGlitchHit() {
    this._tone({ freq: 92, endFreq: 42, dur: 1.15, type: 'sawtooth', gain: 0.065 });
    this._tone({ freq: 138.59, endFreq: 61.74, dur: 0.95, type: 'triangle', gain: 0.055, delay: 0.03 });
    this._tone({ freq: 311, endFreq: 185, dur: 0.42, type: 'square', gain: 0.022, delay: 0.06 });
  }

  playGlitchTick(stepIdx = 0) {
    const base = 110 + ((stepIdx * 37) % 130);
    this._tone({ freq: base, endFreq: base * 0.58, dur: 0.14, type: 'sawtooth', gain: 0.032 });
    this._tone({ freq: base * 2.1, endFreq: base * 1.4, dur: 0.07, type: 'square', gain: 0.015, delay: 0.04 });
  }

  playDoorKnock() {
    // Heavy double knock on the wooden front door
    for (const d of [0, 0.24]) {
      this._tone({ freq: 118, endFreq: 56, dur: 0.11, type: 'triangle', gain: 0.22, delay: d });
      this._tone({ freq: 245, endFreq: 95, dur: 0.055, type: 'square', gain: 0.07, delay: d });
    }
  }

  playPickup() {
    this._tone({ freq: 440, endFreq: 660, dur: 0.1, type: 'sine', gain: 0.06 });
    this._tone({ freq: 660, endFreq: 880, dur: 0.12, type: 'triangle', gain: 0.045, delay: 0.06 });
  }

  playTvToggle(on) {
    this._tone({ freq: on ? 320 : 260, endFreq: on ? 540 : 120, dur: 0.1, type: 'triangle', gain: 0.055 });
  }

  playLightSwitch(on = true) {
    this._tone({
      freq: on ? 540 : 390,
      endFreq: on ? 720 : 240,
      dur: 0.045,
      type: 'square',
      gain: 0.03,
    });
  }

  playHeavyBasementKnock() {
    // Two deep hollow sub-bass thuds coming from inside the house (distinct from front door knocks)
    for (const d of [0, 0.36]) {
      this._tone({ freq: 72, endFreq: 34, dur: 0.24, type: 'triangle', gain: 0.28, delay: d });
      this._tone({ freq: 112, endFreq: 48, dur: 0.14, type: 'sine', gain: 0.16, delay: d });
    }
  }

  playBlackoutSting() {
    this._tone({ freq: 96, endFreq: 36, dur: 0.72, type: 'sawtooth', gain: 0.075 });
    this._tone({ freq: 64, endFreq: 30, dur: 0.85, type: 'triangle', gain: 0.14 });
  }
}
