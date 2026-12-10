import { CONFIG, qjson, qeval, status, blockTime, marketQuery, traderQuery, crowdQuery, historyQuery, wallet } from "./chain.js";

const $ = (s, el = document) => el.querySelector(s);
const app = $("#app");
const TICK_BLOCKS = 80; // the realm's tickBlocks
const MAX_QTY = 50; // the realm's maxQtyPerTx

// ---------- formatting

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const gnot = (u, d = 3) => (u / 1e6).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const px = (micro) => (micro / 1e6).toFixed(2);
const pct = (p) => `${Math.round(p / 100)}%`;
const short = (a) => `${a.slice(0, 7)}…${a.slice(-4)}`;
const kind = (s) => (s.f ? "calm" : s.c ? "up" : "down");
const KIND = { up: "Goes up", down: "Goes down", calm: "Stays calm" };
const width = (s) => (s.c || s.f ? s.l - s.k : s.k - s.l);
const maxPay = (s) => width(s) * CONFIG.pointValue;

function payout(s, S) {
  const w = width(s);
  if (s.f) return Math.max(w - Math.abs(S - s.k), 0) * CONFIG.pointValue;
  if (s.c) return Math.min(Math.max(S - s.k, 0), w) * CONFIG.pointValue;
  return Math.min(Math.max(s.k - S, 0), w) * CONFIG.pointValue;
}

function sentence(s) {
  const w = width(s);
  if (s.f) return `Ale ends near ${s.k} at bell ${s.exp}. Pays the most at exactly ${s.k}, nothing below ${s.k - w} or above ${s.k + w}.`;
  if (s.c) return `Ale ends above ${s.k} at bell ${s.exp}. Pays more the higher it goes, up to ${s.l}.`;
  return `Ale ends below ${s.k} at bell ${s.exp}. Pays more the lower it goes, down to ${s.l}.`;
}
const range = (s) => (s.f ? `${s.k - width(s)} to ${s.k + width(s)}` : s.c ? `above ${s.k}` : `below ${s.k}`);

// ---------- state

const state = { m: null, height: 0, fetchedAt: 0, bs: CONFIG.blockSeconds };

async function loadMarket() {
  const [m, st] = await Promise.all([qjson(marketQuery(96)), status()]);
  m.series.sort((a, b) => a.exp - b.exp || a.k - b.k);
  state.m = m;
  state.height = st.height;
  state.fetchedAt = Date.now();
  return m;
}

async function measureBlockTime() {
  try {
    const h = state.height - 600;
    const t0 = await blockTime(h);
    const t1 = await blockTime(state.height);
    const bs = (t1 - t0) / 600 / 1000;
    if (bs > 0.5 && bs < 30) state.bs = bs;
  } catch { /* keep the fallback */ }
}

