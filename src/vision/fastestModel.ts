import type { CompiledModel, CompileOptions, getWebGpuDevice, loadAndCompile, Tensor } from "@litertjs/core";

/** The parts of LiteRT.js used here. Given by the worker, as it must be the very copy that has started the runtime. */
export interface LiteRt {
  loadAndCompile: typeof loadAndCompile;
  getWebGpuDevice: typeof getWebGpuDevice;
  Tensor: new (data: Uint8Array, shape: number[]) => Tensor;
}

/** A model whose results are always in the CPU's memory. */
export interface Runner {
  run: (input: Tensor) => Promise<Tensor[]>;
}

const SIZE = 320;
/** Mean gap between the GPU's results and the CPU's above which the GPU is not trusted. It is 0.003 on a healthy one. */
const MAX_GAP = 0.02;
/** The GPU is slow to get ready the first time. Past this, the CPU does the job. */
const PATIENCE_MS = 5000;

/** A drawn board, as a blank image would not show a GPU that computes wrong. */
const sample = (): Uint8Array => {
  const pixels = new Uint8Array(4 * SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const [x, y] = [((i % SIZE) - 40) / 30, (Math.floor(i / SIZE) - 40) / 30];
    const board = x >= 0 && x < 8 && y >= 0 && y < 8;
    const piece = board && (y < 2 || y >= 6) && Math.hypot((x % 1) - 0.5, (y % 1) - 0.5) < 0.3;
    const level = piece ? (y < 2 ? 30 : 245) : board ? ((Math.floor(x) + Math.floor(y)) % 2 === 0 ? 200 : 110) : 70;
    pixels.set([level, level, level, 255], 4 * i);
  }
  return pixels;
};

const onGpu = (model: CompiledModel): Runner => ({
  run: async (input) => Promise.all((await model.run(input)).map((output) => output.moveTo("wasm")))
});

interface Trial {
  ms: number;
  results: ArrayLike<number>[];
}

const attempt = async ({ Tensor }: LiteRt, runner: Runner): Promise<Trial> => {
  let trial: Trial = { ms: 0, results: [] };
  // The first run also gets things ready: only the last one counts
  for (let i = 0; i < 3; i++) {
    const input = new Tensor(sample(), [1, SIZE, SIZE, 4]);
    const started = performance.now();
    const outputs = await runner.run(input);
    const results = outputs.map((output) => output.toTypedArray() as ArrayLike<number>);
    trial = { ms: performance.now() - started, results };
    for (const tensor of [input, ...outputs]) tensor.delete();
  }
  return trial;
};

/** The largest mean gap between two sets of results. NaN, which a broken GPU can give, counts as infinite. */
export const gapBetween = (a: ArrayLike<number>[], b: ArrayLike<number>[]): number => {
  if (a.length !== b.length) return Number.POSITIVE_INFINITY;
  const gaps = a.map((values, k) => {
    const others = b[k] as ArrayLike<number>;
    if (values.length !== others.length) return Number.POSITIVE_INFINITY;
    let sum = 0;
    for (let i = 0; i < values.length; i++) sum += Math.abs((values[i] as number) - (others[i] as number));
    return Number.isNaN(sum) ? Number.POSITIVE_INFINITY : sum / values.length;
  });
  return Math.max(...gaps);
};

/** Runs on the GPU, and on the CPU for good once the GPU has failed: phones take it back from apps left in the background. */
export const withFallback = (gpu: Runner, cpu: Runner, lost: Promise<unknown>): Runner => {
  let working = true;
  const failure = lost.then(() => {
    working = false;
    throw new Error("GPU lost");
  });
  failure.catch(() => {});
  return {
    run: async (input) => {
      if (working) {
        try {
          // A lost GPU may never answer
          return await Promise.race([gpu.run(input), failure]);
        } catch (error) {
          working = false;
          console.warn("Lecture sur le processeur, la puce graphique ne répond plus :", error);
        }
      }
      return cpu.run(input);
    }
  };
};

/** Loads the model on the CPU, then on the GPU, and keeps the GPU if it is faster here and agrees with the CPU. */
export const loadFastest = async (litert: LiteRt, url: string, cpuOptions: CompileOptions): Promise<Runner> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Unable to load ${url} (${response.status})`);
  const file = new Uint8Array(await response.arrayBuffer());
  const cpu: Runner = await litert.loadAndCompile(file, cpuOptions);
  if (!("gpu" in navigator)) return cpu;

  const tryGpu = async (): Promise<Runner> => {
    const loading = litert.loadAndCompile(file, { accelerator: "webgpu", gpuOptions: { precision: "fp16" } });
    const model = await Promise.race([loading, new Promise<null>((resolve) => setTimeout(resolve, PATIENCE_MS, null))]);
    if (model === null) {
      loading.then((tooLate) => tooLate.delete()).catch(() => {});
      throw new Error("trop lente à se préparer");
    }
    const device = litert.getWebGpuDevice();
    const gpu = onGpu(model);
    const [onCpu, onGraphics] = [await attempt(litert, cpu), await attempt(litert, gpu)];
    const gap = gapBetween(onCpu.results, onGraphics.results);
    const better = device !== null && gap <= MAX_GAP && onGraphics.ms < onCpu.ms;
    console.info(`Lecture sur ${better ? "la puce graphique" : "le processeur"} (${onGraphics.ms.toFixed(0)} ms contre ${onCpu.ms.toFixed(0)}, écart ${gap.toFixed(4)})`);
    if (better) return withFallback(gpu, cpu, device.lost);
    model.delete();
    return cpu;
  };
  return tryGpu().catch((error: unknown) => {
    console.info("Lecture sur le processeur, sans puce graphique :", error);
    return cpu;
  });
};
