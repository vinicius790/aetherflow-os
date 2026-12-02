/**
 * AETHERFLOW Web Audio DSP Engine
 * - Sintetiza cliques mecânicos skeuomórficos (Ref: 0A953023)
 * - Gera áudio sintetizado + AnalyserNode FFT/Time-Domain para cartões Waveform (Ref: BCB55635)
 * - Sonificação ambiental psicoacústica opcional para NOC / convergência CFD
 */
class AetherAudioDspEngine {
  private ctx: AudioContext | null = null;
  private sonifyOsc: OscillatorNode | null = null;
  private sonifyGain: GainNode | null = null;
  public enabled = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public playTactileClick(pitchHz = 620): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitchHz, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.032);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.036);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public setSonificationActive(active: boolean, residualL2 = 1e-4): void {
    this.enabled = active;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!active) {
      if (this.sonifyGain) {
        this.sonifyGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
      }
      if (this.sonifyOsc) {
        try {
          this.sonifyOsc.stop(ctx.currentTime + 0.12);
        } catch {
          // ignore
        }
        this.sonifyOsc = null;
        this.sonifyGain = null;
      }
      return;
    }

    if (!this.sonifyOsc) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      gain.gain.setValueAtTime(0.025, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      this.sonifyOsc = osc;
      this.sonifyGain = gain;
    }
    this.updateSonificationTelemetry(residualL2);
  }

  public updateSonificationTelemetry(residualL2: number): void {
    if (!this.enabled || !this.ctx || !this.sonifyOsc) return;
    const logVal = Math.max(-7, Math.min(0, Math.log10(Math.max(residualL2, 1e-8))));
    // Mapeia convergência (-7..0) para pentatônica suave 220Hz..528Hz
    const freq = 220 + ((logVal + 7) / 7) * 308;
    this.sonifyOsc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.08);
  }
}

export const aetherAudio = new AetherAudioDspEngine();
