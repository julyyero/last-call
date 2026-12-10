#!/usr/bin/env bash
# Builds a deployable copy of the packages with the real addresses, anchor and
# namespace. Same code, only the constants marked "replaced at deploy time"
# change. Tests are not shipped.
#
# Usage: ADMIN_ADDR=g1... KEEPER_ADDR=g1... BOT_ADDR=g1... ANCHOR=<hex> [NS=<namespace>] scripts/build.sh <outdir>
set -euo pipefail
: "${ADMIN_ADDR:?}" "${KEEPER_ADDR:?}" "${BOT_ADDR:?}" "${ANCHOR:?}"
NS="${NS:-$ADMIN_ADDR}"
OUT="${1:?output dir}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[[ "$ANCHOR" =~ ^[0-9a-f]{64}$ ]] || { echo "ANCHOR must be 64 lowercase hex chars" >&2; exit 1; }

rm -rf "$OUT" && mkdir -p "$OUT/p" "$OUT/r"
cp -R "$ROOT/p/optmath" "$OUT/p/optmath"
cp -R "$ROOT/r/lastcall" "$OUT/r/lastcall"
find "$OUT" -name '*_test.gno' -delete
rm -rf "$OUT/r/lastcall/filetests"
touch "$OUT/gnowork.toml"

for f in $(grep -rl 'gno.land/[pr]/lastcall/' "$OUT"); do
  sed -i.bak -e "s#gno.land/p/lastcall/optmath/v1#gno.land/p/$NS/optmath/v1#g" \
             -e "s#gno.land/r/lastcall/lastcall/v1#gno.land/r/$NS/lastcall/v1#g" "$f"
done
P="$OUT/r/lastcall/params.gno"
sed -i.bak -E -e "s#^const anchor = \"[0-9a-f]{64}\"#const anchor = \"$ANCHOR\"#" \
  -e "s#adminAddr  address = \"[^\"]*\"#adminAddr  address = \"$ADMIN_ADDR\"#" \
  -e "s#keeperAddr address = \"[^\"]*\"#keeperAddr address = \"$KEEPER_ADDR\"#" \
  -e "s#botAddr    address = \"[^\"]*\"#botAddr    address = \"$BOT_ADDR\"#" "$P"
find "$OUT" -name '*.bak' -delete

grep -q "$ANCHOR" "$P" && grep -q "$ADMIN_ADDR" "$P" && grep -q "$KEEPER_ADDR" "$P" && grep -q "$BOT_ADDR" "$P" || { echo "substitution failed" >&2; exit 1; }
echo "built $OUT (namespace $NS)"
