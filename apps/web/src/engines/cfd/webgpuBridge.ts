export interface WebGPUProbeResult {
  supported: boolean;
  adapterInfo?: string;
  fallbackReason?: string;
}

export interface WebGPUBridgeOptions {
  shaderCode?: string;
  shaderUrl?: string;
  entryPoint?: string;
  powerPreference?: 'low-power' | 'high-performance';
}

// Minimal local WebGPU interfaces so strict TS builds never fail when
// @webgpu/types or WebGPU DOM definitions are absent from tsconfig lib.
interface MinimalGPUAdapterInfo {
  readonly vendor?: string;
  readonly architecture?: string;
  readonly device?: string;
  readonly description?: string;
}

interface MinimalGPUCompilationMessage {
  readonly type: 'error' | 'warning' | 'info';
  readonly message: string;
  readonly lineNum?: number;
  readonly linePos?: number;
}

interface MinimalGPUCompilationInfo {
  readonly messages: ReadonlyArray<MinimalGPUCompilationMessage>;
}

interface MinimalGPUShaderModule {
  getCompilationInfo?: () => Promise<MinimalGPUCompilationInfo>;
}

interface MinimalGPUComputePipeline {
  readonly label?: string;
}

interface MinimalGPUDeviceLostInfo {
  readonly reason?: string;
  readonly message?: string;
}

interface MinimalGPUDevice {
  readonly lost?: Promise<MinimalGPUDeviceLostInfo>;
  createShaderModule(descriptor: { label?: string; code: string }): MinimalGPUShaderModule;
  createComputePipeline(descriptor: {
    layout: 'auto';
    compute: { module: MinimalGPUShaderModule; entryPoint: string };
  }): MinimalGPUComputePipeline;
  createComputePipelineAsync?: (descriptor: {
    layout: 'auto';
    compute: { module: MinimalGPUShaderModule; entryPoint: string };
  }) => Promise<MinimalGPUComputePipeline>;
  destroy?: () => void;
}

interface MinimalGPUAdapter {
  readonly info?: MinimalGPUAdapterInfo;
  requestAdapterInfo?: () => Promise<MinimalGPUAdapterInfo>;
  requestDevice(): Promise<MinimalGPUDevice | null>;
}

interface MinimalGPU {
  requestAdapter(options?: {
    powerPreference?: 'low-power' | 'high-performance';
  }): Promise<MinimalGPUAdapter | null>;
}

interface NavigatorWithGPU {
  readonly gpu?: MinimalGPU;
}

const DEFAULT_SHADER_ENTRY_POINT = 'fvm_red_black_step';

function formatAdapterInfo(info: MinimalGPUAdapterInfo | undefined): string {
  if (!info) {
    return 'WebGPU Adapter (metadata unavailable)';
  }
  const parts = [info.vendor, info.architecture, info.device, info.description]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter((part) => part.length > 0);

  return parts.length > 0 ? parts.join(' | ') : 'WebGPU Adapter (metadata masked)';
}

async function resolveAdapterInfo(adapter: MinimalGPUAdapter): Promise<string> {
  if (adapter.info) {
    return formatAdapterInfo(adapter.info);
  }
  if (typeof adapter.requestAdapterInfo === 'function') {
    try {
      const info = await adapter.requestAdapterInfo();
      return formatAdapterInfo(info);
    } catch {
      return 'WebGPU Adapter (info restricted)';
    }
  }
  return 'WebGPU Adapter';
}

async function loadWgslSource(options: WebGPUBridgeOptions): Promise<string> {
  if (typeof options.shaderCode === 'string') {
    if (options.shaderCode.trim().length === 0) {
      throw new Error('Provided WGSL shader source is empty.');
    }
    return options.shaderCode;
  }

  const shaderUrl =
    options.shaderUrl ?? new URL('./shaders/fvm_lbm_compute.wgsl', import.meta.url).href;
  const response = await fetch(shaderUrl);
  if (!response.ok) {
    throw new Error(
      `Failed to fetch fvm_lbm_compute.wgsl (${response.status} ${response.statusText}).`
    );
  }
  const text = await response.text();
  if (text.trim().length === 0) {
    throw new Error('Fetched fvm_lbm_compute.wgsl is empty.');
  }
  return text;
}

