package lastcall

import (
	"chain"
	"chain/banker"
	"chain/runtime"
	"testing"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/testutils/v0"
)

var (
	alice = testutils.TestAddress("alice")
	bob   = testutils.TestAddress("bob")
	carol = testutils.TestAddress("carol")
)

// resetMarket puts the market back to its deploy state. The vault keeps its
// coins: tests only rely on balances relative to their own start.
func resetMarket() {
	currentTick = 0
	lastReveal = anchor
	priceMicro = s0Micro
	lastTickHeight = runtime.ChainHeight()
	totalReserved, premiumsIn, paidOut = 0, 0, 0
	series, byExpiry, positions, traderIndex, stats = avl.NewTree(), avl.NewTree(), avl.NewTree(), avl.NewTree(), avl.NewTree()
	history = avl.NewTree()
	abandoned, paused, retired = false, false, false
	shares, totalShares = avl.NewTree(), 0
	listSeries(firstExpiry)
	listSeries(shortExpiry)
	listSeries(longExpiry)
}

func ugnot(n int64) chain.Coins { return chain.Coins{{denom, n}} }

func balanceOf(a address) int64 {
	return banker.NewReadonlyBanker().GetCoins(a).AmountOf(denom)
}

// asUser prepares the next crossing call to come from a user with these
// coins attached (credited to the vault, as the chain does for a MsgCall with
// -send). It returns the user realm, which the test must pass to
// testing.SetRealm itself: SetRealm applies to the calling frame.
func asUser(who address, send int64) runtime.Realm {
	testing.SetOriginCaller(who)
	if send > 0 {
		testing.IssueCoins(vaultAddr, ugnot(send))
		testing.SetOriginSend(ugnot(send))
	} else {
		testing.SetOriginSend(nil)
	}
	return testing.NewUserRealm(who)
}

// asFunder prepares a Fund call that attaches amount.
func asFunder(amount int64) runtime.Realm {
	return asUser(testutils.TestAddress("funder"), amount)
}

// checkInvariants recomputes I1–I4 from scratch.
func checkInvariants(t *testing.T) {
	t.Helper()
	// I1
	if vaultBalance() < totalReserved {
		t.Fatalf("I1: vault %d < reserved %d", vaultBalance(), totalReserved)
	}
	// I3
	held := map[string]int64{}
	positions.Iterate("", "", func(_ string, v any) bool {
		p := v.(*Position)
		held[p.SeriesID] += p.Qty
		return false
	})
	var want int64
	series.Iterate("", "", func(id string, v any) bool {
		s := v.(*Series)
		if held[id] != s.OpenQty {
			t.Fatalf("I3: %s positions %d != open %d", id, held[id], s.OpenQty)
		}
		// I2
		if s.Settled && !s.Refundable {
			want += s.OpenQty * s.PayoutPer
		} else {
			want += s.OpenQty * s.MaxPayout()
		}
		// I4
		if isTradable(s) {
			ask, bid := quote(s)
			if !(0 <= bid && bid < ask && ask <= s.MaxPayout()) {
				t.Fatalf("I4: %s bid %d ask %d max %d", id, bid, ask, s.MaxPayout())
			}
		}
		return false
	})
	// I6: shares add up.
	var sum int64
	shares.Iterate("", "", func(_ string, v any) bool {
		sum += v.(int64)
		return false
	})
	if sum != totalShares {
		t.Fatalf("I6: shares sum %d != totalShares %d", sum, totalShares)
	}
	if want != totalReserved {
		t.Fatalf("I2: recomputed reserve %d != totalReserved %d", want, totalReserved)
	}
}
