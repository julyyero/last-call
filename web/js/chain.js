// Read-only access to the realm through the node's RPC (abci_query), plus
// signing through the Adena wallet. No backend: the chain is the API.

export const CONFIG = {
  rpc: new URLSearchParams(location.search).get("rpc") || "https://rpc.onyx.testnets.gno.land",
  chainId: new URLSearchParams(location.search).get("chain") || "onyx-1",
  realm: new URLSearchParams(location.search).get("realm") || "gno.land/r/g104l2lqxm5t8r57wswljhy9dzy3qw76em7l6e4j/lastcall/v3",
  explorer: "https://onyx.testnets.gno.land",
  blockSeconds: 3.7, // fallback; the live value is measured from block times
  pointValue: 50_000, // ugnot per ALE point, as in the realm's params
};

const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s || ""), (c) => c.charCodeAt(0)));

const RPC_TIMEOUT_MS = 15_000;

async function rpc(method, params) {
  let res;
  try {
    res = await fetch(CONFIG.rpc, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
    });
  } catch {
    throw new Error("the testnet node is not answering");
  }
  if (!res.ok) throw new Error(`the testnet node answered ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(j.error.message || "rpc error");
  return j.result;
}

/** Evaluates a Go expression inside the realm; returns the raw printed value. */
export async function qeval(expr) {
  const r = await rpc("abci_query", { path: "vm/qeval", data: b64(`${CONFIG.realm}.${expr}`) });
  const base = r.response.ResponseBase;
  if (base.Error) throw new Error(String(base.Error.value || base.Log || "query failed").split("\n")[0]);
  return unb64(base.Data);
}

/** Evaluates an expression that returns a JSON string, and parses it. */
export async function qjson(expr) {
  const raw = await qeval(expr);
  const m = raw.match(/^\("([\s\S]*)" string\)\s*$/);
  if (!m) throw new Error("unexpected answer: " + raw.slice(0, 120));
  return JSON.parse(JSON.parse(`"${m[1]}"`));
}

export async function status() {
  const r = await rpc("status", {});
  return { height: Number(r.sync_info.latest_block_height), time: Date.parse(r.sync_info.latest_block_time) };
}

export async function blockTime(h) {
  const r = await rpc("block", { height: String(h) });
  return Date.parse(r.block_meta.header.time);
}

// ---- Snapshot queries: one round trip per page, built as Go func literals.

const Q = (body) => `func() string { o := ""; bo := func(x bool) string { if x { return "1" }; return "0" }; _ = bo; ${body}; return o }()`;

export const marketQuery = (historyN) => Q(`
  b := houseBook()
  v, _ := realizedVol(volWindow)
  fl := bo(retired) + bo(paused) + bo(abandoned) + bo(isHalted())
  o += "{\\"tick\\":" + itoa(currentTick) + ",\\"next\\":" + itoa(nextTickHeight()) + ",\\"lastH\\":" + itoa(lastTickHeight)
  o += ",\\"px\\":" + itoa(priceMicro) + ",\\"vol\\":" + itoa(int64(v*1e6)) + ",\\"eq\\":" + itoa(b.Equity) + ",\\"liab\\":" + itoa(b.Liabilities)
  o += ",\\"vault\\":" + itoa(vaultBalance()) + ",\\"res\\":" + itoa(totalReserved) + ",\\"shares\\":" + itoa(totalShares)
  o += ",\\"pin\\":" + itoa(premiumsIn) + ",\\"pout\\":" + itoa(paidOut) + ",\\"flags\\":\\"" + fl + "\\",\\"anchor\\":\\"" + anchor + "\\",\\"reveal\\":\\"" + lastReveal + "\\""
  o += ",\\"series\\":["
  first := true
  series.Iterate("", "", func(id string, x any) bool {
      s := x.(*Series)
      if !isTradable(s) { return false }
      ask, bid := quote(s)
      if !first { o += "," }
      first = false
      o += "{\\"id\\":\\"" + id + "\\",\\"c\\":" + bo(s.IsCall) + ",\\"f\\":" + bo(s.IsFly) + ",\\"k\\":" + itoa(s.K) + ",\\"l\\":" + itoa(s.L) + ",\\"exp\\":" + itoa(s.Expiry)
      o += ",\\"oi\\":" + itoa(s.OpenQty) + ",\\"ask\\":" + itoa(ask) + ",\\"bid\\":" + itoa(bid) + ",\\"p\\":" + itoa(int64(chanceToPay(s)*1e4)) + ",\\"pp\\":" + itoa(int64(chanceToProfit(s, ask)*1e4)) + "}"
      return false
  })
  o += "],\\"hist\\":["
  from := currentTick - ${historyN}
  if from < 1 { from = 1 }
  first = true
  history.Iterate(padTick(from), padTick(currentTick+1), func(_ string, x any) bool {
    r := x.(TickRecord)
    if !first { o += "," }
    first = false
    o += "[" + itoa(r.Index) + "," + itoa(r.Height) + "," + itoa(r.PriceMicro) + "," + itoa(r.PremiumsIn) + "," + itoa(r.PaidOut) + "]"
    return false
  })
  o += "]}"`);

const addrOk = (a) => /^g1[0-9a-z]{38}$/.test(a);

export const traderQuery = (addr) => {
  if (!addrOk(addr)) throw new Error("not a gno address");
  return Q(`
  a := address("${addr}")
  o += "{\\"shares\\":" + itoa(sharesOf(a))
  if v := stats.Get(a.String()); v != nil {
    st := v.(*TraderStats)
    o += ",\\"paid\\":" + itoa(st.Paid) + ",\\"recv\\":" + itoa(st.Received) + ",\\"trades\\":" + itoa(st.Trades)
  }
  o += ",\\"pos\\":["
  {
    first := true
    positions.Iterate(a.String()+"/", a.String()+"0", func(_ string, x any) bool {
      p := x.(*Position)
      id := p.SeriesID
      s := getSeries(id)
      if p == nil || s == nil { return false }
      ask, bid := int64(0), int64(0)
      if isTradable(s) { ask, bid = quote(s) }
      if !first { o += "," }
      first = false
      o += "{\\"id\\":\\"" + id + "\\",\\"q\\":" + itoa(p.Qty) + ",\\"cost\\":" + itoa(p.CostBasis) + ",\\"c\\":" + bo(s.IsCall) + ",\\"f\\":" + bo(s.IsFly) + ",\\"k\\":" + itoa(s.K) + ",\\"l\\":" + itoa(s.L) + ",\\"exp\\":" + itoa(s.Expiry)
      o += ",\\"set\\":" + bo(s.Settled) + ",\\"ref\\":" + bo(s.Refundable) + ",\\"pay\\":" + itoa(s.PayoutPer) + ",\\"ask\\":" + itoa(ask) + ",\\"bid\\":" + itoa(bid) + "}"
      return false
    })
  }
  o += "]}"`);
};

export const crowdQuery = () => Q(`
  o += "{\\"traders\\":["
  first := true
  stats.Iterate("", "", func(k string, v any) bool {
    st := v.(*TraderStats)
    if !first { o += "," }
    first = false
    o += "[\\"" + k + "\\"," + itoa(st.Paid) + "," + itoa(st.Received) + "," + itoa(st.Trades) + "]"
    return false
  })
  o += "],\\"holders\\":["
  first = true
  shares.Iterate("", "", func(k string, v any) bool {
    if !first { o += "," }
    first = false
    o += "[\\"" + k + "\\"," + itoa(v.(int64)) + "]"
    return false
  })
  o += "]}"`);

export const historyQuery = (from, to) => `History(${Number(from)}, ${Number(to)})`;

// ---- Wallet (Adena)

export const wallet = {
  address: null,
  async connect() {
    const a = window.adena;
    if (!a) {
      window.open("https://adena.app", "_blank", "noopener");
      throw new Error("Install the Adena wallet, then reload this page.");
    }
    await a.AddEstablish("Last Call");
    const acc = await a.GetAccount();
    if (acc.status !== "success") throw new Error(acc.message || "wallet refused");
    if (acc.data.chainId && acc.data.chainId !== CONFIG.chainId) {
      try { await a.SwitchNetwork(CONFIG.chainId); } catch { /* the wallet shows its own prompt */ }
    }
    this.address = acc.data.address;
    localStorage.setItem("lc.addr", this.address);
    return this.address;
  },
  restore() {
    const a = localStorage.getItem("lc.addr");
    if (a && addrOk(a)) this.address = a;
    return this.address;
  },
  forget() { this.address = null; localStorage.removeItem("lc.addr"); },

  /** Signs and broadcasts one realm call. send is in ugnot. */
  async call(func, args, send = 0, gasWanted = 60_000_000) {
    if (!this.address) await this.connect();
    const res = await window.adena.DoContract({
      messages: [{
        type: "/vm.m_call",
        value: { caller: this.address, send: send ? `${send}ugnot` : "", pkg_path: CONFIG.realm, func, args: args.map(String) },
      }],
      gasFee: Math.ceil(gasWanted / 1000),
      gasWanted,
    });
    if (res.status !== "success") throw new Error(cleanError(res.message || res.data?.message || "transaction failed"));
    return res;
  },
};

function cleanError(m) {
  const hit = String(m).match(/panic: ([^\n]+)/) || String(m).match(/"([^"]{8,200})"/);
  return hit ? hit[1] : String(m).slice(0, 200);
}
