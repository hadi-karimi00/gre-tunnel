#!/usr/bin/env bash
# Prepare a complete offline install from a clean committed checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -z $(git status --porcelain --untracked-files=normal) ]] || { echo 'Use a clean checkout.'; exit 1; }
bash build.sh
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
git archive --prefix=gre-tunnel/ HEAD | tar xf - -C "$stage"
mkdir -p "$stage/gre-tunnel/bin"
cp bin/{gozar,gozar-engine,gozar-zlmk,SHA256SUMS} "$stage/gre-tunnel/bin/"
mkdir -p dist
tar -C "$stage" -czf "dist/gre-tunnel-$(uname -m).tar.gz" gre-tunnel
sha256sum "dist/gre-tunnel-$(uname -m).tar.gz"
