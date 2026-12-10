package lastcall

import (
	"math"
	"testing"

	"gno.land/p/lastcall/optmath/v1"

	"gno.land/p/nt/uassert/v0"
)

// Expected ugnot quotes: the plan's house table plus MIN_EDGE, ask rounded
// up and bid rounded down.
func TestQuote_MatchesHouseTable(t *testing.T) {
	resetMarket()
	cases := []struct {
		id       string
		ask, bid int64
	}{
		{"C100-105@T0012", 90847, 84266},
		{"C105-110@T0012", 41954, 30118},
		{"P100-95@T0012", 96974, 88773},
		{"C100-105@T0003", 67241, 57656},
	}
	for _, c := range cases {
		s := getSeries(c.id)
		if s == nil {
			t.Fatalf("series %s not listed", c.id)
		}
		ask, bid := quote(s)
		uassert.Equal(t, c.ask, ask, c.id+" ask")
		uassert.Equal(t, c.bid, bid, c.id+" bid")
	}
}

func TestListing_DeployListsFiveSeriesPerExpiry(t *testing.T) {
	resetMarket()
	uassert.Equal(t, 15, series.Size())
	for _, id := range []string{"C100-105@T0003", "C105-110@T0003", "P100-95@T0003", "P95-90@T0003", "F95-105@T0003"} {
		uassert.True(t, series.Has(id), id)
	}
}

func TestBuy_ChargesAskAndRefundsExcess(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asFunder(10_000_000))
	Fund(cross(cur))
	before := balanceOf(alice)
	testing.SetRealm(asUser(alice, 200_000))
	Buy(cross(cur), "C100-105@T0012", 2, 200_000)

	uassert.Equal(t, before+200_000-2*90847, balanceOf(alice), "refund")
	p := getPosition(alice, "C100-105@T0012")
	uassert.Equal(t, int64(2), p.Qty)
	uassert.Equal(t, int64(2*90847), p.CostBasis)
	uassert.Equal(t, int64(2*250_000), totalReserved)
	checkInvariants(t)
}

func TestBuy_RejectsTheHouse(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asFunder(10_000_000))
	Fund(cross(cur))
	testing.SetRealm(asUser(adminAddr, 100_000))
	uassert.AbortsContains(t, cur, "does not drink", func() { Buy(cross(cur), "C100-105@T0012", 1, 100_000) })
	testing.SetRealm(asUser(keeperAddr, 100_000))
	uassert.AbortsContains(t, cur, "does not drink", func() { Buy(cross(cur), "C100-105@T0012", 1, 100_000) })
}

func TestBuy_RejectsAfterLastCall(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asFunder(10_000_000))
	Fund(cross(cur))
	testing.SkipHeights(tickBlocks)
	testing.SetRealm(asUser(alice, 100_000))
	uassert.AbortsContains(t, cur, "last call has passed", func() { Buy(cross(cur), "C100-105@T0012", 1, 100_000) })
}

func TestBuy_RejectsBadInputs(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asFunder(100_000_000))
	Fund(cross(cur))
	cases := []struct {
		id         string
		qty, max   int64
		send       int64
		wantSubstr string
	}{
		{"C100-105@T0012", 0, 100_000, 100_000, "quantity must be"},
		{"C100-105@T0012", 51, 10_000_000, 10_000_000, "quantity must be"},
		{"C100-105@T0012", 1, 90_000, 100_000, "price moved"},
		{"C100-105@T0012", 1, 100_000, 90_000, "not enough ugnot"},
		{"C999-1004@T0012", 1, 100_000, 100_000, "unknown series"},
	}
	for _, c := range cases {
		testing.SetRealm(asUser(alice, c.send))
		uassert.AbortsContains(t, cur, c.wantSubstr, func() { Buy(cross(cur), c.id, c.qty, c.max) }, c.wantSubstr)
	}
	checkInvariants(t)
}

func TestBuy_RejectsWhenHouseIsFull(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asFunder(10_000_000))
	Fund(cross(cur))
	// Pretend the house has already committed all but 100_000 ugnot.
	totalReserved = vaultBalance() - 100_000
	testing.SetRealm(asUser(bob, 100_000))
	// One contract brings 90_847 in but needs 250_000 reserved.
	uassert.AbortsContains(t, cur, "house is full", func() { Buy(cross(cur), "C100-105@T0012", 1, 100_000) })
}

func TestBuy_RejectsWhilePausedButSellWorks(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asFunder(10_000_000))
	Fund(cross(cur))
	testing.SetRealm(asUser(alice, 100_000))
	Buy(cross(cur), "C100-105@T0012", 1, 100_000)

	testing.SetRealm(asUser(alice, 0))
	uassert.AbortsContains(t, cur, "only the admin", func() { SetPaused(cross(cur), true) })
	testing.SetRealm(asUser(adminAddr, 0))
	SetPaused(cross(cur), true)

	testing.SetRealm(asUser(bob, 100_000))
	uassert.AbortsContains(t, cur, "paused", func() { Buy(cross(cur), "C100-105@T0012", 1, 100_000) })
	testing.SetRealm(asUser(alice, 0))
	Sell(cross(cur), "C100-105@T0012", 1, 0)
	checkInvariants(t)
}

