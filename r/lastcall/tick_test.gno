package lastcall

import (
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"math"
	"testing"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

// hashChain returns reveals r1..rn for a seed, with r0 (the anchor) first:
// rn = seed and r(i−1) = sha256(r(i)).
func hashChain(seed [32]byte, n int) []string {
	out := make([]string, n+1)
	r := seed
	for i := n; i >= 0; i-- {
		out[i] = hex.EncodeToString(r[:])
		r = sha256.Sum256(r[:])
	}
	return out
}

// demoChain is the public demo chain whose anchor is in params.gno.
func demoChain() []string {
	return hashChain(sha256.Sum256([]byte("demo-seed")), 3)
}

func TestTick_ReproducesTheReferencePath(cur realm, t *testing.T) {
	resetMarket()
	chain := demoChain()
	lastReveal = chain[0] // the demo anchor, whatever anchor this build uses
	want := []float64{101.5963237300, 99.4968428684, 102.0874851334}
	for i := 1; i <= 3; i++ {
		testing.SkipHeights(tickBlocks)
		testing.SetRealm(asUser(keeperAddr, 0))
		Tick(cross(cur), chain[i])
		got := float64(priceMicro) / microPerALE
		if math.Abs(got-want[i-1]) > 1e-5 {
			t.Fatalf("tick %d: price %.6f, want %.6f", i, got, want[i-1])
		}
	}
	uassert.Equal(t, int64(3), currentTick)
	uassert.Equal(t, 3, history.Size())
}

func TestTick_RejectsWrongOrReusedReveal(cur realm, t *testing.T) {
	resetMarket()
	lastReveal = demoChain()[0]
	chain := demoChain()
	testing.SkipHeights(tickBlocks)
	testing.SetRealm(asUser(keeperAddr, 0))
	uassert.AbortsContains(t, cur, "wrong reveal", func() { Tick(cross(cur), chain[2]) })
	uassert.AbortsContains(t, cur, "32 bytes", func() { Tick(cross(cur), "zz") })
	Tick(cross(cur), chain[1])
	testing.SkipHeights(tickBlocks)
	testing.SetRealm(asUser(keeperAddr, 0))
	uassert.AbortsContains(t, cur, "wrong reveal", func() { Tick(cross(cur), chain[1]) })
}

func TestTick_RejectsBeforeTheBell(cur realm, t *testing.T) {
	resetMarket()
	lastReveal = demoChain()[0]
	testing.SkipHeights(tickBlocks - 1)
	testing.SetRealm(asUser(keeperAddr, 0))
	uassert.AbortsContains(t, cur, "the bell rings at block", func() { Tick(cross(cur), demoChain()[1]) })
}

func TestTick_ListsNewSeriesOnSchedule(cur realm, t *testing.T) {
	resetMarket()
	lastReveal = demoChain()[0]
	chain := demoChain()
	for i := 1; i <= 3; i++ {
		testing.SkipHeights(tickBlocks)
		testing.SetRealm(asUser(keeperAddr, 0))
		Tick(cross(cur), chain[i])
	}
	// Tick 3 lists the short bucket expiring at 3 + 12 = 15.
	uassert.True(t, len(seriesExpiringAt(15)) >= 2, "new short expiry listed")
	// Series expiring at tick 3 are settled and no longer tradable.
	for _, id := range seriesExpiringAt(3) {
		uassert.True(t, getSeries(id).Settled, id)
	}
}

func TestIntrinsicPayout_ITMOTMAndCapped(t *testing.T) {
	c := &Series{IsCall: true, K: 100, L: 105}
	p := &Series{IsCall: false, K: 100, L: 95}
	uassert.Equal(t, int64(0), intrinsicPayout(c, 99_999_999))
	uassert.Equal(t, int64(0), intrinsicPayout(c, 100_000_000))
	uassert.Equal(t, int64(123_456*pointValue/microPerALE), intrinsicPayout(c, 100_123_456)) // partial: 0.123456 points
	uassert.Equal(t, int64(250_000), intrinsicPayout(c, 105_000_000))
	uassert.Equal(t, int64(250_000), intrinsicPayout(c, 180_000_000)) // capped
	uassert.Equal(t, int64(0), intrinsicPayout(p, 100_000_000))
	uassert.Equal(t, int64(100_000), intrinsicPayout(p, 98_000_000))
	uassert.Equal(t, int64(250_000), intrinsicPayout(p, 50_000_000)) // capped
}

func TestClaim_PaysSettledPositionsAndReleasesReserve(cur realm, t *testing.T) {
	resetMarket()
	lastReveal = demoChain()[0]
	testing.SetRealm(asFunder(10_000_000))
	Fund(cross(cur))
	// Path goes 100 → 101.60 → 99.50 → 102.09, so at tick 3 the 100/105 call
	// spread pays 2.087485 points and the 100/95 put spread pays nothing.
	testing.SetRealm(asUser(alice, 1_000_000))
	Buy(cross(cur), "C100-105@T0003", 4, 1_000_000)
	testing.SetRealm(asUser(alice, 1_000_000))
	Buy(cross(cur), "P100-95@T0003", 2, 1_000_000)
	chain := demoChain()
	for i := 1; i <= 3; i++ {
		testing.SkipHeights(tickBlocks)
		testing.SetRealm(asUser(keeperAddr, 0))
		Tick(cross(cur), chain[i])
		checkInvariants(t)
	}
	c := getSeries("C100-105@T0003")
	uassert.Equal(t, intrinsicPayout(c, priceMicro), c.PayoutPer)
	uassert.True(t, c.PayoutPer > 100_000 && c.PayoutPer < 110_000, "≈2.09 points")
	uassert.Equal(t, int64(0), getSeries("P100-95@T0003").PayoutPer)
	uassert.Equal(t, 4*c.PayoutPer, totalReserved, "only what is owed stays reserved")

	before := balanceOf(alice)
	testing.SetRealm(asUser(alice, 0))
	Claim(cross(cur))
	uassert.Equal(t, before+4*c.PayoutPer, balanceOf(alice))
	uassert.Equal(t, int64(0), totalReserved)
	checkInvariants(t)
	testing.SetRealm(asUser(alice, 0))
	uassert.AbortsContains(t, cur, "nothing to claim", func() { Claim(cross(cur)) })
}

func TestAbandon_RefundsPremiumsOnlyAfterHalt(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asFunder(10_000_000))
	Fund(cross(cur))
	testing.SetRealm(asUser(bob, 1_000_000))
	Buy(cross(cur), "C100-105@T0012", 3, 1_000_000)
	paid := getPosition(bob, "C100-105@T0012").CostBasis

	testing.SetRealm(asUser(carol, 0))
	uassert.AbortsContains(t, cur, "market is alive", func() { Abandon(cross(cur)) })

	testing.SkipHeights(tickBlocks * (haltAfterTicksMissed + 1))
	testing.SetRealm(asUser(bob, 1_000_000))
	uassert.AbortsContains(t, cur, "halted", func() { Buy(cross(cur), "C100-105@T0012", 1, 1_000_000) })
	testing.SetRealm(asUser(carol, 0))
	Abandon(cross(cur))
	checkInvariants(t)
	testing.SetRealm(asUser(keeperAddr, 0))
	uassert.AbortsContains(t, cur, "abandoned", func() { Tick(cross(cur), demoChain()[1]) })

	before := balanceOf(bob)
	testing.SetRealm(asUser(bob, 0))
	Claim(cross(cur))
	uassert.Equal(t, before+paid, balanceOf(bob))
	uassert.Equal(t, int64(0), totalReserved)
	checkInvariants(t)
}

