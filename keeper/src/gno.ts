// Thin wrapper around the gnokey CLI (v1.8.1): read-only queries and signed
// calls. Passwords go through stdin, never through argv or logs.
import { spawn } from "node:child_process";

export interface Net {
  remote: string; // e.g. https://rpc.onyx.testnets.gno.land:443 or 127.0.0.1:26657
  chainId: string;
  realm: string; // e.g. gno.land/r/g1.../lastcall/v3
  home?: string; // gnokey home directory
}

function run(args: string[], stdin?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(process.env.GNOKEY ?? "gnokey", args, { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    // The public RPC sometimes hangs: give up on a call after two minutes.
    const timer = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("gnokey timed out")); }, CALL_TIMEOUT_MS);
    p.on("close", () => clearTimeout(timer));
    p.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error((err || out).trim().split("\n").slice(-3).join(" | ")))));
    p.stdin.end(stdin ?? "");
  });
}

const CALL_TIMEOUT_MS = 120_000;

const homeArgs = (n: Net) => (n.home ? ["-home", n.home] : []);

/** Evaluates a read-only expression on the realm and returns the raw values. */
export async function qeval(n: Net, expr: string): Promise<string[]> {
  const out = await run(["query", "vm/qeval", "-data", `${n.realm}.${expr}`, "-remote", n.remote, ...homeArgs(n)]);
  const data = out.slice(out.indexOf("data:") + 5).trim();
  // Each value prints as "(<value> <type>)" on its own line.
  return [...data.matchAll(/^\((.*) (\S+)\)$/gm)].map((m) => m[1]);
}

export const qint = async (n: Net, expr: string) => Number((await qeval(n, expr))[0]);
export const qstr = async (n: Net, expr: string) => JSON.parse((await qeval(n, expr))[0]) as string;

/** Latest block height. */
export async function height(n: Net): Promise<number> {
  const base = n.remote.startsWith("http") ? n.remote : `http://${n.remote}`;
  const res = await fetch(`${base.replace(/:443$/, "")}/status`);
  const j = (await res.json()) as { result: { sync_info: { latest_block_height: string } } };
  return Number(j.result.sync_info.latest_block_height);
}

export interface CallOpts {
  key: string;
  password: string;
  func: string;
  args?: string[];
  send?: string;
  gasWanted?: number;
  gasFee?: string;
}

/**
 * Signs and broadcasts a call; returns gnokey's output (includes the tx hash).
 * Without an explicit gasWanted it simulates first and pays for the gas
 * actually used plus a margin: the fee is gas-wanted / 1000 ugnot on Onyx,
 * so a fixed high limit would waste most of the keeper's budget.
 */
export async function call(n: Net, o: CallOpts): Promise<string> {
  let gasWanted = o.gasWanted;
  if (gasWanted === undefined) {
    const sim = await run(callArgs(n, o, MAX_GAS, ["-simulate", "only"]), o.password + "\n");
    const used = Number((sim.match(/GAS USED:\s*(\d+)/) ?? [])[1]);
    if (!used) throw new Error("simulation gave no gas figure: " + sim.slice(0, 300));
    gasWanted = Math.ceil(used * GAS_MARGIN);
  }
  return run(callArgs(n, o, gasWanted, []), o.password + "\n");
}

const MAX_GAS = Number(process.env.GAS_WANTED ?? 80_000_000);
const GAS_MARGIN = 1.15;

function callArgs(n: Net, o: CallOpts, gasWanted: number, extra: string[]): string[] {
  return [
    "maketx", "call", "-pkgpath", n.realm, "-func", o.func,
    ...(o.args ?? []).flatMap((a) => ["-args", a]),
    ...(o.send ? ["-send", o.send] : []),
    "-gas-wanted", String(gasWanted),
    "-gas-fee", o.gasFee ?? `${Math.ceil(gasWanted / 1000)}ugnot`,
    "-chainid", n.chainId, "-remote", n.remote, "-broadcast", ...extra, "-insecure-password-stdin",
    ...homeArgs(n), o.key,
  ];
}
