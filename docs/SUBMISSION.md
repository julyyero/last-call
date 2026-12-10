# DoraHacks submission (paste-ready)

**Name:** Last Call

**Vision (one line):** An options trading pit inside the Gnome Tavern: Black-Scholes pricing in pure Gno, a market whose future is sealed by a hash chain, playable from a web app or straight from gnoweb.

**Description:**

Last Call is an options pit that lives entirely in one Gno realm. You bet on ALE, a simulated asset, with capped call spreads, put spreads and butterflies: pick "ALE goes up", "goes down" or "stays calm", sign once with Adena, and watch your position in a portfolio page with live P&L and Greeks. Or take the other side: deposit GNOT for house shares, earn the spread on every bet and carry the risk when traders win. Try it with faucet GNOT: [https://julyyero.github.io/last-call/](https://julyyero.github.io/last-call/).

What is technically interesting: a reusable Black-Scholes package (`p/optmath`, tested against scipy) running on Gno's deterministic floats; a price path committed by a hash chain before the first trade and checked at every tick; a "last call" that closes trading before each reveal, so nobody can trade on the next price; a vault that reserves every position's max payout, with invariants checked after every operation in a 200-tick randomized test; house shares valued by marking every open bet to Black-Scholes, with withdrawals that can never touch the traders' collateral; a volatility desk comparing realized and priced volatility; a web app with no backend that reads the realm over RPC, signs with Adena and rechecks the hash chain in your browser; and a complete second UI rendered by the realm itself in gnoweb, with SVG charts and a what-if payoff explorer.

Honest trust model: the operator knows the future price path, so this is a testnet learning tool, not a real-money market.

Next: a real-asset mode behind an oracle interface, and agent trading through gnomcp.

**Links:**
- Play: https://julyyero.github.io/last-call/
- GitHub: https://github.com/julyyero/last-call
- Realm (Onyx): [https://onyx.testnets.gno.land/r/g104l2lqxm5t8r57wswljhy9dzy3qw76em7l6e4j/lastcall/v3](https://onyx.testnets.gno.land/r/g104l2lqxm5t8r57wswljhy9dzy3qw76em7l6e4j/lastcall/v3)
- Package: [https://onyx.testnets.gno.land/p/g104l2lqxm5t8r57wswljhy9dzy3qw76em7l6e4j/optmath/v1](https://onyx.testnets.gno.land/p/g104l2lqxm5t8r57wswljhy9dzy3qw76em7l6e4j/optmath/v1)
- Demo video: https://youtu.be/uEFU15V9rPo
- X thread: [link]

**Tags:** DeFi, Smart Contracts

**Track:** Default Track
