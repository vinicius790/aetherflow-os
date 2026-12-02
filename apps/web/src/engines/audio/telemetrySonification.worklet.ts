/**
 * AETHERFLOW Telemetry Sonification AudioWorkletProcessor
 *
 * Síntese em tempo real (zero alocações no loop `process()`):
 * 1. Drone FM pentatônico controlado pelo resíduo L2 da simulação CFD;
 * 2. Batimento acústico proporcional ao número de Péclet (Pe);
 * 3. Síntese modal skeuomórfica (4 ressonadores acoplados + transiente mecânico)
 *    para cliques táteis de controles físicos.
 */

declare global {
  interface AudioParamDescriptor {
    name: string;
    defaultValue?: number;
    minValue?: number;
    maxValue?: number;
    automationRate?: 'a-rate' | 'k-rate';
  }

  class AudioWorkletProcessor {
    readonly port: MessagePort;
    constructor(options?: AudioWorkletNodeOptions);
    process(
      inputs: Float32Array[][],
      outputs: Float32Array[][],
      parameters: Record<string, Float32Array>
    ): boolean;
  }

  function registerProcessor(
    name: string,
    processorCtor: {
      new (options?: AudioWorkletNodeOptions): AudioWorkletProcessor;
      parameterDescriptors?: AudioParamDescriptor[];
    }
  ): void;

  const sampleRate: number;
}

export const TELEMETRY_SONIFICATION_PROCESSOR_NAME = 'aether-telemetry-sonification';

export type TelemetryWorkletInboundMessage =
  | {
      type: 'telemetry';
      residualL2?: number;
      peclet?: number;
      active?: boolean;
      droneGain?: number;
    }
  | {
      type: 'setActive';
      active: boolean;
    }
  | {
      type: 'click';
      pitchHz?: number;
      velocity?: number;
      damping?: number;
    }
  | {
      type: 'reset';
    };

const TWO_PI = Math.PI * 2;

// Escala pentatônica menor de Lá (A3 -> C5) alinhada à faixa 220 Hz .. 528 Hz
const PENTATONIC_FREQS_HZ = new Float64Array([
  220.0, // A3 (convergência estável)
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.0, // G4
  440.0, // A4
  523.25, // C5 (resíduo elevado)
]);

const PENTATONIC_COUNT = PENTATONIC_FREQS_HZ.length;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function softLimit(x: number): number {
  // Saturação suave sem alocação para evitar clipping em sobreposição de drone + clique
  const absX = x < 0 ? -x : x;
  return x / (1 + absX * 0.25);
}

export class TelemetrySonificationProcessor extends AudioWorkletProcessor {
  private readonly sr: number;
  private readonly paramSmoothCoeff: number;
  private readonly gainSmoothCoeff: number;

  // Valores-alvo recebidos via MessagePort ou AudioParam
  private targetResidualL2 = 1e-4;
  private targetPeclet = 0.5;
  private targetDroneGain = 0.04;
  private targetActive = 0;

  // Últimos valores observados nos AudioParams (detecção de automação sem alocação)
  private lastParamResidualL2 = 1e-4;
  private lastParamPeclet = 0.5;
  private lastParamDroneGain = 0.04;
  private lastParamActive = 0;

  // Estado suavizado do drone FM + batimento por Péclet
  private currentActiveGain = 0;
  private currentCarrierFreq = 261.63;
  private currentFmIndex = 0.35;
  private currentBeatHz = 0;
  private currentBeatDepth = 0;

  private targetCarrierFreq = 261.63;
  private targetFmIndex = 0.35;
  private targetBeatHz = 0;
  private targetBeatDepth = 0;

  // Acumuladores de fase (mantidos em [0, 2π))
  private carrierPhase = 0;
  private modPhase = 0;
  private beatPhase = 0;
  private subPhase = 0;

  // Estado da síntese modal tátil (4 modos acoplados sem Math.sin/exp em process())
  private clickSamplesRemaining = 0;
  private clickNoiseEnv = 0;
  private clickNoiseDecay = 0;
  private clickNoiseGain = 0;
  private rngState = 0x13579bdf;

  // Modo 1: Corpo principal da tecla / detent
  private m1A = 0;
  private m1B = 0;
  private m1Re = 0;
  private m1Im = 0;

  // Modo 2: Harmônico metálico inarmônico (~2.41x)
  private m2A = 0;
  private m2B = 0;
  private m2Re = 0;
  private m2Im = 0;

  // Modo 3: Brilho transiente de borda (~4.18x)
  private m3A = 0;
  private m3B = 0;
  private m3Re = 0;
  private m3Im = 0;

  // Modo 4: Ressonância grave do chassi (~145 Hz)
  private m4A = 0;
  private m4B = 0;
  private m4Re = 0;
  private m4Im = 0;

