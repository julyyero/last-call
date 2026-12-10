# Invariants

| # | Invariant | Enforced in code | Tested |
|---|---|---|---|
| I1 | `vaultBalance ≥ totalReserved` | `assertSolvent()` at the end of `Buy`, `Sell`, `Claim`, `Deposit`, `Withdraw` (r/lastcall/vault.gno) | `checkInvariants` after every step of every scenario; `TestBuy_RejectsWhenHouseIsFull` |
| I2 | `totalReserved` = Σ open qty × max payout (unsettled or refundable series) + Σ unclaimed qty × payout (settled series) | maintained by `Buy`, `Sell`, `settleExpiring`, `Claim` | recomputed from scratch by `checkInvariants` (r/lastcall/helpers_test.gno) |
| I3 | Σ positions' qty per series = `series.OpenQty` | `Buy`, `Sell`, `Claim` update both together | `checkInvariants` |
| I4 | `0 ≤ bid < ask ≤ max payout` for every tradable series | `quote()` clamps and rounds in the vault's favor (r/lastcall/market.gno) | `checkInvariants`, `TestQuote_MatchesHouseTable` |
| I6 | Σ shares of every holder = `totalShares` | `Deposit` and `Withdraw` update both together (r/lastcall/house.gno) | `checkInvariants` |
| I7 | A withdrawal never touches the reserve: it pays at most `vaultBalance − totalReserved`, and I1 is asserted after it | `Withdraw` | `TestWithdraw_NeverTouchesTheReserve` |
| I8 | Shares change hands only at a fair mark: while the bar is open, or when no open bet depends on the next price | `requireFairMark()` in `Deposit` and `Withdraw` | `TestWithdraw_AfterLastCallOnlyWithoutOpenRisk` |
| I5 | The price only changes in `Tick`; the tick index only increases; each reveal is used once | `Tick` checks `sha256(reveal) == lastReveal`, then replaces it (r/lastcall/tick.gno) | `TestTick_RejectsWrongOrReusedReveal`, `TestTick_ReproducesTheReferencePath` |

`TestSimulation_InvariantsHoldFor200Ticks` runs 200 bells with pseudo-random buys, sells and claims from three traders and checks I1–I4, plus `vault = start + premiums − payouts`, after every operation.
