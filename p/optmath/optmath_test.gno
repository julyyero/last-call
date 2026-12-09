package optmath

import (
	"crypto/sha256"
	"encoding/hex"
	"math"
	"testing"
)

// Reference values come from tools/refvec.py (scipy).
const tol = 1e-8

func near(t *testing.T, name string, got, want, eps float64) {
	t.Helper()
	if math.Abs(got-want) > eps {
		t.Errorf("%s: got %.12f, want %.12f", name, got, want)
	}
}

func TestNormal_ReferenceValues(t *testing.T) {
	near(t, "NormCDF(0.5)", NormCDF(0.5), 0.691462461274, 1e-11)
	near(t, "NormCDF(-1.96)", NormCDF(-1.96), 0.024997895148, 1e-11)
	near(t, "NormInv(0.975)", NormInv(0.975), 1.959963984540, 1e-11)
	near(t, "NormInv(0.01)", NormInv(0.01), -2.326347874041, 1e-11)
}

func TestNormInv_InvertsNormCDF(t *testing.T) {
	for x := -4.0; x <= 4.0; x += 0.25 {
		near(t, "NormInv(NormCDF(x))", NormInv(NormCDF(x)), x, 1e-8)
	}
}

func TestNormInv_PanicsOutsideUnitInterval(t *testing.T) {
	for _, p := range []float64{0, 1, -0.1, 1.5} {
		assertPanics(t, func() { NormInv(p) })
	}
}

type vector struct {
	isCall                               bool
	S, K, sigma, T                       float64
	price, delta, gamma, vega, thetaPerT float64
}

var vectors = []vector{
	{true, 100, 100, 0.02, 6, 1.9542146242, 0.5097710731, 0.0814093255, 97.6911906269, -0.1628186510},
	{true, 100, 105, 0.02, 12, 1.0067624341, 0.2515613985, 0.0460185531, 110.4445274223, -0.0920371062},
	{false, 100, 95, 0.02, 24, 1.8194559330, -0.2834917145, 0.0345623399, 165.8992313608, -0.0691246797},
	{true, 112.5, 100, 0.03, 3, 12.5222288701, 0.9890678294, 0.0049275464, 5.6127832780, -0.0280639164},
	{false, 87.2, 90, 0.02, 1, 2.8431326322, -0.9418234926, 0.0666707443, 10.1390734472, -0.1013907345},
}

func TestBlackScholes_ReferenceVectors(t *testing.T) {
	for _, v := range vectors {
		var price float64
		var g Greeks
		if v.isCall {
			price, g = Call(v.S, v.K, v.sigma, v.T), CallGreeks(v.S, v.K, v.sigma, v.T)
		} else {
			price, g = Put(v.S, v.K, v.sigma, v.T), PutGreeks(v.S, v.K, v.sigma, v.T)
		}
		near(t, "price", price, v.price, tol)
		near(t, "delta", g.Delta, v.delta, tol)
		near(t, "gamma", g.Gamma, v.gamma, tol)
		near(t, "vega", g.Vega, v.vega, 1e-7) // vega is ~100x larger, so 10 decimals means 1e-7 relative slack
		near(t, "theta", g.Theta, v.thetaPerT, tol)
	}
}

// deterministic inputs shared by the property tests
func grid() [][4]float64 {
	var out [][4]float64
	for i := 0; i < 20; i++ {
		S := 80 + float64(i)*2.1
		K := 90 + float64((i*7)%25)
		sigma := 0.01 + float64(i%5)*0.007
		T := 1 + float64((i*3)%36)
		out = append(out, [4]float64{S, K, sigma, T})
	}
	return out
}

func TestPutCallParity(t *testing.T) {
	for _, in := range grid() {
		S, K, s, T := in[0], in[1], in[2], in[3]
		near(t, "C-P", Call(S, K, s, T)-Put(S, K, s, T), S-K, 1e-9)
	}
}

func TestCall_MonotoneInStrikeAndVol(t *testing.T) {
	for _, in := range grid() {
		S, K, s, T := in[0], in[1], in[2], in[3]
		if Call(S, K+1, s, T) > Call(S, K, s, T) {
			t.Errorf("call must decrease in K at %v", in)
		}
		if Call(S, K, s*1.1, T) < Call(S, K, s, T) {
			t.Errorf("call must increase in sigma at %v", in)
		}
	}
}

func TestSpread_ReferenceValues(t *testing.T) {
	near(t, "call spread 100/120", CallSpread(100, 100, 120, 0.02, 12), 2.7533628165, tol)
	near(t, "put spread 100/80", PutSpread(100, 100, 80, 0.02, 12), 2.7623385717, tol)
}

func TestSpread_StaysWithinBounds(t *testing.T) {
	for _, in := range grid() {
		S, K, s, T := in[0], in[1], in[2], in[3]
		c := CallSpread(S, K, K+5, s, T)
		p := PutSpread(S, K, K-5, s, T)
		if c < 0 || c > 5 || p < 0 || p > 5 {
			t.Errorf("spread out of [0,5] at %v: call %f put %f", in, c, p)
		}
	}
}