  static get parameterDescriptors(): AudioParamDescriptor[] {
    return [
      {
        name: 'residualL2',
        defaultValue: 1e-4,
        minValue: 1e-10,
        maxValue: 10,
        automationRate: 'k-rate',
      },
      {
        name: 'peclet',
        defaultValue: 0.5,
        minValue: 0,
        maxValue: 100,
        automationRate: 'k-rate',
      },
      {
        name: 'droneGain',
        defaultValue: 0.04,
        minValue: 0,
        maxValue: 0.5,
        automationRate: 'k-rate',
      },
      {
        name: 'active',
        defaultValue: 0,
        minValue: 0,
        maxValue: 1,
        automationRate: 'k-rate',
      },
    ];
  }

  constructor(options?: AudioWorkletNodeOptions) {
    super(options);

    const detectedRate =
      typeof sampleRate === 'number' && Number.isFinite(sampleRate) && sampleRate > 0
        ? sampleRate
        : 48000;
    this.sr = detectedRate;
    this.paramSmoothCoeff = 1 - Math.exp(-1 / (0.045 * detectedRate));
    this.gainSmoothCoeff = 1 - Math.exp(-1 / (0.03 * detectedRate));

    this.recomputeTelemetryTargets();

    this.port.onmessage = (event: MessageEvent<TelemetryWorkletInboundMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      switch (msg.type) {
        case 'telemetry': {
          if (typeof msg.residualL2 === 'number' && Number.isFinite(msg.residualL2)) {
            this.targetResidualL2 = clamp(msg.residualL2, 1e-10, 10);
          }
          if (typeof msg.peclet === 'number' && Number.isFinite(msg.peclet)) {
            this.targetPeclet = clamp(msg.peclet, 0, 100);
          }
          if (typeof msg.droneGain === 'number' && Number.isFinite(msg.droneGain)) {
            this.targetDroneGain = clamp(msg.droneGain, 0, 0.5);
          }
          if (typeof msg.active === 'boolean') {
            this.targetActive = msg.active ? 1 : 0;
          }
          this.recomputeTelemetryTargets();
          break;
        }
        case 'setActive': {
          this.targetActive = msg.active ? 1 : 0;
          break;
        }
        case 'click': {
          this.triggerModalClick(msg.pitchHz, msg.velocity, msg.damping);
          break;
        }
        case 'reset': {
          this.resetState();
          break;
        }
      }
    };
  }

  private recomputeTelemetryTargets(): void {
    // Mapeia resíduo L2 (1e-7..1) para degraus da escala pentatônica e índice FM
    const logRes = clamp(Math.log10(Math.max(this.targetResidualL2, 1e-8)), -7, 0);
    const normRes = (logRes + 7) / 7; // 0 = convergido, 1 = divergente/inicial

    const scaleIndex = Math.min(
      PENTATONIC_COUNT - 1,
      Math.max(0, Math.round(normRes * (PENTATONIC_COUNT - 1)))
    );
    this.targetCarrierFreq = PENTATONIC_FREQS_HZ[scaleIndex];
    // Índice de modulação FM: harmônico puro em convergência, mais denso sob resíduo alto
    this.targetFmIndex = 0.1 + normRes * 1.65;

    // Batimento por Péclet: Pe <= 0.05 permanece sereno; Pe > 2 (limite de advecção) acentua batimento
    const pe = Math.max(0, this.targetPeclet);
    if (pe <= 0.05) {
      this.targetBeatHz = 0;
      this.targetBeatDepth = 0;
    } else {
      this.targetBeatHz = Math.min(9.5, 0.35 + Math.pow(pe, 0.72) * 0.65);
      this.targetBeatDepth = clamp(0.14 + 0.52 * (pe / (pe + 2.0)), 0, 0.66);
    }
  }

