package lastcall

import (
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
)

func TestGetters_ExposeQuotesSeriesAndHistory(cur realm, t *testing.T) {
	resetMarket()
	lastReveal = demoChain()[0]
	ask, bid, ok := Quote("C100-105@T0012")
	uassert.True(t, ok)
	uassert.Equal(t, int64(90847), ask)
	uassert.Equal(t, int64(84266), bid)
	_, _, ok = Quote("nope")
	uassert.False(t, ok)
	uassert.True(t, strings.HasPrefix(TradableSeries(), "C100-105@T0003,"), TradableSeries())

	testing.SkipHeights(tickBlocks)
	testing.SetRealm(asUser(keeperAddr, 0))
	Tick(cross(cur), demoChain()[1])
	line := strings.Split(History(1, 10), " ")
	uassert.Equal(t, "1", line[0])
	uassert.Equal(t, demoChain()[1], line[2])
}