/** Milliseconds until the next bell may ring (negative when it is late). */
function msToBell() {
  const m = state.m;
  return (m.next - state.height) * state.bs * 1000 - (Date.now() - state.fetchedAt);
}
function msToExpiry(exp) {
  return Math.max(msToBell(), 0) + (exp - state.m.tick - 1) * TICK_BLOCKS * state.bs * 1000;
}
function clock(ms) {
  if (ms <= 0) return "any moment";
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}:${String(r).padStart(2, "0")}`;
}
function bellLabel() {
  const ms = msToBell();
  if (ms > 0) return `Next bell in <span data-clock="bell">${clock(ms)}</span>`;
  if (ms > -15 * 60 * 1000) return `Bell ringing <span data-clock="bell">any moment</span>`;
  return `<span class="warn">Bell is late, the keeper will catch up</span>`;
}

setInterval(() => {
  if (!state.m) return;
  document.querySelectorAll("[data-clock]").forEach((el) => {
    const k = el.dataset.clock;
    el.textContent = clock(k === "bell" ? msToBell() : msToExpiry(Number(k)));
  });
}, 1000);

// ---------- toast and actions

let toastTimer;
function toast(msg, bad = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "show" + (bad ? " bad" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = bad ? "bad" : ""), bad ? 7000 : 4000);
}

async function act(btn, label, fn) {
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Sign in your wallet…";
  try {
    await fn();
    toast(label);
    setTimeout(route, 2500);
  } catch (e) {
    toast(e.message || String(e), true);
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

function paintConnect() {
  const b = $("#connect");
  b.textContent = wallet.address ? short(wallet.address) : "Connect";
}
$("#connect").addEventListener("click", async () => {
  if (wallet.address) { location.hash = "#/me"; return; }
  try { await wallet.connect(); paintConnect(); route(); } catch (e) { toast(e.message, true); }
});

// ---------- charts

function heroChart(m, fly) {
  const pts = [[0, 100], ...m.hist.map((h) => [h[0], h[2] / 1e6])];
  const W = 600, H = 240, padR = 44;
  let lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
  if (fly) { lo = Math.min(lo, fly.k - 2 * width(fly)); hi = Math.max(hi, fly.k + 2 * width(fly)); }
  const pad = Math.max((hi - lo) * 0.12, 0.5);
  lo -= pad; hi += pad;
  const t0 = pts[0][0], t1 = Math.max(pts[pts.length - 1][0], t0 + 1);
  const x = (t) => ((t - t0) / (t1 - t0)) * (W - padR);
  const y = (v) => H - ((v - lo) / (hi - lo)) * H;
  let band = "";
  if (fly) {
    const w = width(fly);
    band = `<rect x="0" y="${y(fly.k + w)}" width="${W - padR}" height="${y(fly.k - w) - y(fly.k + w)}" fill="#e8ff3a"/>
      <text x="6" y="${y(fly.k + w) + 16}" font-family="Inter" font-weight="600" font-size="12" fill="#111">CALM ZONE ${fly.k - w}–${fly.k + w}</text>`;
  }
  const line = pts.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  const ticks = [hi - pad, (hi + lo) / 2, lo + pad].map((v) =>
    `<text x="${W - 2}" y="${y(v) + 4}" text-anchor="end" font-family="Inter" font-weight="600" font-size="13" fill="#1a2bd6">${v.toFixed(1)}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Ale price at every bell">
    ${band}<polyline points="${line}" fill="none" stroke="#1a2bd6" stroke-width="6" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    <rect x="${x(last[0]) - 7}" y="${y(last[1]) - 7}" width="14" height="14" fill="#1a2bd6"/>${ticks}</svg>`;
}

function payoffChart(s, S, ask) {
  const w = width(s);
  const lo = (s.f ? s.k - 2 * w : Math.min(s.k, s.l) - 1.5 * w);
  const hi = (s.f ? s.k + 2 * w : Math.max(s.k, s.l) + 1.5 * w);
  const a = Math.min(lo, S - 1), b = Math.max(hi, S + 1);
  const W = 520, H = 360, top = 30, bottom = 40;
  const maxP = maxPay(s) - ask, minP = -ask;
  const x = (v) => ((v - a) / (b - a)) * W;
  const y = (p) => top + ((maxP - p) / (maxP - minP)) * (H - top - bottom);
  const n = 240, pts = [];
  for (let i = 0; i <= n; i++) { const v = a + ((b - a) * i) / n; pts.push([v, payout(s, v) - ask]); }
  const curve = pts.map(([v, p]) => `${x(v).toFixed(1)},${y(p).toFixed(1)}`).join(" ");
  const area = `${x(a)},${y(0)} ${curve} ${x(b)},${y(0)}`;
  const be = s.f ? [s.k - w + ask / CONFIG.pointValue, s.k + w - ask / CONFIG.pointValue] : [s.c ? s.k + ask / CONFIG.pointValue : s.k - ask / CONFIG.pointValue];
  const lbl = (v, txt, yy, anchor = "middle", dx = 0) => `<text x="${x(v) + dx}" y="${yy}" text-anchor="${anchor}" font-family="Inter" font-weight="600" font-size="13" fill="#f3eee3">${txt}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Profit or loss of one ticket at expiry, by ale price">
    <defs><clipPath id="win"><rect x="0" y="0" width="${W}" height="${y(0)}"/></clipPath><clipPath id="lose"><rect x="0" y="${y(0)}" width="${W}" height="${H}"/></clipPath>
    <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="8" fill="#f3eee3" opacity=".35"/></pattern></defs>
    <polygon points="${area}" fill="#e8ff3a" clip-path="url(#win)"/>
    <polygon points="${area}" fill="url(#hatch)" clip-path="url(#lose)"/>
    <line x1="0" y1="${y(0)}" x2="${W}" y2="${y(0)}" stroke="#f3eee3" stroke-width="2"/>
    <rect x="${x(S) - 4}" y="0" width="8" height="${H - bottom + 8}" fill="#3a4bff"/>
    <text x="${x(S) > W - 110 ? x(S) - 10 : x(S) + 10}" y="16" text-anchor="${x(S) > W - 110 ? "end" : "start"}" font-family="Inter" font-weight="600" font-size="13" fill="#f3eee3">NOW ${S.toFixed(2)}</text>
    ${be.length === 2
      ? lbl(be[0], `break-even ${be[0].toFixed(1)}`, H - 6, "end", 4) + lbl(be[1], `${be[1].toFixed(1)}`, H - 6, "start", -4)
      : lbl(be[0], `break-even ${be[0].toFixed(1)}`, H - 6)}
    <text x="${x(S) < W / 2 ? W - 4 : 4}" y="${y(maxP) - 8}" text-anchor="${x(S) < W / 2 ? "end" : "start"}" font-family="Archivo Black" font-size="15" fill="#e8ff3a">+${gnot(maxP)} GNOT</text>
    <text x="${W - 4}" y="${y(minP) + 18}" text-anchor="end" font-family="Archivo Black" font-size="15" fill="#f3eee3">−${gnot(ask)} GNOT</text>
  </svg>`;
}

// ---------- pages

function featured(m) {
  const exps = [...new Set(m.series.map((s) => s.exp))];
  for (const e of exps) {
    const at = m.series.filter((s) => s.exp === e);
    const up = at.filter((s) => s.c).sort((a, b) => a.k - b.k)[0];
    const down = at.filter((s) => !s.c && !s.f).sort((a, b) => b.k - a.k)[0];
    const calm = at.find((s) => s.f);
    if (up && down && calm) return { up, down, calm };
  }
  return null;
}

function betCard(s) {
  const k = kind(s);
  return `<a class="bet k-${k}" href="#/bet/${encodeURIComponent(s.id)}">
    <h3>${KIND[k].toUpperCase().replace(" ", "<br>")}</h3>
    <div class="say">Ale ends ${range(s)} at bell ${s.exp}, in <span data-clock="${s.exp}">${clock(msToExpiry(s.exp))}</span>.</div>
    <div class="nums"><div><b>${gnot(s.ask)}</b><span>Cost</span></div><div><b>${gnot(maxPay(s), 2)}</b><span>Wins up to</span></div><div><b>${pct(s.p)}</b><span>Chance</span></div></div>
    <div class="go">Place this bet →</div></a>`;
}

function homePage() {
  const m = state.m;
  const f = featured(m);
  const prev = m.hist.length > 1 ? m.hist[m.hist.length - 2][2] : 100e6;
  const chg = ((m.px - prev) / prev) * 100;
  const byExp = {};
  m.series.forEach((s) => (byExp[s.exp] ??= []).push(s));
  const closed = m.flags[0] === "1" || m.flags[1] === "1" || m.flags[2] === "1";
  return `<div class="wrap">
    <div class="hero">
      <div><div class="kicker">Ale · bell ${m.tick}</div><div class="price mono">${px(m.px)}</div></div>
      ${heroChart(m, f?.calm)}
    </div>
    <div class="strip"><span class="${chg < 0 ? "dn" : "up"}">${chg >= 0 ? "+" : "−"}${Math.abs(chg).toFixed(2)}% since last bell</span><span>${bellLabel()}</span><span>Vault ${gnot(m.vault, 1)} GNOT</span><a href="#/verify">Price path sealed ✓</a></div>
    ${closed ? `<div class="empty" style="margin-top:20px">The bar is closed for new bets. Selling and claiming still work.</div>` : ""}
    ${f ? `<div class="bets">${betCard(f.up)}${betCard(f.down)}${betCard(f.calm)}</div>` : `<div class="empty" style="margin-top:28px">No bets are open right now. New ones list at the next bell.</div>`}

    <section class="sec"><h2>How it works</h2>
      <div class="steps">
        <div><b>1</b>Ale has a price. Every few minutes a bell rings and the price moves. Nobody can steer it: the whole path was sealed on-chain before the first bell.</div>
        <div><b>2</b>Pick a side: up, down, or calm. You pay a small price now. The odds come from the same math banks use for options (Black-Scholes).</div>
        <div><b>3</b>At the bell you picked, if ale ended where you said, you win up to ${gnot(CONFIG.pointValue * 5, 2)} GNOT per ticket. Sell early any time the bar is open.</div>
      </div>
    </section>

    <section class="sec"><h2>Tonight's menu</h2>
      ${Object.entries(byExp).map(([e, list]) => `<div class="exp-h">Bell ${e} <span style="font:500 14px var(--sans)">· in <span data-clock="${e}">${clock(msToExpiry(Number(e)))}</span></span></div>
      <table class="tbl"><thead><tr><th>Bet</th><th>Ale ends</th><th class="r">Cost</th><th class="r hide-sm">Sell-back</th><th class="r">Chance it pays</th><th class="r hide-sm">Chance of profit</th></tr></thead><tbody>
      ${list.map((s) => `<tr class="click" data-href="#/bet/${encodeURIComponent(s.id)}"><td><span class="tag t-${kind(s)}">${KIND[kind(s)].toUpperCase()}</span></td><td>${range(s)}</td><td class="r">${gnot(s.ask)}</td><td class="r hide-sm">${gnot(s.bid)}</td><td class="r">${pct(s.p)}</td><td class="r hide-sm">${pct(s.pp)}</td></tr>`).join("")}
      </tbody></table>`).join("")}
    </section>

    <section class="sec"><h2>Or be the house</h2>
      <div class="split"><p>Every bet is paid from one vault. Deposit GNOT, get shares, and earn the edge the house keeps on every ticket. Withdraw whenever the money is not tied up in open bets.</p>
      <div><a class="btn btn-blue btn-big" href="#/house">Open the house →</a></div></div>
    </section>
  </div>`;
}

function betPage(id) {
  const m = state.m;
  const s = m.series.find((x) => x.id === id);
  if (!s) return `<div class="stage"><div class="wrap"><a class="back" href="#/">← All bets</a><div class="bet-title" style="margin-top:20px">CLOSED</div><p class="say">This bet has expired or does not exist. Settled tickets are paid from your portfolio.</p><a class="btn btn-yellow" href="#/me">Open portfolio</a></div></div>`;
  const S = m.px / 1e6;
  const k = kind(s);
  const title = KIND[k].toUpperCase().replace(" ", "<br>");
  return `<div class="stage"><div class="wrap">
    <a class="back" href="#/">← All bets</a>
    <div class="bet-grid">
      <div>
        <h1 class="bet-title">${title}</h1>
        <p class="say">${sentence(s)} That is bell ${s.exp}, in <span data-clock="${s.exp}">${clock(msToExpiry(s.exp))}</span>.</p>
        <div class="facts"><div>Cost<b>${gnot(s.ask)}</b></div><div>Wins up to<b>${gnot(maxPay(s), 2)}</b></div><div>Chance it pays<b>${pct(s.p)}</b></div></div>
        <div class="qty"><button data-q="-1" aria-label="One less">−</button><input id="q" type="number" min="1" max="${MAX_QTY}" value="1" aria-label="Tickets"><button data-q="1" aria-label="One more">+</button><span class="tot" id="tot"></span></div>
        <button class="btn btn-yellow btn-big" id="buy">Buy 1 ticket</button>
        <p class="note">Price ${gnot(s.ask)} GNOT, sell-back ${gnot(s.bid)} GNOT. Chance of ending in profit ${pct(s.pp)}. Your wallet sends a little extra in case the price moves; the change comes back in the same transaction.</p>
        <div id="held"></div>
      </div>
      <div class="payoff">${payoffChart(s, S, s.ask)}<p class="note">Yellow: you win. Hatched: you lose your ticket. Blue: ale right now. One ticket, at bell ${s.exp}.</p></div>
    </div></div></div>`;
}

function wireBet(id) {
  const s = state.m.series.find((x) => x.id === id);
  if (!s) return;
  const q = $("#q"), tot = $("#tot"), buy = $("#buy");
  const n = () => Math.min(MAX_QTY, Math.max(1, Math.round(Number(q.value) || 1)));
  const paint = () => { const k = n(); tot.textContent = `${gnot(s.ask * k)} GNOT now, up to ${gnot(maxPay(s) * k, 2)} back`; buy.textContent = `Buy ${k} ticket${k > 1 ? "s" : ""}`; };
  document.querySelectorAll("[data-q]").forEach((b) => b.addEventListener("click", () => { q.value = n() + Number(b.dataset.q); q.value = n(); paint(); }));
  q.addEventListener("input", paint);
  paint();
  buy.addEventListener("click", () => {
    const k = n();
    const maxCost = Math.ceil(s.ask * k * 1.03);
    act(buy, `Bought ${k} × ${KIND[kind(s)].toLowerCase()}. Good luck.`, () => wallet.call("Buy", [s.id, k, maxCost], maxCost));
  });
  if (wallet.address) {
    qjson(traderQuery(wallet.address)).then((t) => {
      const p = t.pos.find((x) => x.id === id);
      if (!p) return;
      $("#held").innerHTML = `<div class="held"><b>You hold ${p.q} ticket${p.q > 1 ? "s" : ""}</b>, paid ${gnot(p.cost)} GNOT. Sell back now for ${gnot(s.bid * p.q)} GNOT.
        <div class="row" style="margin-top:10px"><button class="btn btn-ink" id="sell">Sell all ${p.q}</button></div></div>`;
      $("#sell").addEventListener("click", (e) => act(e.target, "Sold.", () => wallet.call("Sell", [s.id, p.q, Math.floor(s.bid * p.q * 0.97)])));
    }).catch(() => {});
  }
}

async function housePage() {
  const m = state.m;
  const [crowd, me] = await Promise.all([qjson(crowdQuery()), wallet.address ? qjson(traderQuery(wallet.address)) : null]);
  const price = m.shares ? m.eq / m.shares : 1;
  const earned = m.pin - m.pout;
  const flows = m.hist.map((h, i) => (i ? (h[3] - m.hist[i - 1][3]) : h[3])).slice(-40);
  while (flows.length < 40) flows.unshift(0);
  const top = Math.max(...flows, 1);
  const free = m.vault - m.res;
  const holders = crowd.holders.sort((a, b) => b[1] - a[1]);
  return `<div class="house"><div class="wrap">
    <div class="kicker">Be the house</div>
    <div class="big3">
      <div>Vault, GNOT<b class="mono">${gnot(m.vault, 1)}</b></div>
      <div>One share is worth<b class="mono">${price.toFixed(3)}</b></div>
      <div class="y">Premiums kept, GNOT<b class="mono">${earned >= 0 ? "+" : "−"}${gnot(Math.abs(earned), 2)}</b></div>
    </div>
    <div class="bars" aria-label="Premiums taken at each recent bell">${flows.map((v) => `<i style="height:${Math.max(2, (v / top) * 100)}%"></i>`).join("")}</div>
    <div style="font-size:12px;text-transform:uppercase;letter-spacing:.06em;font-weight:600">Premiums taken at each of the last 40 bells</div>

    <div class="split sec">
      <div>
        <h2 style="font:400 40px/1 var(--ab);margin:0 0 14px">Deposit</h2>
        <p>Your GNOT joins the vault and you get shares at today's price. When bettors lose, shares gain. When they win, shares pay them.</p>
        <div class="row"><input id="dep" type="number" min="1" step="1" value="10" aria-label="GNOT to deposit"><button class="btn btn-yellow" id="deposit">Deposit GNOT</button></div>
        ${me ? `<h2 style="font:400 40px/1 var(--ab);margin:34px 0 14px">Your stake</h2>
          <p>You own <b>${gnot(me.shares, 2)}</b> shares, worth about <b>${gnot(me.shares * price, 2)} GNOT</b>.</p>
          ${me.shares ? `<div class="row"><button class="btn" id="wd" data-n="${me.shares}">Withdraw all</button></div>` : ""}` : `<p style="margin-top:20px"><a href="#" id="conn2" style="color:var(--yellow)">Connect your wallet</a> to see your stake.</p>`}
      </div>
      <div>
        <h2 style="font:400 40px/1 var(--ab);margin:0 0 14px">Shareholders</h2>
        <table class="tbl"><thead><tr><th>Who</th><th class="r">Shares</th><th class="r">Owns</th></tr></thead><tbody>
        ${holders.map(([a, n]) => `<tr><td>${esc(short(a))}${a === wallet.address ? " (you)" : ""}</td><td class="r">${gnot(n, 2)}</td><td class="r">${((n / m.shares) * 100).toFixed(1)}%</td></tr>`).join("")}
        </tbody></table>
        <p style="margin-top:20px;font-size:14px">Locked for open bets: ${gnot(m.res, 2)} GNOT. Free to withdraw: ${gnot(Math.max(free, 0), 2)} GNOT. Withdrawals wait while the bell is late, so nobody can leave with knowledge of a stale price.</p>
      </div>
    </div>
  </div></div>`;
}

function wireHouse() {
  $("#deposit")?.addEventListener("click", (e) => {
    const g = Math.round(Number($("#dep").value) * 1e6);
    if (!(g > 0)) { toast("Enter an amount of GNOT", true); return; }
    act(e.target, `Deposited ${gnot(g, 2)} GNOT. Welcome to the house.`, () => wallet.call("Deposit", [], g, 80_000_000));
  });
  $("#wd")?.addEventListener("click", (e) => act(e.target, "Withdrawn.", () => wallet.call("Withdraw", [e.target.dataset.n], 0, 80_000_000)));
  $("#conn2")?.addEventListener("click", async (e) => { e.preventDefault(); try { await wallet.connect(); paintConnect(); route(); } catch (x) { toast(x.message, true); } });
}

async function mePage(addr) {
  addr = addr || wallet.address;
  if (!addr) return `<div class="wrap"><h1 class="ab" style="font-size:64px;color:var(--blue);margin:0">YOUR TICKETS</h1>
    <div class="empty" style="margin-top:20px">Connect your wallet to see your bets, or paste any address.
    <div class="row" style="margin-top:16px"><button class="btn btn-yellow" id="conn3">Connect</button><input id="look" placeholder="g1…" style="height:46px;width:min(420px,100%);padding:0 12px;border:var(--line);font:16px var(--sans)"><button class="btn" id="go">Look up</button></div></div></div>`;
  const t = await qjson(traderQuery(addr));
  const open = t.pos.filter((p) => !p.set && !p.ref);
  const claim = t.pos.filter((p) => p.set || p.ref);
  const claimTotal = claim.reduce((a, p) => a + (p.ref ? p.cost : p.pay * p.q), 0);
  const value = open.reduce((a, p) => a + p.bid * p.q, 0);
  const pnl = (t.recv || 0) - (t.paid || 0);
  const mine = addr === wallet.address;
  return `<div class="wrap">
    <div class="kicker">${mine ? "Your portfolio" : "Portfolio of " + esc(short(addr))}</div>
    <div class="big3" style="border-color:var(--ink);color:var(--blue)">
      <div>Open tickets, sell-back value<b class="mono">${gnot(value, 2)}</b></div>
      <div>Ready to collect<b class="mono">${gnot(claimTotal, 2)}</b></div>
      <div>Realized result<b class="mono ${pnl < 0 ? "dn" : ""}">${pnl >= 0 ? "+" : "−"}${gnot(Math.abs(pnl), 2)}</b></div>
    </div>
    ${claim.length && mine ? `<button class="btn btn-yellow btn-big" id="claim" style="margin-top:10px">Collect ${gnot(claimTotal, 3)} GNOT</button>` : ""}
    <section class="sec"><h2>Open tickets</h2>
    ${open.length ? `<table class="tbl"><thead><tr><th>Bet</th><th>Ale ends</th><th>Bell</th><th class="r">Tickets</th><th class="r">Paid</th><th class="r">Worth now</th></tr></thead><tbody>
      ${open.map((p) => `<tr class="click" data-href="#/bet/${encodeURIComponent(p.id)}"><td><span class="tag t-${kind(p)}">${KIND[kind(p)].toUpperCase()}</span></td><td>${range(p)}</td><td>${p.exp} · <span data-clock="${p.exp}">${clock(msToExpiry(p.exp))}</span></td><td class="r">${p.q}</td><td class="r">${gnot(p.cost)}</td><td class="r">${gnot(p.bid * p.q)}</td></tr>`).join("")}
      </tbody></table>` : `<div class="empty">No open tickets. <a href="#/">Pick a side</a>.</div>`}
    </section>
    ${claim.length ? `<section class="sec"><h2>Settled</h2><table class="tbl"><thead><tr><th>Bet</th><th>Ale ends</th><th class="r">Tickets</th><th class="r">Paid</th><th class="r">Pays</th></tr></thead><tbody>
      ${claim.map((p) => `<tr><td><span class="tag t-${kind(p)}">${KIND[kind(p)].toUpperCase()}</span></td><td>${range(p)} at bell ${p.exp}</td><td class="r">${p.q}</td><td class="r">${gnot(p.cost)}</td><td class="r">${gnot(p.ref ? p.cost : p.pay * p.q)}</td></tr>`).join("")}</tbody></table></section>` : ""}
    ${t.shares ? `<section class="sec"><h2>House shares</h2><p>${gnot(t.shares, 2)} shares, worth about ${gnot(t.shares * (state.m.eq / state.m.shares), 2)} GNOT. <a href="#/house">Manage →</a></p></section>` : ""}
  </div>`;
}

function wireMe() {
  $("#claim")?.addEventListener("click", (e) => act(e.target, "Collected. Drinks are on you.", () => wallet.call("Claim", [])));
  $("#conn3")?.addEventListener("click", async () => { try { await wallet.connect(); paintConnect(); route(); } catch (x) { toast(x.message, true); } });
  $("#go")?.addEventListener("click", () => { const a = $("#look").value.trim(); if (!/^g1[0-9a-z]{38}$/.test(a)) { toast("That is not a gno address", true); return; } location.hash = "#/me/" + a; });
}

async function boardPage() {
  const crowd = await qjson(crowdQuery());
  const rows = crowd.traders.map(([a, paid, recv, n]) => ({ a, pnl: recv - paid, n })).sort((x, y) => y.pnl - x.pnl || y.n - x.n);
  return `<div class="wrap"><div class="kicker">Leaderboard</div><h1 class="ab" style="font-size:clamp(56px,9vw,120px);line-height:.9;color:var(--blue);margin:6px 0 24px;letter-spacing:-.04em">WHO'S UP</h1>
    ${rows.length ? `<table class="tbl"><thead><tr><th>#</th><th>Trader</th><th class="r">Trades</th><th class="r">Realized, GNOT</th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr class="click" data-href="#/me/${esc(r.a)}"><td class="ab">${i + 1}</td><td>${esc(short(r.a))}${r.a === wallet.address ? " (you)" : ""}</td><td class="r">${r.n}</td><td class="r ${r.pnl < 0 ? "dn" : ""}">${r.pnl >= 0 ? "+" : "−"}${gnot(Math.abs(r.pnl))}</td></tr>`).join("")}</tbody></table>`
      : `<div class="empty">Nobody has traded yet. Be the first.</div>`}
    <p class="note" style="color:var(--ink)">Realized result counts tickets sold or collected. Open tickets count once they close.</p></div>`;
}


