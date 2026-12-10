# Threat model

Last Call is a testnet simulator. This page says plainly what it protects and what it does not.

| Threat | Status | Why |
|---|---|---|
| The operator changes future prices | **Prevented** | The anchor fixes the whole path at deploy; every reveal is checked on-chain. |
| Someone trades on the next price before it is public | **Prevented** | "Last call": no trade from the bell height until the tick lands, and the tick cannot land earlier. |
| The house cannot pay | **Prevented** | Only capped spreads; each contract's max payout is reserved at purchase; every `Buy`, `Sell` and `Claim` ends with `vault ≥ reserved`. |
| A script or realm fakes a payment | **Prevented** | `Buy` and `Fund` accept coins only from a direct user call (`IsUserCall()`). |
| Funds locked or taken by the admin | **Prevented** | The admin can only pause or retire new buys. Sell, Claim, Withdraw and Abandon always work, and no function sends vault money to the admin. |
| A shareholder withdraws the traders' collateral | **Prevented** | Withdrawals are capped at free liquidity (`vault − reserved`) and I1 is asserted after each one. |
| Share flows on a known next price | **Prevented** | Deposits and withdrawals are refused after last call while any open bet depends on the next price. |
| Shareholders lose money | **By design** | The house is short every bet it sells. The House page shows its delta and cash flows. |
| The operator times deposits with knowledge of the future | **Not prevented** | Same root cause as below. Play money only. |
| The keeper disappears | **Mitigated** | After 72 missed bells (~6 h), anyone calls `Abandon`; every open position is refunded its premium. |
| Rounding drains the vault | **Prevented** | Asks round up, bids and payouts round down. |
| Hostile text in gnoweb pages | **Prevented** | The only free inputs are URL parts: addresses are validated, query numbers parsed and clamped, nothing is echoed raw. |
| **The operator trades with knowledge of the future** | **Not prevented** | Whoever holds the seed knows every price. The admin and keeper addresses are refused, but the operator could use another address. Acceptable for play money; a real-money version needs a beacon nobody controls (drand, or commit-reveal across several parties). |
| The seed leaks | **Not prevented** | Anyone with the seed knows the future. It lives only in a GitHub Actions secret and an offline copy. |
| A different chain length or seed by mistake | **Detected** | The keeper checks `sha256(reveal) == LastReveal()` before sending, and the realm rejects anything else. |