async function compileComputeShader(
  device: MinimalGPUDevice,
  wgslCode: string,
  entryPoint: string
): Promise<{ shaderModule: MinimalGPUShaderModule; pipeline: MinimalGPUComputePipeline }> {
  const shaderModule = device.createShaderModule({
    label: 'fvm_lbm_compute.wgsl',
    code: wgslCode,
  });

  if (typeof shaderModule.getCompilationInfo === 'function') {
    const info = await shaderModule.getCompilationInfo();
    const errors = info.messages.filter((msg) => msg.type === 'error');
    if (errors.length > 0) {
      const details = errors
        .map((err) =>
          err.lineNum !== undefined ? `L${err.lineNum}: ${err.message}` : err.message
        )
        .join('; ');
      throw new Error(`WGSL compilation error: ${details}`);
    }
  }

  const pipelineDescriptor = {
    layout: 'auto' as const,
    compute: {
      module: shaderModule,
      entryPoint,
    },
  };

  const pipeline =
    typeof device.createComputePipelineAsync === 'function'
      ? await device.createComputePipelineAsync(pipelineDescriptor)
      : device.createComputePipeline(pipelineDescriptor);

  return { shaderModule, pipeline };
}

export class WebGPUComputeBridge {
  private device: MinimalGPUDevice | null = null;
  private shaderModule: MinimalGPUShaderModule | null = null;
  private pipeline: MinimalGPUComputePipeline | null = null;
  private probeResult: WebGPUProbeResult | null = null;

  public async initialize(options: WebGPUBridgeOptions = {}): Promise<WebGPUProbeResult> {
    this.dispose();

    const nav =
      typeof navigator !== 'undefined' ? (navigator as unknown as NavigatorWithGPU) : undefined;
    const gpu = nav?.gpu;

    if (!gpu || typeof gpu.requestAdapter !== 'function') {
      this.probeResult = {
        supported: false,
        fallbackReason: 'WebGPU API (navigator.gpu) is not available in this browser/runtime.',
      };
      return this.probeResult;
    }

    let adapterInfo: string | undefined;

    try {
      const adapter = await gpu.requestAdapter({
        powerPreference: options.powerPreference ?? 'high-performance',
      });
      if (!adapter) {
        this.probeResult = {
          supported: false,
          fallbackReason: 'No compatible WebGPU hardware/software adapter was found.',
        };
        return this.probeResult;
      }

      adapterInfo = await resolveAdapterInfo(adapter);

      const device = await adapter.requestDevice();
      if (!device) {
        this.probeResult = {
          supported: false,
          adapterInfo,
          fallbackReason: 'WebGPU adapter returned null when requesting a GPUDevice.',
        };
        return this.probeResult;
      }

      const wgslCode = await loadWgslSource(options);
      const entryPoint = options.entryPoint ?? DEFAULT_SHADER_ENTRY_POINT;
      const { shaderModule, pipeline } = await compileComputeShader(device, wgslCode, entryPoint);

      this.device = device;
      this.shaderModule = shaderModule;
      this.pipeline = pipeline;
      this.probeResult = {
        supported: true,
        adapterInfo,
      };
      return this.probeResult;
    } catch (err) {
      this.dispose();
      const reason = err instanceof Error ? err.message : String(err);
      this.probeResult = {
        supported: false,
        ...(adapterInfo ? { adapterInfo } : {}),
        fallbackReason: reason,
      };
      return this.probeResult;
    }
  }

  public isSupported(): boolean {
    return this.probeResult?.supported === true && this.device !== null && this.pipeline !== null;
  }

  public getLastProbeResult(): WebGPUProbeResult | null {
    return this.probeResult;
  }

  public getDevice(): MinimalGPUDevice | null {
    return this.device;
  }

  public getShaderModule(): MinimalGPUShaderModule | null {
    return this.shaderModule;
  }

  public getComputePipeline(): MinimalGPUComputePipeline | null {
    return this.pipeline;
  }

  public dispose(): void {
    if (this.device && typeof this.device.destroy === 'function') {
      try {
        this.device.destroy();
      } catch {
        // Ignore teardown errors during cleanup
      }
    }
    this.device = null;
    this.shaderModule = null;
    this.pipeline = null;
  }
}

/**
 * Probes `navigator.gpu`, compiles `fvm_lbm_compute.wgsl`, and returns a
 * strongly typed availability summary without leaking GPU resources.
 */
export async function probeWebGPUComputeSupport(
  options: WebGPUBridgeOptions = {}
): Promise<WebGPUProbeResult> {
  const bridge = new WebGPUComputeBridge();
  const result = await bridge.initialize(options);
  bridge.dispose();
  return result;
}
