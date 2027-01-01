#!/usr/bin/env bash
# Build the three Gozar programs directly from this checkout.
set -euo pipefail
cd "$(dirname "$0")"
case "$(uname -m)" in
  x86_64) arch=amd64; hash=ccfe7ae822d2c2f41f4fe7c956199967a4dac22d0ee0d2b2bfdb440aab3b20c5;;
  aarch64) arch=arm64; hash=3f4227ce7b206a513e794f1393adb473a07b46e94d18bd15d1c684bbb7319797;;
  *) echo 'Build on amd64 or arm64'; exit 1;;
esac
export CGO_ENABLED=0 GOTOOLCHAIN=local
if ! go version 2>/dev/null | grep -q 'go1.26.10 '; then
  temp=$(mktemp -d)
  trap 'rm -rf -- "$temp"' EXIT
  curl -fsSL --retry 3 "https://go.dev/dl/go1.26.10.linux-$arch.tar.gz" -o "$temp/go.tgz"
  echo "$hash  $temp/go.tgz" | sha256sum -c -
  tar -xzf "$temp/go.tgz" -C "$temp"
  export GOROOT="$temp/go" PATH="$temp/go/bin:$PATH"
fi
mkdir -p bin
go mod download
go mod verify
for target in gozar gozar-engine gozar-zlmk; do
  go build -mod=readonly -trimpath -ldflags '-s -w' -o "bin/$target" "./cmd/$target"
done
(cd bin; sha256sum gozar gozar-engine gozar-zlmk > SHA256SUMS)
