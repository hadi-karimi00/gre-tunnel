#!/usr/bin/env bash
# Builds the release assets into dist/: static linux/amd64, linux/arm64 and linux/arm (armv7) binaries,
# the kernel helper, the systemd units, lightweight per-arch + universal offline bundles,
# and SHA256SUMS, which install.sh verifies.
# GitHub Actions runs this when a v* tag is pushed and attaches dist/* to the release.
# Usage: scripts/build-release.sh [version]
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
VERSION="${1:-$(sed -n 's/^var Version = "\(.*\)"/\1/p' pkg/version/version.go)}"
VERSION="${VERSION#v}"
if [[ ! "${VERSION}" =~ ^[0-9]+\.[0-9]+\.[0-9]+([+-][A-Za-z0-9][A-Za-z0-9.-]*)?$ ]]; then
    printf 'Invalid release version: %s\n' "${VERSION}" >&2
    exit 2
fi
LDFLAGS="-s -w -X gozar/pkg/version.Version=${VERSION}"

mkdir -p dist
if [[ -n $(ls -A dist) ]]; then echo "Use an empty dist directory"; exit 1; fi
mkdir -p dist
# Asset name, then GOARCH and GOARM.
for target in "amd64 amd64 -" "arm64 arm64 -" "armv7 arm 7"; do
    read -r name goarch goarm <<< "${target}"
    [[ "${goarm}" == "-" ]] && goarm=""
    CGO_ENABLED=0 GOOS=linux GOARCH="${goarch}" GOARM="${goarm}" go build -trimpath -ldflags="${LDFLAGS}" -o "dist/gozar-linux-${name}" ./cmd/gozar
    CGO_ENABLED=0 GOOS=linux GOARCH="${goarch}" GOARM="${goarm}" go build -trimpath -ldflags="${LDFLAGS}" -o "dist/gozar-engine-linux-${name}" ./cmd/gozar-engine
done
cp scripts/gozar-kernel.sh systemd/gozar{,@,-engine@,-agent,-watchdog@}.service pkg/localproxy/gozar-proxy.service install.sh dist/
(cd dist && sha256sum gozar-linux-* gozar-engine-linux-* gozar-kernel.sh ./*.service install.sh | sed 's#  \./#  #' > SHA256SUMS)

pack_zip() {
    local stage_dir="$1" out_zip="$2"
    if command -v zip >/dev/null 2>&1; then
        (cd "${stage_dir}" && zip -9 -rq "${out_zip}" gozar-offline)
    else
        python3 - "${stage_dir}" "${out_zip}" <<'PYTHON'
import os
import stat
import sys
import zipfile

stage, out_zip = sys.argv[1], sys.argv[2]
root = os.path.join(stage, "gozar-offline")
with zipfile.ZipFile(out_zip, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for name in sorted(os.listdir(root)):
        full = os.path.join(root, name)
        st = os.stat(full)
        zi = zipfile.ZipInfo(f"gozar-offline/{name}")
        zi.compress_type = zipfile.ZIP_DEFLATED
        zi.external_attr = (stat.S_IMODE(st.st_mode) & 0xFFFF) << 16
        with open(full, "rb") as fh:
            zf.writestr(zi, fh.read())
PYTHON
    fi
}

make_offline_bundle() {
    local label="$1" zip_name="$2" tgz_name="$3"
    shift 3
    local stage bundle_dir
    stage="$(mktemp -d)"
    bundle_dir="${stage}/gozar-offline"
    mkdir -p "${bundle_dir}"
    cp dist/gozar-kernel.sh dist/*.service LICENSE NOTICE "${bundle_dir}/"
    local a
    for a in "$@"; do
        cp "dist/gozar-linux-${a}" "dist/gozar-engine-linux-${a}" "${bundle_dir}/"
    done
    chmod 0755 "${bundle_dir}"/gozar-linux-* "${bundle_dir}"/gozar-engine-linux-* "${bundle_dir}/gozar-kernel.sh"
    chmod 0644 "${bundle_dir}"/*.service
    cat > "${bundle_dir}/OFFLINE.txt" <<EOF
Gozar v${VERSION} — Offline Bundle (${label})

This archive updates the main panel and network engine on an existing installation.
Use the fleet update form. For initial setup and updates to ZLMK or local helpers,
use the full source tree with build.sh and install.sh as documented in README.md.
EOF
    (cd "${bundle_dir}" && sha256sum gozar-linux-* gozar-engine-linux-* gozar-kernel.sh ./*.service OFFLINE.txt LICENSE NOTICE | sed 's#  \./#  #' > SHA256SUMS)
    pack_zip "${stage}" "${PWD}/dist/${zip_name}"
    if [[ -n "${tgz_name}" ]]; then
        tar -C "${stage}" -czf "${PWD}/dist/${tgz_name}" gozar-offline
    fi
    rm -rf "${stage}"
}

# Lightweight per-architecture offline bundles.
make_offline_bundle "linux/amd64" "gozar-offline-amd64.zip" "gozar-offline-amd64.tar.gz" amd64
make_offline_bundle "linux/arm64" "gozar-offline-arm64.zip" "gozar-offline-arm64.tar.gz" arm64
make_offline_bundle "linux/armv7" "gozar-offline-armv7.zip" "gozar-offline-armv7.tar.gz" armv7
# Universal all-architecture bundle for mixed/unknown CPUs.
make_offline_bundle "linux/amd64, linux/arm64, linux/armv7" "gozar-offline.zip" "gozar-offline.tar.gz" amd64 arm64 armv7

(cd dist && sha256sum gozar-offline-*.zip gozar-offline-*.tar.gz gozar-offline.zip gozar-offline.tar.gz >> SHA256SUMS)
cat dist/SHA256SUMS
