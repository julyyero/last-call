#!/usr/bin/env bash
# Smoke test against a live deployment from a throwaway key:
# render the Pit, buy 1 contract, sell it back. Claim is checked later by hand
# (or by Barnaby) once a series expires.
# Usage: REALM_PATH=gno.land/r/g1.../lastcall/v3 KEY=smoke scripts/smoke.sh
set -euo pipefail
REMOTE="${REMOTE:-https://rpc.onyx.testnets.gno.land:443}"
CHAIN_ID="${CHAIN_ID:-onyx-1}"
: "${REALM_PATH:?}" "${KEY:?}"
q() { gnokey query vm/qeval -data "$REALM_PATH.$1" -remote "$REMOTE" | sed -n 's/^data: //p;/^(/p'; }
call() { gnokey maketx call -pkgpath "$REALM_PATH" -gas-wanted 50000000 -gas-fee 50000ugnot \
  -chainid "$CHAIN_ID" -remote "$REMOTE" -broadcast "$@" "$KEY"; }

gnokey query vm/qrender -data "$REALM_PATH:" -remote "$REMOTE" | head -5
ID=$(q 'TradableSeries()' | tr -d '()"' | sed 's/ string//' | cut -d, -f1)
ASK=$(q "Quote(\"$ID\")" | head -1 | tr -d '(' | cut -d' ' -f1)
echo "buying 1 × $ID at $ASK ugnot"
call -func Buy -args "$ID" -args 1 -args "$ASK" -send "${ASK}ugnot"
echo "selling it back"
call -func Sell -args "$ID" -args 1 -args 0