// ---------- learn

function shape(kindName) {
  const paths = {
    up: "10,70 60,70 110,20 150,20",
    down: "10,20 50,20 100,70 150,70",
    calm: "10,70 45,70 80,20 115,70 150,70",
  };
  const fill = { up: "#1a2bd6", down: "#111", calm: "#e8ff3a" }[kindName];
  return `<svg viewBox="0 0 160 84" width="160" height="84" aria-hidden="true"><polygon points="10,70 ${paths[kindName]} 150,70" fill="${fill}"/><polyline points="${paths[kindName]}" fill="none" stroke="#111" stroke-width="3"/><line x1="4" y1="70" x2="156" y2="70" stroke="#111" stroke-width="2"/></svg>`;
}

function learnPage() {
  const m = state.m;
  const f = featured(m);
  const S = px(m.px);
  const ex = f?.up;
  const lesson = (n, title, body) => `<section class="lesson"><div class="num">${n}</div><div><h2>${title}</h2>${body}</div></section>`;
  const repo = "https://github.com/julyyero/last-call/blob/main";
  return `<div class="wrap learn">
    <div class="kicker">Learn</div>
    <h1 class="ab" style="font-size:clamp(48px,7vw,96px);line-height:.9;color:var(--blue);margin:6px 0 10px;letter-spacing:-.04em">OPTIONS,<br>IN FIVE MINUTES.</h1>
    <p class="lead">No finance background needed. Every number on this page is live from the chain.</p>

    ${lesson(1, "A ticket is a bet with a capped loss", `<p>You pay a small price now, the <b>premium</b>. At a chosen future bell, the <b>expiry</b>, the ticket pays out depending on where ale ends. The most you can lose is what you paid. The most you can win is ${gnot(CONFIG.pointValue * 5, 2)} GNOT per ticket.</p>
      ${ex ? `<div class="example">Right now ale is at <b>${S}</b>. A <b>goes up</b> ticket for bell ${ex.exp} costs <b>${gnot(ex.ask)} GNOT</b>. If ale ends at ${ex.k + 2} it pays ${gnot(payout(ex, ex.k + 2))}; at ${ex.l} or more it pays the full ${gnot(maxPay(ex), 2)}; at ${ex.k} or less it pays nothing.</div>` : ""}`)}

    ${lesson(2, "Three bets, three shapes", `<p>The shape shows what one ticket pays depending on where ale ends. Left is low, right is high.</p>
      <div class="shapes">
        <div>${shape("up")}<b>Goes up</b><span>A call spread. Pays more the higher ale ends, up to a cap.</span></div>
        <div>${shape("down")}<b>Goes down</b><span>A put spread. Pays more the lower ale ends, down to a floor.</span></div>
        <div>${shape("calm")}<b>Stays calm</b><span>A butterfly. Pays the most if ale ends exactly in the middle, nothing if it wanders off.</span></div>
      </div>`)}

    ${lesson(3, "Where the price of ale comes from", `<p>Every bell, roughly every ${Math.round((TICK_BLOCKS * state.bs) / 60)} minutes, the keeper reveals one link of a <b>hash chain</b>. The link is hashed into a random number, and that number moves ale by a random step: about 2% per bell, up or down, the same model banks use for stock prices (geometric Brownian motion).</p>
      <p>The trick: the whole chain was built backwards from a secret seed, and only its end, the <b>anchor</b>, was published on-chain before the first bell. Each new link must hash to the previous one, so the keeper can't choose the next price, only reveal it. <a href="#/verify">Watch your browser check every link</a>.</p>`)}

    ${lesson(4, "How tickets are priced", `<p>Because the true volatility of ale is known (2% per bell), the fair price of each ticket is given exactly by the <b>Black-Scholes</b> formula, computed on-chain in pure code. The house sells a little above fair value and buys back a little below. That gap, the <b>spread</b>, is how the house earns.</p>
      <p>Two things make a ticket more expensive: being close to winning already, and having lots of time left, since more time means more chances to move. As the expiry gets closer, a ticket that is not winning loses value fast. Traders call that <b>theta</b>.</p>`)}

    ${lesson(5, "Be the house", `<p>Every ticket is paid from one vault. Anyone can deposit GNOT and receive <b>shares</b> of it. When bettors lose, the vault grows and each share is worth more. When they win, shares pay them. The house currently holds <b>${gnot(m.vault, 1)} GNOT</b>, and one share is worth <b>${(m.eq / m.shares).toFixed(3)}</b>.</p>
      <p>Withdrawals wait while bets are exposed to a late bell, so nobody can leave the house knowing a price the others don't. <a href="#/house">Open the house</a>.</p>`)}

    ${lesson(6, "Why you can trust it", `<ul>
      <li><b>Prices can't be picked.</b> The full path was committed before anyone traded.</li>
      <li><b>Winners always get paid.</b> When you buy, the vault locks the maximum your ticket could ever pay. It can't sell a ticket it can't cover.</li>
      <li><b>Your money can't get stuck.</b> If the keeper disappears for long enough, anyone can call Abandon and every open ticket is refunded.</li>
      <li><b>Everything is open.</b> The code runs on chain, and every rule is in the source.</li>
    </ul>`)}

    <section class="sec"><h2>Words you'll see</h2>
      <table class="tbl gloss"><tbody>
        <tr><td><b>Bell</b></td><td>One step of the market. Ale moves once per bell.</td></tr>
        <tr><td><b>Strike</b></td><td>The price a ticket is about: "above 100" has a strike of 100.</td></tr>
        <tr><td><b>Expiry</b></td><td>The bell at which a ticket settles and pays.</td></tr>
        <tr><td><b>Premium</b></td><td>What you pay for a ticket.</td></tr>
        <tr><td><b>Sell-back</b></td><td>What the house pays to buy your ticket back before expiry.</td></tr>
        <tr><td><b>Chance it pays</b></td><td>The model's probability that the ticket pays anything at all.</td></tr>
        <tr><td><b>Break-even</b></td><td>The price where the payout equals what you paid.</td></tr>
      </tbody></table>
    </section>

    <section class="sec"><h2>Go deeper</h2>
      <div class="docs">
        <a href="${CONFIG.explorer}/${CONFIG.realm.replace(/^gno\.land\//, "")}:learn" target="_blank" rel="noopener"><b>Options 101 with Greeks</b><span>The realm's own six lessons, rendered on chain</span></a>
        <a href="${repo}/docs/ARCHITECTURE.md" target="_blank" rel="noopener"><b>Architecture</b><span>How the realm, keeper and pricing package fit</span></a>
        <a href="${repo}/docs/INVARIANTS.md" target="_blank" rel="noopener"><b>Invariants</b><span>The rules the code checks on every trade</span></a>
        <a href="${repo}/docs/THREAT_MODEL.md" target="_blank" rel="noopener"><b>Threat model</b><span>What could go wrong, and what stops it</span></a>
        <a href="${repo}/README.md" target="_blank" rel="noopener"><b>README</b><span>The full project, start to finish</span></a>
        <a href="#/verify"><b>Verify the dice</b><span>Recompute the hash chain in your browser</span></a>
      </div>
    </section>
  </div>`;
}

// ---------- verify: recompute the hash chain in the browser

const hexToBytes = (h) => Uint8Array.from(h.match(/../g).map((b) => parseInt(b, 16)));
const bytesToHex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

function verifyPage() {
  const m = state.m;
  return `<div class="wrap"><div class="kicker">Verify</div>
    <h1 class="ab" style="font-size:clamp(48px,8vw,104px);line-height:.9;color:var(--blue);margin:6px 0 18px;letter-spacing:-.04em">DON'T TRUST.<br>HASH IT.</h1>
    <div class="split"><div><p>Before the first bell, the bar published one number: the <b>anchor</b>. Each bell reveals the next link of a hash chain: hashing it with SHA-256 must give the link before it. The price of ale is derived from that link. So the whole path was fixed in advance, and nobody, not even the bar, could pick a price after seeing your bet.</p>
    <p>Your browser is checking every link right now, straight from the chain.</p></div>
    <div><div class="kicker">Anchor</div><p class="mono" style="word-break:break-all;font-family:ui-monospace,Menlo,monospace">${esc(m.anchor)}</p><div class="verdict" id="verdict">Checking…</div></div></div>
    <div class="chain" id="chain"></div></div>`;
}

async function runVerify() {
  const m = state.m;
  const recs = [];
  for (let from = 1; from <= m.tick; from += 500) {
    const raw = await qeval(historyQuery(from, Math.min(m.tick, from + 499)));
    const body = JSON.parse(raw.match(/^\(("[\s\S]*") string\)/)[1]);
    body.trim().split("\n").filter(Boolean).forEach((l) => { const [i, h, r, p] = l.split(" "); recs.push({ i: +i, h: +h, r, p: +p }); });
  }
  let prev = m.anchor, ok = 0, bad = 0;
  const rows = [];
  for (const rec of recs) {
    const d = bytesToHex(await crypto.subtle.digest("SHA-256", hexToBytes(rec.r)));
    const good = d === prev;
    good ? ok++ : bad++;
    rows.push(`<div class="link"><span class="ab">BELL ${rec.i}</span><span class="h">${rec.r}</span><span class="mono">${px(rec.p)}</span><span class="${good ? "ok" : "bad"}">${good ? "✓" : "✗"}</span></div>`);
    prev = rec.r;
  }
  const el = $("#chain");
  if (!el) return;
  el.innerHTML = rows.reverse().join("") || `<div class="empty">No bell has rung yet.</div>`;
  $("#verdict").innerHTML = bad ? `<span style="color:var(--red)">${bad} BROKEN LINK${bad > 1 ? "S" : ""}</span>` : `${ok} OF ${ok} LINKS CHECK OUT ✓`;
}

// ---------- router

let retryTimer;
async function route(quiet = false) {
  const parts = location.hash.replace(/^#\/?/, "").split("/");
  const page = parts[0] || "home";
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("on", a.dataset.nav === (page === "bet" ? "home" : page)));
  try {
    if (!state.m || Date.now() - state.fetchedAt > 10_000) {
      // Keep showing the last good snapshot if the node blinks mid-visit.
      try { await loadMarket(); } catch (e) { if (!state.m) throw e; }
    }
    let html;
    if (page === "bet") html = betPage(decodeURIComponent(parts[1] || ""));
    else if (page === "house") html = await housePage();
    else if (page === "me") html = await mePage(parts[1]);
    else if (page === "board") html = await boardPage();
    else if (page === "verify") html = verifyPage();
    else if (page === "learn") html = learnPage();
    else html = homePage();
    app.innerHTML = html;
    document.body.style.background = page === "bet" ? "#111" : page === "house" ? "#1a2bd6" : "";
    if (page === "bet") wireBet(decodeURIComponent(parts[1] || ""));
    if (page === "house") wireHouse();
    if (page === "me") wireMe();
    if (page === "verify") runVerify().catch((e) => ($("#verdict").textContent = e.message));
  } catch (e) {
    if (quiet) return; // a background refresh failed: keep the page as it is
    app.innerHTML = `<div class="err">The bar's line is busy: ${esc(e.message)}.<br>Retrying in a few seconds. The testnet sometimes takes a short break.</div>`;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(route, 8000);
  }
}

app.addEventListener("click", (e) => {
  const tr = e.target.closest("tr[data-href]");
  if (tr && !e.target.closest("a,button")) location.hash = tr.dataset.href;
});
window.addEventListener("hashchange", () => { route(); scrollTo(0, 0); });
$("#realm-link").href = `${CONFIG.explorer}/${CONFIG.realm.replace(/^gno\.land\//, "")}`;
wallet.restore();
paintConnect();
route().then(measureBlockTime);
// Live refresh: quiet pages re-render with fresh quotes; pages with a form keep their input.
setInterval(() => {
  const page = location.hash.replace(/^#\/?/, "").split("/")[0] || "home";
  if (page === "home" && !document.hidden) { state.fetchedAt = 0; route(true); }
}, 20_000);