  private triggerModalClick(pitchHz = 620, velocity = 0.85, damping = 1.0): void {
    const safePitch = clamp(Number.isFinite(pitchHz) ? pitchHz : 620, 140, 2600);
    const safeVel = clamp(Number.isFinite(velocity) ? velocity : 0.85, 0.05, 1.5);
    const safeDamp = clamp(Number.isFinite(damping) ? damping : 1.0, 0.35, 2.5);
    const nyquistLimit = this.sr * 0.44;

    // Configura os 4 ressonadores acoplados (Gordon-Smith / matriz de rotação amortecida)
    const f1 = Math.min(safePitch, nyquistLimit);
    const tau1 = 0.014 / safeDamp;
    const r1 = Math.exp(-1 / (tau1 * this.sr));
    const w1 = (TWO_PI * f1) / this.sr;
    this.m1A = r1 * Math.cos(w1);
    this.m1B = r1 * Math.sin(w1);
    this.m1Re = 0;
    this.m1Im = 0.13 * safeVel;

    const f2 = Math.min(safePitch * 2.41, nyquistLimit);
    const tau2 = 0.0068 / safeDamp;
    const r2 = Math.exp(-1 / (tau2 * this.sr));
    const w2 = (TWO_PI * f2) / this.sr;
    this.m2A = r2 * Math.cos(w2);
    this.m2B = r2 * Math.sin(w2);
    this.m2Re = 0;
    this.m2Im = 0.075 * safeVel;

    const f3 = Math.min(safePitch * 4.18, nyquistLimit);
    const tau3 = 0.0032 / safeDamp;
    const r3 = Math.exp(-1 / (tau3 * this.sr));
    const w3 = (TWO_PI * f3) / this.sr;
    this.m3A = r3 * Math.cos(w3);
    this.m3B = r3 * Math.sin(w3);
    this.m3Re = 0;
    this.m3Im = 0.042 * safeVel;

    const f4 = Math.min(145, nyquistLimit);
    const tau4 = 0.019 / safeDamp;
    const r4 = Math.exp(-1 / (tau4 * this.sr));
    const w4 = (TWO_PI * f4) / this.sr;
    this.m4A = r4 * Math.cos(w4);
    this.m4B = r4 * Math.sin(w4);
    this.m4Re = 0;
    this.m4Im = 0.095 * safeVel;

    // Micro-transiente de contato mecânico (~1.5 ms)
    this.clickNoiseEnv = 1.0;
    this.clickNoiseDecay = Math.exp(-1 / (0.0014 * this.sr));
    this.clickNoiseGain = 0.065 * safeVel;

    // Janela suficiente para decaimento completo (~60 ms)
    this.clickSamplesRemaining = Math.ceil(0.065 * this.sr);
  }

  private resetState(): void {
    this.carrierPhase = 0;
    this.modPhase = 0;
    this.beatPhase = 0;
    this.subPhase = 0;
    this.currentActiveGain = 0;
    this.clickSamplesRemaining = 0;
    this.clickNoiseEnv = 0;
    this.m1Re = 0;
    this.m1Im = 0;
    this.m2Re = 0;
    this.m2Im = 0;
    this.m3Re = 0;
    this.m3Im = 0;
    this.m4Re = 0;
    this.m4Im = 0;
  }

  private syncAudioParams(parameters: Record<string, Float32Array>): void {
    const resArr = parameters.residualL2;
    const peArr = parameters.peclet;
    const gainArr = parameters.droneGain;
    const activeArr = parameters.active;

    let telemetryChanged = false;

    if (resArr && resArr.length > 0) {
      const val = resArr[0];
      if (val !== this.lastParamResidualL2) {
        this.lastParamResidualL2 = val;
        this.targetResidualL2 = clamp(val, 1e-10, 10);
        telemetryChanged = true;
      }
    }

    if (peArr && peArr.length > 0) {
      const val = peArr[0];
      if (val !== this.lastParamPeclet) {
        this.lastParamPeclet = val;
        this.targetPeclet = clamp(val, 0, 100);
        telemetryChanged = true;
      }
    }

    if (gainArr && gainArr.length > 0) {
      const val = gainArr[0];
      if (val !== this.lastParamDroneGain) {
        this.lastParamDroneGain = val;
        this.targetDroneGain = clamp(val, 0, 0.5);
      }
    }

    if (activeArr && activeArr.length > 0) {
      const val = activeArr[0];
      if (val !== this.lastParamActive) {
        this.lastParamActive = val;
        this.targetActive = val >= 0.5 ? 1 : 0;
      }
    }

    if (telemetryChanged) {
      this.recomputeTelemetryTargets();
    }
  }

