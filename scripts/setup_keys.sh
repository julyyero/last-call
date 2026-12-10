#!/usr/bin/env bash
# One-time setup, run by a human in a terminal (never by CI):
#  1. creates the three testnet keys (lastcall-admin, lastcall-keeper, barnaby),
#     showing each recovery phrase once so you can write it on paper;
#  2. stores what the GitHub Actions keeper needs as repository secrets,
#     straight from this terminal (nothing is written to disk or logs);
#  3. prints the three addresses to fund at https://faucet.gno.land.
set -euo pipefail
REPO="${REPO:-julyyero/last-call}"
SEED_FILE="${SEED_FILE:-secrets/seed.hex}"
export PATH="$HOME/.local/gno/bin:$PATH"

[ -f "$SEED_FILE" ] || { echo "missing $SEED_FILE: run node scripts/gen_chain.ts first" >&2; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "run: gh auth login" >&2; exit 1; }

read -r -s -p "Choose a password for the three keys on this computer: " PW; echo
read -r -s -p "Repeat it: " PW2; echo
[ "$PW" = "$PW2" ] || { echo "passwords differ" >&2; exit 1; }

addr_of() { gnokey list 2>/dev/null | grep -E "^[0-9]+\. $1 " | grep -o 'addr: g1[a-z0-9]*' | cut -d' ' -f2; }

make_key() { # name secret_name
  if [ -n "$(addr_of "$1")" ]; then
    echo "• $1 already exists, kept as is (its GitHub secret is not changed)."
    return
  fi
  local m
  m="$(gnokey generate 2>/dev/null | tail -1)"
  clear
  echo "================ $1 ================"
  echo "Write this recovery phrase on paper. It is shown only once."
  echo
  echo "  $m"
  echo
  read -r -p "Press Enter once it is written down... " _
  clear
  printf '%s\n%s\n%s\n' "$m" "$PW" "$PW" | gnokey add -recover -insecure-password-stdin "$1" >/dev/null
  if [ -n "$2" ]; then
    printf '%s' "$m" | gh secret set "$2" -R "$REPO" >/dev/null
    echo "• $1 created, and stored in GitHub as $2."
  else
    echo "• $1 created (stays only on this computer)."
  fi
  m=""
}

make_key lastcall-admin ""
make_key lastcall-keeper KEEPER_MNEMONIC
make_key barnaby BOT_MNEMONIC

# The CI keeper encrypts its throwaway keybase with a random password.
openssl rand -hex 24 | tr -d '\n' | gh secret set KEY_PASSWORD -R "$REPO" >/dev/null
tr -d '\n' < "$SEED_FILE" | gh secret set CHAIN_SEED_HEX -R "$REPO" >/dev/null
echo "• Chain seed and CI password stored in GitHub."

echo
echo "Fund these at https://faucet.gno.land (network: Onyx):"
echo "  lastcall-admin   $(addr_of lastcall-admin)   (~150 GNOT)"
echo "  lastcall-keeper  $(addr_of lastcall-keeper)  (~50 GNOT)"
echo "  barnaby          $(addr_of barnaby)          (~20 GNOT)"
echo
echo "Also copy $SEED_FILE somewhere offline (password manager or USB key)."
