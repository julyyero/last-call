package lastcall

import (
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
)

// marketWithActivity rings two bells with a few trades in between.
func marketWithActivity(cur realm, t *testing.T) {
	resetMarket()
	lastReveal = demoChain()[0]
	testing.SetRealm(asFunder(10_000_000))
	Fund(cross(cur))
	testing.SetRealm(asUser(alice, 1_000_000))
	Buy(cross(cur), "C100-105@T0012", 2, 1_000_000)
	testing.SetRealm(asUser(bob, 1_000_000))
	Buy(cross(cur), "P100-95@T0003", 1, 1_000_000)
	for i := 1; i <= 2; i++ {
		testing.SkipHeights(tickBlocks)
		testing.SetRealm(asUser(keeperAddr, 0))
		Tick(cross(cur), demoChain()[i])
	}
	testing.SetRealm(asUser(alice, 0))
	Sell(cross(cur), "C100-105@T0012", 1, 0)
}

func TestRender_EveryPageRenders(cur realm, t *testing.T) {
	marketWithActivity(cur, t)
	pages := map[string]string{
		"":                                   "## Pick a side",
		"series/C100-105@T0012":              "## Greeks",
		"series/C100-105@T0012?qty=5&at=104": "What if ALE ends at 104.00?",
		"trader/" + alice.String():           "Realized P&L",
		"house":                              "## Shareholders",
		"leaderboard":                        "Realized P&L",
		"verify":                             "| ✓ |",
		"verify/2":                           "| Check | ✓ |",
		"learn":                              "## 5. Why you can trust the dice",
		"about":                              "Trust model, honestly",
		"nope":                               "Nothing on tap here",
	}
	for path, want := range pages {
		out := Render(path)
		uassert.True(t, strings.Contains(out, want), path+": missing "+want)
		uassert.True(t, strings.Contains(out, "verify everything"), path+": missing footer")
	}
}

func TestRender_BuyLinksCarryTheExactCost(cur realm, t *testing.T) {
	resetMarket()
	out := Render("series/C100-105@T0012")
	uassert.True(t, strings.Contains(out, "func=Buy"), "buy link")
	uassert.True(t, strings.Contains(out, "maxCost=90847"), "exact maxCost")
	uassert.True(t, strings.Contains(out, ".send=90847ugnot"), "exact send")
}

func TestRender_IgnoresHostileInput(cur realm, t *testing.T) {
	resetMarket()
	out := Render("series/C100-105@T0012?qty=<script>&at=999999")
	uassert.False(t, strings.Contains(out, "<script>"), "query echoed")
	uassert.True(t, strings.Contains(out, "**1 contract(s)**"), "bad qty falls back to 1")
	uassert.False(t, strings.Contains(out, "> **What if ALE ends at"), "out-of-range at ignored")
	out = Render("trader/<img src=x>")
	uassert.False(t, strings.Contains(out, "<img"), "address echoed")
}

func TestRender_SettledSeriesShowsResult(cur realm, t *testing.T) {
	marketWithActivity(cur, t)
	for i := 3; i <= 3; i++ {
		testing.SkipHeights(tickBlocks)
		testing.SetRealm(asUser(keeperAddr, 0))
		Tick(cross(cur), demoChain()[i])
	}
	uassert.True(t, strings.Contains(Render("series/P100-95@T0003"), "Settled at tick 3"))
	uassert.True(t, strings.Contains(Render("trader/"+bob.String()), "settled, claim"))
}

func TestFormat_GNOTAndALE(t *testing.T) {
	uassert.Equal(t, "0.0908", fmtGNOT(90847))
	uassert.Equal(t, "-1.2500", fmtGNOT(-1_250_000))
	uassert.Equal(t, "101.60", fmtALE(101_596_324))
	uassert.Equal(t, "+178.00%", fmtPct(178, 100))
	uassert.True(t, isAddress(alice.String()))
	uassert.False(t, isAddress("g1short"))
}