  process(
    _inputs: Float32Array[][],
    outputs: Float32Array[][],
    parameters: Record<string, Float32Array>
  ): boolean {
    const primaryOutput = outputs[0];
    if (!primaryOutput || primaryOutput.length === 0) {
      return true;
    }

    this.syncAudioParams(parameters);

    const channelCount = primaryOutput.length;
    const leftChannel = primaryOutput[0];
    const blockLength = leftChannel.length;

    const invSr = 1 / this.sr;
    const pSmooth = this.paramSmoothCoeff;
    const gSmooth = this.gainSmoothCoeff;
    const desiredGain = this.targetActive * this.targetDroneGain;

    for (let i = 0; i < blockLength; i++) {
      // Suavização exponencial por amostra (sem zíper e sem alocações)
      this.currentActiveGain += (desiredGain - this.currentActiveGain) * gSmooth;
      this.currentCarrierFreq += (this.targetCarrierFreq - this.currentCarrierFreq) * pSmooth;
      this.currentFmIndex += (this.targetFmIndex - this.currentFmIndex) * pSmooth;
      this.currentBeatHz += (this.targetBeatHz - this.currentBeatHz) * pSmooth;
      this.currentBeatDepth += (this.targetBeatDepth - this.currentBeatDepth) * pSmooth;

      let droneLeft = 0;
      let droneRight = 0;

      if (this.currentActiveGain > 1e-6) {
        // Relação FM harmônica 2:1 (oitava limpa) com sub-âncora 0.5x
        const modInc = TWO_PI * (this.currentCarrierFreq * 2.0) * invSr;
        const carrierInc = TWO_PI * this.currentCarrierFreq * invSr;
        const subInc = carrierInc * 0.5;
        const beatInc = TWO_PI * (this.currentCarrierFreq + this.currentBeatHz) * invSr;

        this.modPhase += modInc;
        if (this.modPhase >= TWO_PI) this.modPhase -= TWO_PI;

        this.carrierPhase += carrierInc;
        if (this.carrierPhase >= TWO_PI) this.carrierPhase -= TWO_PI;

        this.subPhase += subInc;
        if (this.subPhase >= TWO_PI) this.subPhase -= TWO_PI;

        this.beatPhase += beatInc;
        if (this.beatPhase >= TWO_PI) this.beatPhase -= TWO_PI;

        const modSample = Math.sin(this.modPhase);
        const fmMain = Math.sin(this.carrierPhase + this.currentFmIndex * modSample);
        const subWarmth = Math.sin(this.subPhase) * 0.22;
        const beatCarrier = Math.sin(this.beatPhase + this.currentFmIndex * 0.5 * modSample);

        const baseMix = 1 - this.currentBeatDepth * 0.5;
        const beatMix = this.currentBeatDepth * 0.5;

        droneLeft = (fmMain * baseMix + beatCarrier * beatMix + subWarmth) * this.currentActiveGain;
        // Em estéreo, atenua levemente a componente de batimento no canal direito para largura espacial sem cancelar em mono
        droneRight = (fmMain * baseMix + beatCarrier * beatMix * 0.88 + subWarmth) * this.currentActiveGain;
      }

      // Síntese modal skeuomórfica do clique tátil
      let clickSample = 0;
      if (this.clickSamplesRemaining > 0) {
        const n1Re = this.m1A * this.m1Re - this.m1B * this.m1Im;
        const n1Im = this.m1B * this.m1Re + this.m1A * this.m1Im;
        this.m1Re = n1Re;
        this.m1Im = n1Im;

        const n2Re = this.m2A * this.m2Re - this.m2B * this.m2Im;
        const n2Im = this.m2B * this.m2Re + this.m2A * this.m2Im;
        this.m2Re = n2Re;
        this.m2Im = n2Im;

        const n3Re = this.m3A * this.m3Re - this.m3B * this.m3Im;
        const n3Im = this.m3B * this.m3Re + this.m3A * this.m3Im;
        this.m3Re = n3Re;
        this.m3Im = n3Im;

        const n4Re = this.m4A * this.m4Re - this.m4B * this.m4Im;
        const n4Im = this.m4B * this.m4Re + this.m4A * this.m4Im;
        this.m4Re = n4Re;
        this.m4Im = n4Im;

        // PRNG LCG determinístico 32-bit para ruído de contato sem Math.random ou alocações
        this.rngState = (Math.imul(1664525, this.rngState) + 1013904223) | 0;
        const whiteNoise = (this.rngState >>> 0) * 4.656612873077393e-10 - 1;
        const transient = whiteNoise * this.clickNoiseEnv * this.clickNoiseGain;
        this.clickNoiseEnv *= this.clickNoiseDecay;

        clickSample = n1Re + n2Re + n3Re + n4Re + transient;
        this.clickSamplesRemaining--;

        if (this.clickSamplesRemaining === 0) {
          this.m1Re = 0;
          this.m1Im = 0;
          this.m2Re = 0;
          this.m2Im = 0;
          this.m3Re = 0;
          this.m3Im = 0;
          this.m4Re = 0;
          this.m4Im = 0;
          this.clickNoiseEnv = 0;
        }
      }

      const outL = softLimit(droneLeft + clickSample);
      leftChannel[i] = outL;

      if (channelCount > 1) {
        const outR = softLimit(droneRight + clickSample);
        for (let ch = 1; ch < channelCount; ch++) {
          primaryOutput[ch][i] = outR;
        }
      }
    }

    return true;
  }
}

if (typeof registerProcessor === 'function') {
  registerProcessor(TELEMETRY_SONIFICATION_PROCESSOR_NAME, TelemetrySonificationProcessor);
}