// House quote table from the plan (mid, sigma*1.1, sigma*0.9).
func TestSpread_HouseQuoteTable(t *testing.T) {
	cases := []struct {
		isCall        bool
		K, L, T       float64
		mid, ask, bid float64
	}{
		{true, 100, 105, 12, 1.75663807, 1.80692222, 1.69532128},
		{true, 105, 110, 12, 0.72584300, 0.82907491, 0.61236689},
		{false, 100, 95, 12, 1.86311510, 1.92946153, 1.78547106},
		{false, 95, 90, 36, 1.39513431, 1.50437138, 1.26980803},
		{true, 100, 105, 3, 1.25416566, 1.33480238, 1.16312628},
	}
	for _, c := range cases {
		v := func(s float64) float64 {
			if c.isCall {
				return CallSpread(100, c.K, c.L, s, c.T)
			}
			return PutSpread(100, c.K, c.L, s, c.T)
		}
		near(t, "mid", v(0.02), c.mid, 1e-8)
		near(t, "ask", v(0.022), c.ask, 1e-8)
		near(t, "bid", v(0.018), c.bid, 1e-8)
	}
}

func TestSpreadGreeks_MatchFiniteDifferences(t *testing.T) {
	S, K, L, s, T := 100.0, 100.0, 105.0, 0.02, 12.0
	g := SpreadGreeks(true, S, K, L, s, T)
	h := 1e-3
	dS := (CallSpread(S+h, K, L, s, T) - CallSpread(S-h, K, L, s, T)) / (2 * h)
	near(t, "spread delta", g.Delta, dS, 1e-6)
}

func TestImpliedVol_ReferenceValue(t *testing.T) {
	iv, ok := ImpliedVol(true, 1.5871562817, 100, 105, 12)
	if !ok {
		t.Fatal("expected convergence")
	}
	near(t, "iv", iv, 0.025, 1e-8)
}

func TestImpliedVol_RoundTrips(t *testing.T) {
	for i, in := range grid() {
		S, K, s, T := in[0], in[1], in[2], in[3]
		isCall := i%2 == 0
		price := Put(S, K, s, T)
		if isCall {
			price = Call(S, K, s, T)
		}
		iv, ok := ImpliedVol(isCall, price, S, K, T)
		// Deep in/out of the money prices carry almost no vol information.
		if price < 1e-6 || (isCall && price-math.Max(S-K, 0) < 1e-6) || (!isCall && price-math.Max(K-S, 0) < 1e-6) {
			continue
		}
		if !ok {
			t.Errorf("no convergence at %v", in)
			continue
		}
		near(t, "iv round trip", iv, s, 1e-6)
	}
}

func TestImpliedVol_RejectsImpossiblePrices(t *testing.T) {
	if _, ok := ImpliedVol(true, 200, 100, 100, 12); ok {
		t.Error("price above S must fail")
	}
	if _, ok := ImpliedVol(true, 1, 100, 100, 0); ok {
		t.Error("T = 0 must fail")
	}
}

func TestExpiry_ReturnsIntrinsic(t *testing.T) {
	near(t, "call", Call(110, 100, 0.02, 0), 10, 0)
	near(t, "put", Put(110, 100, 0.02, 0), 0, 0)
	if CallGreeks(110, 100, 0.02, 0).Delta != 1 || PutGreeks(90, 100, 0.02, 0).Delta != -1 {
		t.Error("expiry deltas must be 1 / -1 in the money")
	}
	if g := CallGreeks(90, 100, 0.02, 0); g != (Greeks{}) {
		t.Error("expired OTM call must have zero Greeks")
	}
}

func TestInputs_PanicWhenInvalid(t *testing.T) {
	assertPanics(t, func() { Call(0, 100, 0.02, 1) })
	assertPanics(t, func() { Call(100, -1, 0.02, 1) })
	assertPanics(t, func() { Put(100, 100, 0, 1) })
	assertPanics(t, func() { CallSpread(100, 105, 100, 0.02, 1) })
	assertPanics(t, func() { PutSpread(100, 95, 100, 0.02, 1) })
}

// The 3-tick hash-chain example from the plan: seed = sha256("demo-seed").
func TestGBM_HashChainExample(t *testing.T) {
	r3 := sha256.Sum256([]byte("demo-seed"))
	r2 := sha256.Sum256(r3[:])
	r1 := sha256.Sum256(r2[:])
	r0 := sha256.Sum256(r1[:])
	if hex.EncodeToString(r0[:]) != "f35faa1d4d299f7db6fe94c422407b45acb6b8075981a1f4e6076439a3dc332c" {
		t.Fatalf("anchor mismatch: %x", r0)
	}
	want := []struct{ u, z, S float64 }{
		{0.788682516769366, 0.801858237101, 101.5963237300},
		{0.150551287124722, -1.034071851728, 99.4968428684},
		{0.902376355122430, 1.295211468115, 102.0874851334},
	}
	S := 100.0
	for i, r := range [][32]byte{r1, r2, r3} {
		h := sha256.Sum256(append(r[:], []byte("ALE")...))
		u := UniformFromHash(h)
		z := ZFromHash(h)
		S = GBMStep(S, 0.02, z)
		near(t, "u", u, want[i].u, 1e-14)
		near(t, "z", z, want[i].z, 1e-11)
		near(t, "S", S, want[i].S, 1e-9)
	}
}

func TestUniformFromHash_StaysInsideOpenInterval(t *testing.T) {
	var lo, hi [32]byte
	for i := range hi {
		hi[i] = 0xff
	}
	if u := UniformFromHash(lo); !(u > 0) {
		t.Errorf("u must be > 0, got %v", u)
	}
	if u := UniformFromHash(hi); !(u < 1) {
		t.Errorf("u must be < 1, got %v", u)
	}
}

func assertPanics(t *testing.T, f func()) {
	t.Helper()
	defer func() {
		if recover() == nil {
			t.Error("expected a panic")
		}
	}()
	f()
}
