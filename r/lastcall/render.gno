package lastcall

// Render is a minimal page until the full gnoweb UI lands (Phase 6).
func Render(_ string) string {
	return "# 🍺 Last Call\n\nALE " + itoa(priceMicro) + " micro-ALE, tick " + itoa(currentTick)
}
