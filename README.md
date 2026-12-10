# 🍺 Last Call

**An options pit inside the Gnome Tavern.** Bet that ALE goes up, goes down or stays calm, with call spreads, put spreads and butterflies, a simulated market whose entire future was sealed on-chain before the first trade. Black-Scholes pricing in pure Gno, live Greeks, payoff charts and a six-lesson Options 101 and a volatility desk, rendered by the realm itself in gnoweb, plus a static web app that reads the chain directly. And anyone can **be the house**: deposit GNOT for house shares, earn the spread on every bet, carry the risk when traders win. No backend, no server, no oracle.

- **Play:** [https://julyyero.github.io/last-call/](https://julyyero.github.io/last-call/) (web app, Adena wallet)
- **Live on the Onyx testnet:** [https://onyx.testnets.gno.land/r/g104l2lqxm5t8r57wswljhy9dzy3qw76em7l6e4j/lastcall/v3](https://onyx.testnets.gno.land/r/g104l2lqxm5t8r57wswljhy9dzy3qw76em7l6e4j/lastcall/v3)
- **Pricing package:** [https://onyx.testnets.gno.land/p/g104l2lqxm5t8r57wswljhy9dzy3qw76em7l6e4j/optmath/v1](https://onyx.testnets.gno.land/p/g104l2lqxm5t8r57wswljhy9dzy3qw76em7l6e4j/optmath/v1)
- **Demo video:** [https://youtu.be/uEFU15V9rPo](https://youtu.be/uEFU15V9rPo) (2 min, English subtitles)

| The pit | A bet |
|---|---|
| ![The pit: live price, calm zone, three bets with odds](docs/media/web-home.jpg) | ![Stays calm: cost, odds and the payoff drawn as one shape](docs/media/web-bet.jpg) |
| **Be the house** | **Verify** |
| ![House: vault, share price, premiums per bell, deposit](docs/media/web-house.jpg) | ![The browser rechecks every link of the hash chain](docs/media/web-verify.jpg) |

*The web app on Onyx, live data. The same realm also renders its own pages in gnoweb: [pit](docs/media/pit.jpg), [pick a side](docs/media/pick-a-side.jpg), [butterfly](docs/media/butterfly.jpg), [house](docs/media/house.jpg), [verify](docs/media/verify.jpg). A [Learn page](docs/media/web-learn.jpg) teaches options in five minutes.*

## The 3-minute judge tour

1. **Open [the web app](https://julyyero.github.io/last-call/).** Live price, the calm zone, three bets with their odds, the full menu of strikes. Everything is read from the realm over RPC; there is no backend.
2. **Open Learn.** Options in five minutes, with live numbers and links to the deeper docs.
3. **Buy one ticket.** Pick a bet, choose how many, sign with [Adena](https://adena.app) on Onyx (testnet GNOT from the [faucet](https://faucet.gno.land)). The payoff chart shows exactly what you win or lose at expiry.
4. **Open Portfolio.** Your open tickets, what they are worth now, and one button to collect settled ones.
5. **Be the house.** Vault, share price, premiums per bell, shareholders. Deposit 10 GNOT and your stake shows up with a withdraw button.
6. **Verify the dice.** The Verify page recomputes the hash chain in your browser. To also re-derive every price, from a clone of this repo:
   ```bash
   REALM_PATH=gno.land/r/<admin>/lastcall/v3 RPC_URL=https://rpc.onyx.testnets.gno.land:443 node keeper/src/verify.ts
   ```
   It re-derives every price from the anchor and prints ✓ for each tick (Node 22.18+, `gnokey` on your PATH).

The realm also renders its own complete UI in gnoweb (SVG charts, Greeks, a six-lesson Options 101): [open it on Onyx](https://onyx.testnets.gno.land/r/g104l2lqxm5t8r57wswljhy9dzy3qw76em7l6e4j/lastcall/v3). The web app is a second face on the same chain state.

## Why

I study financial engineering, and options are the instrument my classmates fear most. Textbooks give you formulas; nobody gives you a place to feel what theta does to your bet overnight. Last Call is the trading floor I wished I had: you learn by trading, with real (testnet) money, and you can check every number yourself.

## How it works

```mermaid
flowchart LR
  K[Keeper] -- "Tick(reveal) every 80 blocks" --> R[(r/lastcall)]
  U[Trader + Adena] -- "Buy / Sell / Claim" --> R
  R -- "imports" --> P[p/optmath]
  R -- "Render" --> W[gnoweb pages]
  V[verify.ts] -- "History(), Anchor()" --> R
```

- **ALE and the hash chain.** Offline, the keeper draws a secret 32-byte seed and hashes it 20,000 times. Only the last hash, the **anchor**, is in the realm. Each bell must reveal the preimage of the previous value; the realm checks `sha256(reveal) == lastReveal`. So the whole price path is fixed before the first trade.
- **Price step.** `u` comes from `sha256(reveal ‖ "ALE")`, `z = N⁻¹(u)`, and `S ← S·exp(−σ²/2 + σz)` with σ = 2% per tick. The price is stored as integer micro-ALE.
- **Last call.** Trading closes at the bell height and `Tick` is only accepted from that height. No trade can share a block with knowledge of the next price.
- **Three bets.** Call spreads ("ALE goes up"), put spreads ("goes down") and butterflies ("stays calm": long the lower call spread, short the upper one, so it pays most if ALE ends at the center). A butterfly has negative vega: it is a bet against volatility, and the volatility desk in the Pit shows how much ALE really moved compared with what the house charges.
- **Pricing.** With r = 0 and a known σ, Black-Scholes is the *exact* fair value. The house asks at σ·1.1 and bids at σ·0.9, plus 0.01 point. That spread is its only edge. A spread's vega can turn negative deep in the money, so the ask takes the higher of the two values and the bid the lower.
- **Capped products, full collateral.** Only vertical spreads are sold, so every contract has a known max payout. It is reserved in the vault at purchase; a buy that would break `vault ≥ reserved` is refused.
- **Settlement.** At expiry the realm fixes the payout per contract; what is owed stays reserved until you `Claim`.
- **Be the house.** `Deposit` mints house shares at the current share value; `Withdraw` burns them. A share is worth the house's equity divided by all shares, where equity is the vault minus everything owed, open bets counted at their fair Black-Scholes value. Withdrawals are paid only from free liquidity, so they can never touch the reserve that guarantees traders' max payouts, and share flows are refused after last call while any bet is open. Shareholders earn the spread and pay when traders win: the House page shows the house's delta, so you can see the risk you are taking.
- **Winding down.** The admin can `Retire` the bar: no new bets, deposits or listings, while every open bet still trades back, settles and pays, and shareholders withdraw as bets expire. That is how a version is closed and its capital recovered before the next one.
- **Keeper failure.** If the bell does not ring for 72 ticks (~6 h), anyone can call `Abandon` and every open position gets its premium back.

## Why you can trust it

- **Invariants, checked after every operation in the tests**, including a 200-tick randomized simulation: see [docs/INVARIANTS.md](docs/INVARIANTS.md).
- **Determinism.** Floats only appear inside pure pricing functions; Gno's `float64` is software-emulated, so every validator gets the same bits. Balances, reserves and stored prices are `int64`, and every rounding favors the vault.
- **Reference values.** The pricing tests reproduce values computed independently with scipy ([tools/refvec.py](tools/refvec.py)).
- **Payments only from direct calls.** `Buy` and `Fund` require `IsUserCall()`, so a script or another realm cannot make the realm believe it was paid.

## Threat model (honest)

- **The operator knows the future.** Whoever holds the seed knows every price. The admin and keeper addresses are refused at the bar, but that is a courtesy: the operator could trade from another address. This is a testnet simulator; a real-money version needs a beacon nobody controls (drand, or a multi-party commit-reveal).
- **Nobody can change the future**, the operator included.
- **Keeper liveness.** The keeper runs hourly on GitHub Actions. If it dies, `Abandon` refunds everyone.
- **The admin can only pause or retire new buys.** Sell, Claim, Withdraw and Abandon always work; no function lets the admin take the vault's money.
- **Shareholders can lose.** The house is short every bet it sells; if ALE runs, traders win and share value falls.

More in [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).

## For builders: `p/optmath`

A dependency-free Black-Scholes package any realm can import.

```go
import "gno.land/p/<admin>/optmath/v1"

price := optmath.Call(100, 105, 0.02, 12)            // 1.0067624341
g := optmath.CallGreeks(100, 105, 0.02, 12)           // Delta 0.2516, Gamma, Vega, Theta
spread := optmath.CallSpread(100, 100, 120, 0.02, 12) // 2.7533628165
iv, ok := optmath.ImpliedVol(true, 1.5871562817, 100, 105, 12) // 0.025, true
z := optmath.ZFromHash(sha256.Sum256(seed))           // a normal draw from a hash
```

Also: `Put`, `PutGreeks`, `PutSpread`, `SpreadGreeks`, `D1D2`, `NormCDF`, `NormPDF`, `NormInv`, `UniformFromHash`, `GBMStep`. Formulas are documented in [p/optmath/doc.gno](p/optmath/doc.gno).

## Repository

| Path | What |
|---|---|
| `p/optmath/` | Pricing package and its tests |
| `r/lastcall/` | The market realm: trading, ticks, vault, pages, tests |
| `web/` | Static web app: reads the realm over RPC (`vm/qeval`), signs with Adena, checks the hash chain in the browser |
| `keeper/` | Keeper, Barnaby demo bot and verifier (Node 22, no dependencies) |
| `scripts/` | `build.sh`, `deploy.sh`, `gen_chain.ts`, `smoke.sh` |
| `tools/refvec.py` | Regenerates the reference values with scipy |
| `docs/` | Architecture, invariants, threat model |

### Run it locally

```bash
gno test ./p/... ./r/...
```
```bash
gnodev local -empty-blocks ./p/optmath ./r/lastcall
```

Then open http://localhost:8888/r/lastcall/lastcall/v3. For the web app, serve `web/` with any static server (`python3 -m http.server -d web`); add `?rpc=http://127.0.0.1:26657&chain=dev&realm=gno.land/r/lastcall/lastcall/v3` to point it at gnodev. To run the keeper locally, see `scripts/build.sh` (it injects the addresses and anchor) and `keeper/src/keeper.ts` (environment variables at the top).

### Deploy

`scripts/gen_chain.ts` creates the seed (written to the gitignored `secrets/`, only the anchor is printed), `scripts/deploy.sh` publishes the package then the realm and deposits the opening capital for house shares, and `.github/workflows/keeper.yml` keeps the bell ringing. The keeper simulates each transaction and pays only for the gas it uses.

A new version starts deeper in the same hash chain: `node scripts/anchor_at.ts 2000` prints `chain[2000]`, which becomes the new anchor, and the keeper runs with `CHAIN_OFFSET=2000`. Reveals published by an older version are hashes of later links, so they say nothing about the new version's future, as long as the older one stopped before reaching that depth. v1 (offset 0) and v2 (offset 1000) were retired this way; v3 (offset 2000) adds the butterfly and the volatility desk.

## Barnaby

Barnaby is a demo bot that places a few small random trades after each bell so the pit never looks empty. He uses his own key, does not know the seed, and is labeled "🤖 Barnaby (demo bot)" everywhere. He is not counted as a user.

## Roadmap

- A real-asset mode behind a `PriceFeed` interface, for mainnet.
- Agent trading through gnomcp: read the pit with `gno_render`, price with the published formulas, trade with `gno_call`.
- More products: butterflies, digital options.

## Credits

Built by Julie for the Gnome Tavern Hackathon, with [Claude Code](https://claude.com/claude-code) as a pair programmer. Uses `p/nt/avl`, `p/nt/mux`, `p/nt/ufmt` and `p/moul/txlink`. Licensed under Apache-2.0.
