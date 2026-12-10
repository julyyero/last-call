// Cross-checks the off-chain math against the plan's reference vectors.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildChain, nextPriceMicro, normInv, sha256, uniformFromReveal } from "./chain.ts";

test("demo chain matches the realm's reference path", () => {
  const seed = sha256(Buffer.from("demo-seed")).toString("hex");
  const c = buildChain(seed, 3);
  assert.equal(c[0], "f35faa1d4d299f7db6fe94c422407b45acb6b8075981a1f4e6076439a3dc332c");
  const want = [
    [0.788682516769366, 0.801858237101],
    [0.150551287124722, -1.034071851728],
    [0.90237635512243, 1.295211468115],
  ];
  let p = 100_000_000;
  for (let i = 1; i <= 3; i++) {
    const u = uniformFromReveal(c[i]);
    const z = normInv(u);
    assert.ok(Math.abs(u - want[i - 1][0]) < 1e-14);
    assert.ok(Math.abs(z - want[i - 1][1]) < 1e-11);
    p = nextPriceMicro(p, 0.02, z);
  }
  assert.ok(Math.abs(p / 1e6 - 102.0874851334) < 1e-5);
});
