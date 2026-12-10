// The barkeep: waits for each bell height and reveals the next link of the
// hash chain with Tick. Optional "Barnaby" demo bot (BOT_KEY set): after each
// bell it claims what it can and places 1-2 small random trades. Barnaby is a
// separate key that does not know the seed.
//
// Run: REALM_PATH=... KEEPER_PASSWORD=... node keeper/src/keeper.ts
import { buildChain, sha256 } from "./chain.ts";
import { env, net, seedHex } from "./config.ts";
import { call, height, qint, qeval, qstr, type Net } from "./gno.ts";

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const n = net();
const chainLength = Number(env("CHAIN_LENGTH", "20000"));
// A later version of the realm starts deeper in the same chain: its anchor is
// chain[CHAIN_OFFSET], so the reveals already published for an earlier version
// say nothing about its future.
const chainOffset = Number(env("CHAIN_OFFSET", "0"));
const runMs = Number(env("RUN_MINUTES", "55")) * 60_000;
const blockMs = Number(env("BLOCK_MS", "3700"));
const botRate = Number(env("BOT_RATE", "0.34"));
const keeper = { key: env("KEEPER_KEY", "lastcall-keeper"), password: env("KEEPER_PASSWORD", "") };
const bot = process.env.BOT_KEY ? { key: process.env.BOT_KEY, password: env("BOT_PASSWORD", "") } : null;

const chain = buildChain(seedHex(), chainLength);
log(`keeper for ${n.realm} on ${n.chainId}; anchor ${chain[0].slice(0, 16)}…; barnaby ${bot ? "on" : "off"}`);

async function ringIfDue(): Promise<number> {
  const [h, next, tick] = await Promise.all([height(n), qint(n, "NextTickHeight()"), qint(n, "CurrentTick()")]);
  if (h < next) return Math.min((next - h) * blockMs, 30_000);
  const i = chainOffset + tick + 1;
  if (i > chainLength) throw new Error("hash chain exhausted: deploy a new version");
  const last = await qstr(n, "LastReveal()");
  if (sha256(Buffer.from(chain[i], "hex")).toString("hex") !== last) {
    throw new Error(`reveal ${i} does not hash to the on-chain LastReveal: wrong seed or chain length`);
  }
  const out = await call(n, { ...keeper, func: "Tick", args: [chain[i]] });
  log(`🔔 tick ${i} at height ≥ ${next}`, (out.match(/TX HASH:\s*(\S+)/) ?? [])[1] ?? "");
  if (bot) await barnaby(n).catch((e) => log("barnaby:", (e as Error).message));
  return 2_000;
}

async function barnaby(n: Net) {
  if (!bot) return;
  await call(n, { ...bot, func: "Claim" }).then(() => log("🤖 barnaby claimed")).catch(() => {});
  // Trade after about one bell in three: lively enough, and cheap on gas.
  if (Math.random() > botRate) return;
  const ids = (await qstr(n, "TradableSeries()")).split(",").filter(Boolean);
  const trades = 1;
  for (let t = 0; t < trades && ids.length; t++) {
    const id = ids[Math.floor(Math.random() * ids.length)];
    const [ask, , ok] = await qeval(n, `Quote(${JSON.stringify(id)})`);
    if (ok !== "true") continue;
    const qty = 1 + Math.floor(Math.random() * 2);
    const cost = Number(ask) * qty;
    await call(n, { ...bot, func: "Buy", args: [id, String(qty), String(cost)], send: `${cost}ugnot` });
    log(`🤖 barnaby bought ${qty} × ${id} for ${cost} ugnot`);
  }
}

const deadline = Date.now() + runMs;

while (Date.now() < deadline) {
  try {
    await sleep(await ringIfDue());
  } catch (e) {
    log("error:", (e as Error).message);
    await sleep(10_000); // never crash-loop faster than 10 s
  }
}
log("run time over, exiting");
// A gnokey call stuck on a dead RPC connection must not keep the job alive.
process.exit(0);
