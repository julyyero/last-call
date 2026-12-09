# Last Call — working rules
- Talk to Julie in French. Code, comments, README and on-chain text in English.
- Gno v1.8.1 only. Binaries in ~/.local/gno/bin, GNOROOT=~/gno (v1.8.1 checkout). Read that source when unsure; don't trust memory.
- Run `gno test ./p/... ./r/...` (and `gno lint`) before claiming anything is done.
- Never print, log, commit or paste the chain seed or any mnemonic.
- No "Gno" prefix in names, no endorsement wording.
- No magic numbers outside r/lastcall/params.gno. Balances are int64; floats only in pure pricing code.
- Never ship code to Onyx that was not tested on gnodev first. Packages are immutable: fixes go to a new /vN path.
- The full spec is LAST_CALL_PLAN.md.
