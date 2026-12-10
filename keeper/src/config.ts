// Configuration from environment variables (see keeper/README in the main README).
import { readFileSync } from "node:fs";
import type { Net } from "./gno.ts";

const env = (k: string, d?: string): string => {
  const v = process.env[k] ?? d;
  if (v === undefined) throw new Error(`missing env ${k}`);
  return v;
};

export const net = (): Net => ({
  remote: env("RPC_URL", "127.0.0.1:26657"),
  chainId: env("CHAIN_ID", "dev"),
  realm: env("REALM_PATH"),
  home: process.env.GNOKEY_HOME,
});

/** The secret seed, from CHAIN_SEED_HEX or the gitignored secrets/seed.hex. */
export function seedHex(): string {
  const s = process.env.CHAIN_SEED_HEX ?? readFileSync(env("SEED_FILE", "secrets/seed.hex"), "utf8");
  return s.trim().toLowerCase();
}

export { env };
