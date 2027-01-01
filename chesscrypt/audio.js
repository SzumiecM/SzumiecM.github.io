/**
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Chesscrypt — Procedural Web Audio Synthesizer
 * Zero external audio assets. Synthesizes wooden move thuds, captures,
 * check rings, a dark-fantasy "YOU FELL" low brass/bell drone,
 * and the resonant "TRIUMPH" chord.
 */

const RESUME_MAX_WAIT_MS = 350;
const DEFAULT_IDLE_TAIL_PAD_MS = 2000;
const SILENT_UNLOCK_SUSPEND_MS = 500;

export class SoulsAudio {
  constructor({
    idleSuspendMs = null,
    idleTailPadMs = null,
    silentUnlockSuspendMs = SILENT_UNLOCK_SUSPEND_MS
  } = {}) {
    this.ctx = null;
    this.muted = false;
    this._noiseBuffer = null;
    this._idleTimer = null;
    this._suspendDeadline = 0;
    this._suspendRequested = false;
    this._hasUnlocked = false;
    this._idleTailPadMs = Number.isFinite(idleTailPadMs) && idleTailPadMs >= 0
      ? idleTailPadMs
      : (Number.isFinite(idleSuspendMs) && idleSuspendMs > 0 ? idleSuspendMs : DEFAULT_IDLE_TAIL_PAD_MS);
    this._silentUnlockMs = Number.isFinite(silentUnlockSuspendMs) && silentUnlockSuspendMs >= 0
      ? silentUnlockSuspendMs
      : SILENT_UNLOCK_SUSPEND_MS;
  }

  _clearIdleTimer() {
    if (this._idleTimer !== null) {
      clearTimeout(this._idleTimer);
      this._idleTimer = null;
    }
    this._suspendDeadline = 0;
  }

  _isHidden() {
    return typeof document !== 'undefined' && Boolean(document.hidden);
  }

  _suspendContextQuietly(ctx) {
    try {
      if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
        const res = ctx.suspend();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
    } catch {
      // Ignore suspend errors
    }
  }

  _scheduleIdleSuspend(delayMs = this._idleTailPadMs) {
    if (this.muted || this._suspendRequested || this._isHidden() || !this.ctx || this.ctx.state === 'closed') return;
    const ms = Math.max(0, Number.isFinite(delayMs) ? delayMs : this._idleTailPadMs);
    const targetDeadline = Date.now() + ms;
    // Never shorten a pending timer covering a longer active cue (e.g. Defeat/Triumph tail)
    if (this._idleTimer !== null && targetDeadline <= this._suspendDeadline) return;
    this._clearIdleTimer();
    this._suspendDeadline = targetDeadline;
    this._idleTimer = setTimeout(() => {
      this._idleTimer = null;
      this._suspendDeadline = 0;
      this.suspend();
    }, ms);
    if (typeof this._idleTimer?.unref === 'function') {
      this._idleTimer.unref();
    }
  }

