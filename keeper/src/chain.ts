// Hash-chain beacon: r_N = seed, r_{i-1} = sha256(r_i), anchor = r_0.
// Tick i reveals r_i. sha256 is applied to the raw 32 bytes.
import { createHash } from "node:crypto";
import { erfinv } from "./erfinv.ts";

export const sha256 = (b: Buffer): Buffer => createHash("sha256").update(b).digest();

/** Returns [r_0 (anchor), r_1, ..., r_n] as hex. */
export function buildChain(seedHex: string, n: number): string[] {
  if (!/^[0-9a-f]{64}$/.test(seedHex)) throw new Error("seed must be 64 lowercase hex chars");
  const out: string[] = new Array(n + 1);
  let r = Buffer.from(seedHex, "hex");
  for (let i = n; i >= 0; i--) {
    out[i] = r.toString("hex");
    r = sha256(r);
  }
  return out;
}

/** The uniform draw of a reveal, exactly as optmath.UniformFromHash. */
export function uniformFromReveal(revealHex: string): number {
  const h = sha256(Buffer.concat([Buffer.from(revealHex, "hex"), Buffer.from("ALE")]));
  const x = h.readBigUInt64BE(0) >> 11n;
  const u = (Number(x) + 0.5) / 2 ** 53;
  return Math.min(u, 1 - 2 ** -53);
}

export const normInv = (u: number): number => Math.SQRT2 * erfinv(2 * u - 1);

/** One GBM step in micro-ALE, rounded like the realm. */
export function nextPriceMicro(priceMicro: number, sigma: number, z: number): number {
  const s = priceMicro / 1e6;
  return Math.max(1, Math.round(s * Math.exp(-0.5 * sigma * sigma + sigma * z) * 1e6));
}
