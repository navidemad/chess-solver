import type { Tensor } from "@litertjs/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { gapBetween, type LiteRt, loadFastest, type Runner, withFallback } from "./fastestModel";

const never = new Promise<never>(() => {});
const INPUT = {} as Tensor;
const tensor = (values: number[]) => {
  const t = { toTypedArray: () => Float32Array.from(values), moveTo: async () => t, delete: () => {} };
  return t as unknown as Tensor;
};
const giving = (values: number[], ms = 0): Runner => ({
  run: async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    return [tensor(values)];
  }
});
const read = async (runner: Runner) => [...((await runner.run(INPUT))[0] as Tensor).toTypedArray()];

describe("gapBetween", () => {
  it("never trusts a GPU that answers NaN", () => {
    expect(gapBetween([[0.5, 0.5]], [[Number.NaN, 0.5]])).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("withFallback", () => {
  it("finishes the read on the CPU when the GPU fails, and does not go back to it", async () => {
    const gpu = { run: vi.fn(async () => Promise.reject(new Error("lost"))) };
    const runner = withFallback(gpu, giving([2]), never);
    expect(await read(runner)).toEqual([2]);
    expect(await read(runner)).toEqual([2]);
    expect(gpu.run).toHaveBeenCalledTimes(1);
  });

  it("does not wait forever for a GPU taken back by the phone in the middle of a read", async () => {
    let lose = () => {};
    const lost = new Promise<void>((resolve) => { lose = resolve; });
    const result = read(withFallback({ run: () => never }, giving([2]), lost));
    lose();
    expect(await result).toEqual([2]);
  });
});

describe("loadFastest", () => {
  afterEach(() => vi.unstubAllGlobals());
  /** What is read with, for a GPU and a CPU that answer these values in these times. */
  const choice = async (gpu: Runner | Error, cpu: Runner) => {
    vi.stubGlobal("fetch", async () => new Response(new Uint8Array(1)));
    vi.stubGlobal("navigator", { gpu: {} });
    const litert = {
      loadAndCompile: async (_: unknown, { accelerator }: { accelerator: string }) => {
        if (accelerator === "webgpu" && gpu instanceof Error) throw gpu;
        return { ...(accelerator === "webgpu" ? gpu : cpu), delete: () => {} };
      },
      getWebGpuDevice: () => ({ lost: never }),
      Tensor: class { delete() {} }
    } as unknown as LiteRt;
    return read(await loadFastest(litert, "model", { accelerator: "wasm" }));
  };

  it("takes the GPU when it is faster and agrees", async () => {
    expect(await choice(giving([1.001]), giving([1], 20))).toEqual([Math.fround(1.001)]);
  });
  it("keeps the CPU when the GPU is slower, as on some phones", async () => {
    expect(await choice(giving([1.001], 20), giving([1]))).toEqual([1]);
  });
  it("keeps the CPU when the GPU computes something else, however fast", async () => {
    expect(await choice(giving([0.2]), giving([1], 20))).toEqual([1]);
  });
  it("keeps the CPU when the GPU refuses the model", async () => {
    expect(await choice(new Error("unsupported"), giving([1]))).toEqual([1]);
  });
});
