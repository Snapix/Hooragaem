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
}