  /**
   * Release the audio hardware/DSP immediately (on mute, tab background, or
   * extended idle thinking) so mobile devices do not stream silent 48kHz buffers.
   */
  suspend() {
    this._suspendRequested = true;
    this._clearIdleTimer();
    this._suspendContextQuietly(this.ctx);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted) {
      this.suspend();
    }
  }

  /**
   * Returns true ONLY when a global user gesture should wake/create the AudioContext:
   * before initial unlock, if closed after hot-swap, or recovering from iOS Safari
   * 'interrupted' state. Returns false when merely idle-suspended so silent scrolling
   * or reading taps do not spin up the audio hardware.
   */
  needsGestureUnlock() {
    if (this.muted || this._isHidden()) return false;
    if (!this.ctx || this.ctx.state === 'closed' || this.ctx.state === 'interrupted') {
      return true;
    }
    return !this._hasUnlocked && this.ctx.state === 'suspended';
  }

  _createContext() {
    const AudioCtx =
      (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) ||
      globalThis.AudioContext ||
      globalThis.webkitAudioContext;
    if (!AudioCtx) return null;
    this.ctx = new AudioCtx();
    this._noiseBuffer = null;
    this._hasUnlocked = this.ctx.state === 'running';
    return this.ctx;
  }

  _ensureContext() {
    if (this.muted) return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      this._createContext();
    }
    return this.ctx;
  }

  /**
   * Eager user-gesture wake helper: creates the AudioContext on the first
   * pointerdown/keydown (or recreates if closed after a device hot-swap) and
   * calls resume() so the audio sink is ready before Boss Move 1 and recovers
   * from iOS Safari 'interrupted' state on foreground return.
   */
  unlock() {
    if (this.muted || this._isHidden()) return;
    try {
      this._suspendRequested = false;
      const ctx = this._ensureContext();
      if (!ctx) return;
      if (ctx.state === 'running') {
        this._hasUnlocked = true;
        this._scheduleIdleSuspend(this._silentUnlockMs);
        return;
      }
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        const res = ctx.resume?.();
        if (res && typeof res.then === 'function') {
          res.then(() => {
            if (this._suspendRequested || this.muted || this._isHidden()) {
              if (this.ctx === ctx) {
                this._suspendContextQuietly(ctx);
              }
              return;
            }
            if (this.ctx === ctx && ctx.state === 'running') {
              this._hasUnlocked = true;
              this._scheduleIdleSuspend(this._silentUnlockMs);
            }
          }).catch(() => {});
        } else {
          this._scheduleIdleSuspend(this._silentUnlockMs);
        }
      }
    } catch {
      // Ignore gesture/audio errors
    }
  }

  _withContext(fn, tailMs = 250) {
    try {
      if (this.muted || this._isHidden()) return;
      this._suspendRequested = false;
      const ctx = this._ensureContext();
      // Never schedule oscillators while iOS Safari holds the context 'interrupted'
      // (avoids queued bursts on frozen currentTime when the user next taps)
      if (!ctx || ctx.state === 'interrupted' || ctx.state === 'closed') return;
      const suspendAfterMs = Math.max(0, Number(tailMs) || 0) + this._idleTailPadMs;
      if (ctx.state === 'running') {
        this._hasUnlocked = true;
        this._scheduleIdleSuspend(suspendAfterMs);
        fn(ctx, ctx.currentTime);
        return;
      }
      if (ctx.state === 'suspended') {
        const startedAt = Date.now();
        const res = ctx.resume?.();
        if (res && typeof res.then === 'function') {
          res.then(() => {
            if (this._suspendRequested || this.muted || this._isHidden()) {
              if (this.ctx === ctx) {
                this._suspendContextQuietly(ctx);
              }
              return;
            }
            if (
              this.ctx === ctx &&
              ctx.state === 'running' &&
              Date.now() - startedAt < RESUME_MAX_WAIT_MS
            ) {
              try {
                this._hasUnlocked = true;
                this._scheduleIdleSuspend(suspendAfterMs);
                fn(ctx, ctx.currentTime);
              } catch {
                // Never let Web Audio errors stall gameplay or UI flows
              }
            }
          }).catch(() => {});
        }
      }
    } catch {
      // Never let Web Audio errors stall gameplay or UI flows
    }
  }

  _getNoiseBuffer(ctx) {
    if (this._noiseBuffer && this._noiseBuffer.sampleRate === ctx.sampleRate) {
      return this._noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this._noiseBuffer = buf;
    return buf;
  }

  playMove() {
    this._withContext((ctx, t) => {
      // Warm wooden piece thud
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(165, t);
      osc.frequency.exponentialRampToValueAtTime(58, t + 0.065);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.08);

      // Subtle board tap transient
      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(950, t);
      filter.Q.setValueAtTime(1.8, t);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.08, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.028);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(t);
      noise.stop(t + 0.03);
    }, 80);
  }

  playCapture() {
    this._withContext((ctx, t) => {
      // Heavier stone/wood clack
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.095);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(750, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.28, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.12);

      // Crisp slap transient
      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1550, t);
      bp.Q.setValueAtTime(1.2, t);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.18, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(t);
      noise.stop(t + 0.05);
    }, 120);
  }

  playCheck() {
    this._withContext((ctx, t) => {
      // Sharp steel ring
      const freqs = [587.33, 880, 1318.5];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(f, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.11 / (idx + 1), t + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    }, 360);
  }

  /**
   * Dark-fantasy "YOU FELL" Drone:
   * 1) Deep sub-bass impact drop (92Hz -> 41Hz)
   * 2) Detuned dark brass / iron bell minor-second + fifth dissonance
   * 3) Filtered dark air-swell tail (~2.8s)
   */
  playDefeat() {
    this._withContext((ctx, t) => {
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.001, t);
      master.gain.linearRampToValueAtTime(0.42, t + 0.045);
      master.gain.linearRampToValueAtTime(0.38, t + 0.35);
      master.gain.exponentialRampToValueAtTime(0.0008, t + 3.0);
      master.connect(ctx.destination);

      // 1. Sub-bass chest thump
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(98, t);
      sub.frequency.exponentialRampToValueAtTime(38.89, t + 0.55); // Eb1
      subGain.gain.setValueAtTime(0.75, t);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 2.4);
      sub.connect(subGain);
      subGain.connect(master);
      sub.start(t);
      sub.stop(t + 2.5);

      // 2. Ominous low brass / funeral bell cluster (D2, A2, Eb3 detuned)
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, t);
      lp.frequency.exponentialRampToValueAtTime(260, t + 2.6);
      lp.Q.setValueAtTime(1.5, t);
      lp.connect(master);

      const voices = [
        { freq: 73.42, type: 'sawtooth', vol: 0.24, detune: -6 },  // D2
        { freq: 73.42, type: 'sawtooth', vol: 0.24, detune: 7 },   // D2 detuned
        { freq: 110.0, type: 'triangle', vol: 0.18, detune: -4 },  // A2
        { freq: 155.56, type: 'sawtooth', vol: 0.11, detune: 5 },  // Eb3 (tritone/phrygian dread)
        { freq: 293.66, type: 'sine', vol: 0.08, detune: 12 }      // Bell overtone
      ];

      for (const v of voices) {
        const osc = ctx.createOscillator();
        const vGain = ctx.createGain();
        osc.type = v.type;
        osc.frequency.setValueAtTime(v.freq, t);
        osc.detune.setValueAtTime(v.detune, t);
        osc.frequency.exponentialRampToValueAtTime(v.freq * 0.985, t + 2.7);

        vGain.gain.setValueAtTime(0.001, t);
        vGain.gain.linearRampToValueAtTime(v.vol, t + 0.08);
        vGain.gain.exponentialRampToValueAtTime(0.0008, t + 2.85);

        osc.connect(vGain);
        vGain.connect(lp);
        osc.start(t);
        osc.stop(t + 2.95);
      }

      // 3. Dark wind / metallic impact wash
      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      noise.loop = true;
      const nFilter = ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.setValueAtTime(420, t);
      nFilter.frequency.exponentialRampToValueAtTime(130, t + 1.8);
      nFilter.Q.setValueAtTime(2.0, t);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, t);
      nGain.gain.linearRampToValueAtTime(0.22, t + 0.04);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 1.9);

      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(master);
      noise.start(t);
      noise.stop(t + 2.0);
    }, 3000);
  }

  /**
   * "TRIUMPH" Victory Resonance:
   * Golden swelling cathedral fifth/major chord (D2 - A2 - D3 - F#3 - A3)
   */
  playTriumph() {
    this._withContext((ctx, t) => {
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.001, t);
      master.gain.linearRampToValueAtTime(0.32, t + 0.18);
      master.gain.linearRampToValueAtTime(0.28, t + 0.9);
      master.gain.exponentialRampToValueAtTime(0.0008, t + 3.4);
      master.connect(ctx.destination);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(600, t);
      lp.frequency.exponentialRampToValueAtTime(2400, t + 0.7);
      lp.frequency.exponentialRampToValueAtTime(700, t + 3.2);
      lp.connect(master);

      const notes = [
        { freq: 73.42, vol: 0.28, type: 'triangle', delay: 0 },
        { freq: 146.83, vol: 0.22, type: 'sawtooth', delay: 0.04 },
        { freq: 220.0, vol: 0.18, type: 'triangle', delay: 0.1 },
        { freq: 293.66, vol: 0.16, type: 'sine', delay: 0.16 },
        { freq: 369.99, vol: 0.14, type: 'triangle', delay: 0.24 }, // F#4 golden lift
        { freq: 440.0, vol: 0.10, type: 'sine', delay: 0.30 }
      ];

      for (const n of notes) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = n.type;
        osc.frequency.setValueAtTime(n.freq, t + n.delay);
        g.gain.setValueAtTime(0.001, t + n.delay);
        g.gain.linearRampToValueAtTime(n.vol, t + n.delay + 0.22);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 3.3);
        osc.connect(g);
        g.connect(lp);
        osc.start(t + n.delay);
        osc.stop(t + 3.35);
      }
    }, 3400);
  }

  playRestart() {
    this._withContext((ctx, t) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(293.66, t);
      osc.frequency.exponentialRampToValueAtTime(440, t + 0.16);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    }, 380);
  }

  /**
   * Soft rewind whoosh + reverse wood click when rolling back a blunder.
   */
  playRollback() {
    this._withContext((ctx, t) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(290, t + 0.14);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.18);

      // Light wooden settle click at the end of the slide
      const click = ctx.createOscillator();
      const cg = ctx.createGain();
      click.type = 'sine';
      click.frequency.setValueAtTime(220, t + 0.13);
      click.frequency.exponentialRampToValueAtTime(95, t + 0.18);
      cg.gain.setValueAtTime(0.001, t + 0.13);
      cg.gain.linearRampToValueAtTime(0.12, t + 0.136);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      click.connect(cg);
      cg.connect(ctx.destination);
      click.start(t + 0.13);
      click.stop(t + 0.2);
    }, 200);
  }

  /**
   * Crisp metallic posture-break chime when the boss blunders into a stagger state.
   */
  playBossStagger() {
    this._withContext((ctx, t) => {
      // Short iron posture-break transient
      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1900, t);
      bp.Q.setValueAtTime(2.6, t);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, t);
      nGain.gain.linearRampToValueAtTime(0.11, t + 0.006);
      nGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.075);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(t);
      noise.stop(t + 0.085);

      // Tarnished-gold metallic bell dyad (D4 + A4 + shimmer overtone)
      const tones = [
        { freq: 293.66, type: 'triangle', vol: 0.11, dur: 0.44, delay: 0 },
        { freq: 440.0,  type: 'sine',     vol: 0.09, dur: 0.46, delay: 0.025 },
        { freq: 880.0,  type: 'sine',     vol: 0.05, dur: 0.34, delay: 0.045 }
      ];
      for (const n of tones) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = n.type;
        osc.frequency.setValueAtTime(n.freq, t + n.delay);
        g.gain.setValueAtTime(0.001, t + n.delay);
        g.gain.linearRampToValueAtTime(n.vol, t + n.delay + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0008, t + n.delay + n.dur);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t + n.delay);
        osc.stop(t + n.delay + n.dur + 0.02);
      }
    }, 505);
  }

  /**
   * Sharp critical-hit steel ring when the player lands a Riposte punish.
   */
  playRiposte() {
    this._withContext((ctx, t) => {
      // Crisp steel parry impact
      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2400, t);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, t);
      nGain.gain.linearRampToValueAtTime(0.12, t + 0.004);
      nGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.06);
      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(t);
      noise.stop(t + 0.07);

      // Ascending golden critical chime (A4 -> E5 -> A5)
      const notes = [
        { freq: 440.0,  type: 'triangle', vol: 0.12, dur: 0.34, delay: 0 },
        { freq: 659.25, type: 'sine',     vol: 0.10, dur: 0.36, delay: 0.045 },
        { freq: 880.0,  type: 'sine',     vol: 0.08, dur: 0.40, delay: 0.09 }
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = n.type;
        osc.frequency.setValueAtTime(n.freq, t + n.delay);
        g.gain.setValueAtTime(0.001, t + n.delay);
        g.gain.linearRampToValueAtTime(n.vol, t + n.delay + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, t + n.delay + n.dur);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t + n.delay);
        osc.stop(t + n.delay + n.dur + 0.02);
      }
    }, 510);
  }

  /**
   * Subtle reflective chime when revealing a Foresight strategic principle.
   */
  playForesight() {
    this._withContext((ctx, t) => {
      const notes = [
        { freq: 587.33, vol: 0.065, delay: 0 },
        { freq: 739.99, vol: 0.05,  delay: 0.055 }
      ];
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, t + n.delay);
        g.gain.setValueAtTime(0.001, t + n.delay);
        g.gain.linearRampToValueAtTime(n.vol, t + n.delay + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0008, t + n.delay + 0.30);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t + n.delay);
        osc.stop(t + n.delay + 0.32);
      }
    }, 375);
  }
}