func TestSell_PaysBidAndReleasesReserve(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asFunder(10_000_000))
	Fund(cross(cur))
	testing.SetRealm(asUser(alice, 3*90847))
	Buy(cross(cur), "C100-105@T0012", 3, 3*90847)
	before := balanceOf(alice)
	testing.SetRealm(asUser(alice, 0))
	Sell(cross(cur), "C100-105@T0012", 1, 0)

	uassert.Equal(t, before+84266, balanceOf(alice))
	p := getPosition(alice, "C100-105@T0012")
	uassert.Equal(t, int64(2), p.Qty)
	uassert.Equal(t, int64(2*90847), p.CostBasis)
	uassert.Equal(t, int64(2*250_000), totalReserved)
	st := getStats(alice)
	uassert.Equal(t, int64(90847), st.Paid)
	uassert.Equal(t, int64(84266), st.Received)
	checkInvariants(t)

	testing.SetRealm(asUser(alice, 0))
	Sell(cross(cur), "C100-105@T0012", 2, 0)
	uassert.True(t, getPosition(alice, "C100-105@T0012") == nil, "position removed")
	uassert.Equal(t, int64(0), totalReserved)
	checkInvariants(t)
}

func TestSell_RejectsBadInputs(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asFunder(10_000_000))
	Fund(cross(cur))
	testing.SetRealm(asUser(alice, 100_000))
	Buy(cross(cur), "C100-105@T0012", 1, 100_000)

	testing.SetRealm(asUser(bob, 0))
	uassert.AbortsContains(t, cur, "do not hold", func() { Sell(cross(cur), "C100-105@T0012", 1, 0) })
	testing.SetRealm(asUser(alice, 0))
	uassert.AbortsContains(t, cur, "do not hold", func() { Sell(cross(cur), "C100-105@T0012", 2, 0) })
	uassert.AbortsContains(t, cur, "price moved", func() { Sell(cross(cur), "C100-105@T0012", 1, 90_000) })
	testing.SetRealm(asUser(alice, 5))
	uassert.AbortsContains(t, cur, "does not take coins", func() { Sell(cross(cur), "C100-105@T0012", 1, 0) })
}

func TestFund_RequiresCoins(cur realm, t *testing.T) {
	resetMarket()
	before := vaultBalance()
	testing.SetRealm(asFunder(1_000))
	Fund(cross(cur))
	uassert.Equal(t, before+1_000, vaultBalance())
	testing.SetRealm(asUser(alice, 0))
	uassert.AbortsContains(t, cur, "attach some ugnot", func() { Fund(cross(cur)) })
}

// Three traders buy and sell across several series; the invariants hold
// after every step and the ugnot adds up.
func TestScenario_ThreeTradersKeepTheBooksBalanced(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asFunder(50_000_000))
	Fund(cross(cur))
	start := vaultBalance()

	testing.SetRealm(asUser(alice, 1_000_000))
	Buy(cross(cur), "C100-105@T0012", 5, 1_000_000)
	checkInvariants(t)
	testing.SetRealm(asUser(bob, 1_000_000))
	Buy(cross(cur), "P100-95@T0012", 3, 1_000_000)
	checkInvariants(t)
	testing.SetRealm(asUser(carol, 1_000_000))
	Buy(cross(cur), "C105-110@T0003", 10, 1_000_000)
	checkInvariants(t)
	testing.SetRealm(asUser(alice, 0))
	Sell(cross(cur), "C100-105@T0012", 2, 0)
	checkInvariants(t)
	testing.SetRealm(asUser(alice, 1_000_000))
	Buy(cross(cur), "P95-90@T0012", 1, 1_000_000)
	checkInvariants(t)
	testing.SetRealm(asUser(carol, 0))
	Sell(cross(cur), "C105-110@T0003", 10, 0)
	checkInvariants(t)

	// Vault change = premiums in − proceeds out.
	uassert.Equal(t, start+premiumsIn-paidOut, vaultBalance())
}

func TestButterfly_PaysMostWhenALEStaysCalm(t *testing.T) {
	resetMarket()
	f := getSeries("F95-105@T0012")
	uassert.Equal(t, int64(5*pointValue), f.MaxPayout())
	uassert.Equal(t, int64(5*pointValue), intrinsicPayout(f, 100*microPerALE), "full at the center")
	uassert.Equal(t, int64(2*pointValue), intrinsicPayout(f, 103*microPerALE))
	uassert.Equal(t, int64(2*pointValue), intrinsicPayout(f, 97*microPerALE), "symmetric")
	uassert.Equal(t, int64(0), intrinsicPayout(f, 105*microPerALE), "nothing at a wing")
	uassert.Equal(t, int64(0), intrinsicPayout(f, 80*microPerALE))

	// A butterfly is long the lower call spread and short the upper one.
	want := optmath.CallSpread(100, 95, 100, sigma, 12) - optmath.CallSpread(100, 100, 105, sigma, 12)
	uassert.True(t, math.Abs(fairValue(f, sigma)-want) < 1e-12, "priced as two spreads")
	ask, bid := quote(f)
	uassert.True(t, 0 <= bid && bid < ask && ask <= f.MaxPayout(), "I4")
	p := chanceToPay(f)
	uassert.True(t, p > 0.1 && p < 0.9, "sane odds")
}
