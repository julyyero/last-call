# Architecture

```mermaid
flowchart TB
  subgraph Off-chain
    S[(secret seed)] --> C[hash chain r0..rN]
    C -- "anchor r0, at deploy" --> A
    K[keeper.ts] -- "Tick(r_i)" --> A
    B[Barnaby bot] -- "Buy / Claim" --> A
    V[verify.ts] -- "Anchor(), History()" --> A
  end
  subgraph "gno.land/r/<admin>/lastcall/v2"
    A[trade.gno / tick.gno] --> ST[(state: series, positions, vault, history)]
    ST --> RD[render.gno, pages*.gno, charts.gno]
  end
  A -- "prices" --> P["gno.land/p/<admin>/optmath/v1"]
  RD -- "markdown + SVG" --> G[gnoweb]
  U[Trader with Adena] -- "txlink: Buy / Sell / Claim" --> A
```

## Files

| File | Role |
|---|---|
| `params.gno` | Every constant, the anchor and the admin, keeper and bot addresses |
| `types.gno` | `Series`, `Position`, `TraderStats`, `TickRecord` |
| `state.gno` | Package state (avl trees), `init`, small accessors |
| `market.gno` | Listing policy, strike grid, quotes, settlement payout |
| `vault.gno` | Vault balance, the solvency check, the single payment helper |
| `trade.gno` | `Buy`, `Sell`, `Fund`, `SetPaused` and their guards |
| `tick.gno` | `Tick`, settlement, `Abandon`, `Claim` |
| `getters.gno` | Read-only API for keepers, bots, verifiers and other realms |
| `render.gno`, `pages.gno`, `pages_more.gno`, `charts.gno` | The gnoweb UI |

## A bell, step by step

1. At `nextTickHeight`, `Buy` and `Sell` start refusing ("last call has passed").
2. The keeper sends `Tick(r_i)`. The realm checks `sha256(r_i) == lastReveal`.
3. `u = UniformFromHash(sha256(r_i ‖ "ALE"))`, `z = N⁻¹(u)`, `S ← round(S·exp(−σ²/2 + σz))` in micro-ALE.
4. Series expiring now are settled: `PayoutPer = floor(intrinsic × pointValue)`; the unused part of their reserve is released.
5. New series are listed (every 3 ticks for +12, every 12 ticks for +36), and trading reopens for 80 blocks.

## Storage choices

- Everything that grows over time is an avl tree keyed by a zero-padded tick (`history`, `byExpiry`), so a tick only touches the series that expire at that tick: its gas does not grow with the age of the market.
- Positions are keyed `"<address>/<seriesID>"`, with a per-trader index for portfolio pages.
- Quotes are not stored: they depend only on the price and the tick, so they are recomputed (they stay constant between bells).

## Gas, measured on gnodev

| Operation | Gas used |
|---|---|
| `Fund` | ~3.5 M |
| `Buy` | ~15 M |
| `Claim` (2 positions) | ~10 M |

Render queries are capped at 3 billion gas; the heaviest page prices a few dozen series.