// A 200-tick simulation with pseudo-random trades: every invariant holds
// after every operation, and the vault's balance always matches the flows.
func TestSimulation_InvariantsHoldFor200Ticks(cur realm, t *testing.T) {
	resetMarket()
	const n = 200
	chain := hashChain(sha256.Sum256([]byte("simulation-seed")), n)
	lastReveal = chain[0]
	testing.SetRealm(asFunder(200_000_000))
	Fund(cross(cur))
	start := vaultBalance()
	traders := []address{alice, bob, carol}
	lps := []address{testutils.TestAddress("dave"), testutils.TestAddress("erin")}
	var deposited, withdrawn int64

	rnd := sha256.Sum256([]byte("trades"))
	next := func(m int) int {
		rnd = sha256.Sum256(rnd[:])
		return int(binary.BigEndian.Uint64(rnd[:8]) % uint64(m))
	}

	for i := 1; i <= n; i++ {
		who := traders[next(len(traders))]
		ids := tradableIDs()
		switch next(6) {
		case 0, 1:
			if len(ids) > 0 {
				id := ids[next(len(ids))]
				qty := int64(next(3) + 1)
				testing.SetRealm(asUser(who, 2_000_000))
				Buy(cross(cur), id, qty, 2_000_000)
			}
		case 2:
			if id, qty := heldTradable(who); qty > 0 {
				testing.SetRealm(asUser(who, 0))
				Sell(cross(cur), id, qty, 0)
			}
		case 3:
			if hasClaimable(who) {
				testing.SetRealm(asUser(who, 0))
				Claim(cross(cur))
			}
		case 4:
			lp := lps[next(len(lps))]
			amount := int64(next(20)+1) * 1_000_000
			testing.SetRealm(asUser(lp, amount))
			Deposit(cross(cur))
			deposited += amount
		case 5:
			lp := lps[next(len(lps))]
			held := sharesOf(lp)
			if held == 0 {
				break
			}
			n := held/int64(next(4)+1) + 1
			if n > held {
				n = held
			}
			value := mulDiv(n, houseBook().Equity, totalShares)
			if value > vaultBalance()-totalReserved {
				testing.SetRealm(asUser(lp, 0))
				uassert.AbortsContains(t, cur, "is free right now", func() { Withdraw(cross(cur), n) })
				break
			}
			before := balanceOf(lp)
			testing.SetRealm(asUser(lp, 0))
			Withdraw(cross(cur), n)
			uassert.Equal(t, before+value, balanceOf(lp), "a withdrawal pays exactly the shares' value")
			withdrawn += value
		}
		checkInvariants(t)
		uassert.Equal(t, start+premiumsIn-paidOut+deposited-withdrawn, vaultBalance())

		testing.SkipHeights(tickBlocks)
		testing.SetRealm(asUser(keeperAddr, 0))
		Tick(cross(cur), chain[i])
		checkInvariants(t)
	}
	uassert.Equal(t, int64(n), currentTick)
	// The simulation really traded, sold back and claimed.
	uassert.True(t, premiumsIn > 0 && paidOut > 0, "flows happened")
	uassert.True(t, deposited > 0 && withdrawn > 0, "shareholders came and went")
	for _, who := range traders {
		uassert.True(t, getStats(who).Trades >= 10, "each trader traded")
	}
	t.Logf("premiums in %d, paid out %d, house P&L %d, deposited %d, withdrawn %d", premiumsIn, paidOut, premiumsIn-paidOut, deposited, withdrawn)
}

func tradableIDs() []string {
	var ids []string
	byExpiry.Iterate(padTick(currentTick+1), "", func(_ string, v any) bool {
		v.(*avl.Tree).Iterate("", "", func(id string, _ any) bool {
			ids = append(ids, id)
			return false
		})
		return false
	})
	return ids
}

func heldTradable(who address) (string, int64) {
	var id string
	var qty int64
	positions.Iterate(who.String()+"/", who.String()+"0", func(_ string, v any) bool {
		p := v.(*Position)
		if isTradable(getSeries(p.SeriesID)) {
			id, qty = p.SeriesID, p.Qty
			return true
		}
		return false
	})
	return id, qty
}

func hasClaimable(who address) bool {
	found := false
	positions.Iterate(who.String()+"/", who.String()+"0", func(_ string, v any) bool {
		s := getSeries(v.(*Position).SeriesID)
		found = s.Settled || s.Refundable
		return found
	})
	return found
}
