// Re-derives every ALE price from the anchor and the revealed hash chain.
// Anyone can run it: REALM_PATH=gno.land/r/.../lastcall/v3 RPC_URL=... node keeper/src/verify.ts
import { nextPriceMicro, normInv, sha256, uniformFromReveal } from "./chain.ts";
import { net } from "./config.ts";
import { qint, qstr } from "./gno.ts";

const SIGMA = 0.02; // r/lastcall/params.gno
const S0_MICRO = 100_000_000;

const n = net();
const anchor = await qstr(n, "Anchor()");
const last = await qint(n, "CurrentTick()");
console.log(`anchor ${anchor}\nticks  ${last}`);

let prev = anchor;
let price = S0_MICRO;
let bad = 0;
for (let from = 1; from <= last; from += 500) {
  const lines = (await qstr(n, `History(${from}, ${from + 499})`)).trim().split("\n").filter(Boolean);
  for (const line of lines) {
    const [idx, h, reveal, onchain] = line.split(" ");
    const hashOk = sha256(Buffer.from(reveal, "hex")).toString("hex") === prev;
    const expected = nextPriceMicro(price, SIGMA, normInv(uniformFromReveal(reveal)));
    // The realm computes in deterministic softfloat; JS Math.log/exp may differ
    // in the last bit, so allow 1 micro-ALE of rounding difference.
    const priceOk = Math.abs(expected - Number(onchain)) <= 1;
    const ok = hashOk && priceOk;
    if (!ok) bad++;
    if (!ok || process.env.VERBOSE) {
      console.log(`${ok ? "✓" : "✗"} tick ${idx} @${h} price ${(Number(onchain) / 1e6).toFixed(6)}` +
        (ok ? "" : ` (hash ${hashOk ? "ok" : "BAD"}, expected ${expected})`));
    }
    prev = reveal;
    price = Number(onchain);
  }
}
console.log(bad === 0 ? `✓ all ${last} ticks verified` : `✗ ${bad} tick(s) failed`);
process.exit(bad === 0 ? 0 : 1);
