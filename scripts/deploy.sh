#!/usr/bin/env bash
# Deploys p/optmath then r/lastcall under the admin's namespace.
# Usage: ADMIN_ADDR=g1... KEEPER_ADDR=g1... BOT_ADDR=g1... ANCHOR=<hex> scripts/deploy.sh
# Optional: REMOTE, CHAIN_ID, KEY (gnokey key name), GAS_PKG, GAS_REALM,
# FUND_UGNOT (ugnot deposited for house shares after deploying).
# gnokey asks for the key's password for each transaction.
set -euo pipefail
REMOTE="${REMOTE:-https://rpc.onyx.testnets.gno.land:443}"
CHAIN_ID="${CHAIN_ID:-onyx-1}"
KEY="${KEY:-lastcall-admin}"
GAS_PKG="${GAS_PKG:-30000000}"
GAS_REALM="${GAS_REALM:-180000000}"
OUT="$(mktemp -d)/build"

"$(dirname "$0")/build.sh" "$OUT"

addpkg() { # path dir gas
  gnokey maketx addpkg -pkgpath "$1" -pkgdir "$2" \
    -gas-wanted "$3" -gas-fee "$(( $3 / 1000 ))ugnot" \
    -chainid "$CHAIN_ID" -remote "$REMOTE" -broadcast "$KEY"
}

if [[ "${SKIP_PKG:-}" != "1" ]]; then
  addpkg "gno.land/p/$ADMIN_ADDR/optmath/v1" "$OUT/p/optmath" "$GAS_PKG"
fi
addpkg "gno.land/r/$ADMIN_ADDR/lastcall/v3" "$OUT/r/lastcall" "$GAS_REALM"
echo "deployed: gno.land/r/$ADMIN_ADDR/lastcall/v3"

if [[ -n "${FUND_UGNOT:-}" ]]; then
  gnokey maketx call -pkgpath "gno.land/r/$ADMIN_ADDR/lastcall/v3" -func Deposit -send "${FUND_UGNOT}ugnot" \
    -gas-wanted 20000000 -gas-fee 20000ugnot -chainid "$CHAIN_ID" -remote "$REMOTE" -broadcast "$KEY"
  echo "deposited into the house: $FUND_UGNOT ugnot"
fi
