// Prints the anchor of a later realm version that starts deeper in the same
// hash chain: chain[offset]. Prints nothing secret.
// Usage: node scripts/anchor_at.ts <offset> [chainLength=20000]
import { readFileSync } from "node:fs";
import { buildChain } from "../keeper/src/chain.ts";

const offset = Number(process.argv[2]);
const n = Number(process.argv[3] ?? 20000);
if (!(offset > 0 && offset < n)) throw new Error("offset must be in (0, chainLength)");
const seed = (process.env.CHAIN_SEED_HEX ?? readFileSync(process.env.SEED_FILE ?? "secrets/seed.hex", "utf8")).trim();
console.log(`offset ${offset}\nanchor ${buildChain(seed, n)[offset]}`);
