package lastcall

import (
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
)

func TestDeposit_FirstAtParThenAtShareValue(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asUser(carol, 10_000_000))
	Deposit(cross(cur))
	uassert.Equal(t, int64(10_000_000), sharesOf(carol), "first deposit mints at par")

	// A trade moves the house's equity; the next deposit pays the new value.
	testing.SetRealm(asUser(alice, 1_000_000))
	Buy(cross(cur), "C100-105@T0012", 5, 1_000_000)
	eq := houseBook().Equity
	want := mulDiv(5_000_000, totalShares, eq)
	testing.SetRealm(asUser(bob, 5_000_000))
	Deposit(cross(cur))
	uassert.Equal(t, want, sharesOf(bob))
	uassert.Equal(t, int64(10_000_000)+want, totalShares)
	checkInvariants(t)
}

func TestDeposit_RejectsNoCoins(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asUser(carol, 0))
	uassert.AbortsContains(t, cur, "attach some ugnot", func() { Deposit(cross(cur)) })
}

func TestWithdraw_PaysShareValue(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asUser(carol, 10_000_000))
	Deposit(cross(cur))
	testing.SetRealm(asUser(alice, 1_000_000))
	Buy(cross(cur), "P100-95@T0012", 3, 1_000_000)

	half := sharesOf(carol) / 2
	want := mulDiv(half, houseBook().Equity, totalShares)
	before := balanceOf(carol)
	testing.SetRealm(asUser(carol, 0))
	Withdraw(cross(cur), half)
	uassert.Equal(t, before+want, balanceOf(carol))
	uassert.Equal(t, sharesOf(carol), totalShares)
	checkInvariants(t)

	uassert.AbortsContains(t, cur, "you hold", func() { Withdraw(cross(cur), totalShares+1) })
	uassert.AbortsContains(t, cur, "you hold", func() { Withdraw(cross(cur), 0) })
}

func TestWithdraw_NeverTouchesTheReserve(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asUser(carol, 10_000_000))
	Deposit(cross(cur))
	testing.SetRealm(asUser(alice, 10_000_000))
	Buy(cross(cur), "C100-105@T0036", 40, 10_000_000)
	free := vaultBalance() - totalReserved
	testing.SetRealm(asUser(carol, 0))
	// Equity counts open bets at fair value, below their reserved max payout,
	// so all of it is not free.
	uassert.True(t, mulDiv(sharesOf(carol), houseBook().Equity, totalShares) > free, "test setup")
	uassert.AbortsContains(t, cur, "is free right now", func() { Withdraw(cross(cur), sharesOf(carol)) })
	checkInvariants(t)
}

func TestWithdraw_AfterLastCallOnlyWithoutOpenRisk(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asUser(carol, 10_000_000))
	Deposit(cross(cur))
	testing.SkipHeights(tickBlocks)
	testing.SetRealm(asUser(carol, 0))
	Withdraw(cross(cur), 1_000) // nothing open: the mark is exact

	resetMarket()
	testing.SetRealm(asUser(carol, 10_000_000))
	Deposit(cross(cur))
	testing.SetRealm(asUser(alice, 1_000_000))
	Buy(cross(cur), "C100-105@T0012", 1, 1_000_000)
	testing.SkipHeights(tickBlocks)
	testing.SetRealm(asUser(carol, 0))
	uassert.AbortsContains(t, cur, "last call has passed", func() { Withdraw(cross(cur), 1_000) })
}

func TestRetire_ClosesTheBarButNotTheExits(cur realm, t *testing.T) {
	resetMarket()
	lastReveal = demoChain()[0]
	testing.SetRealm(asUser(carol, 10_000_000))
	Deposit(cross(cur))
	testing.SetRealm(asUser(alice, 1_000_000))
	Buy(cross(cur), "C100-105@T0003", 2, 1_000_000)

	testing.SetRealm(asUser(alice, 0))
	uassert.AbortsContains(t, cur, "only the admin", func() { Retire(cross(cur)) })
	testing.SetRealm(asUser(adminAddr, 0))
	Retire(cross(cur))

	testing.SetRealm(asUser(bob, 1_000_000))
	uassert.AbortsContains(t, cur, "closing for good", func() { Buy(cross(cur), "C100-105@T0012", 1, 1_000_000) })
	testing.SetRealm(asUser(bob, 1_000_000))
	uassert.AbortsContains(t, cur, "closing for good", func() { Deposit(cross(cur)) })
	testing.SetRealm(asUser(alice, 0))
	Sell(cross(cur), "C100-105@T0003", 1, 0) // exits still work

	n := series.Size()
	for i := 1; i <= 3; i++ {
		testing.SkipHeights(tickBlocks)
		testing.SetRealm(asUser(keeperAddr, 0))
		Tick(cross(cur), demoChain()[i])
	}
	uassert.Equal(t, n, series.Size(), "no new listings once retired")
	checkInvariants(t)
}

func TestMulDiv_NoOverflowInTheProduct(cur realm, t *testing.T) {
	big := int64(1) << 62
	uassert.Equal(t, big, mulDiv(big, big, big))
	uassert.Equal(t, int64(3), mulDiv(7, 3, 7))
	uassert.Equal(t, int64(2), mulDiv(5, 1, 2), "rounds down")
	uassert.PanicsContains(t, cur, "overflow", func() { mulDiv(big, big, 1) })
}

func TestRender_HouseAndStake(cur realm, t *testing.T) {
	resetMarket()
	testing.SetRealm(asUser(carol, 10_000_000))
	Deposit(cross(cur))
	uassert.True(t, strings.Contains(Render("house"), "| 10 | 100.00% |"), "shareholder row")
	out := Render("trader/" + carol.String())
	uassert.True(t, strings.Contains(out, "Your slice of the house"), "stake shown")
	uassert.True(t, strings.Contains(out, "func=Withdraw&n=10000000"), "withdraw all link")
}
