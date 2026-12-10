// Generates a fresh secret seed and prints ONLY the anchor.
// The seed is written to secrets/seed.hex (gitignored). Keep an offline copy.
// Usage: node scripts/gen_chain.ts [chainLength=20000]
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { buildChain } from "../keeper/src/chain.ts";

const n = Number(process.argv[2] ?? 20000);
const file = process.env.SEED_FILE ?? "secrets/seed.hex";
if (existsSync(file)) {
  console.error(`${file} already exists: refusing to overwrite a seed`);
  process.exit(1);
}
const seed = randomBytes(32).toString("hex");
mkdirSync(file.split("/").slice(0, -1).join("/") || ".", { recursive: true });
writeFileSync(file, seed + "\n", { mode: 0o600 });
console.log(`chain length ${n}\nanchor ${buildChain(seed, n)[0]}`);
