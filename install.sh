#!/usr/bin/env bash
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo 'Run sudo bash install.sh'; exit 1; }
[[ -d /run/systemd/system ]] || { echo 'systemd required'; exit 1; }
base_dir=$(cd "$(dirname "${BASH_SOURCE[0]:-/dev/stdin}")" && pwd)
cd "$base_dir"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
if [[ ! -f tasks.py || ! -f gre-tunnel.sh || ! -f systemd/gozar.service ]]; then
    [[ ${1:-} != --offline ]] || { echo 'Missing offline package'; exit 1; }
    curl -fsSL --retry 2 https://codeload.github.com/hadi-karimi00/gre-tunnel/tar.gz/refs/heads/main -o "$work/src.tgz"
    mkdir "$work/src"
    tar -xf "$work/src.tgz" --strip-components=1 -C "$work/src"
    bash "$work/src/install.sh" "$@"
    exit
fi
mode=${1:---full}
link=
access=
if [[ "$mode" == --public ]]; then
    access=${2:?Pass the public IPv4 of this server}
    mode=--offline
elif [[ "$mode" == --local ]]; then
    access=local
    mode=--offline
fi
if [[ "$mode" == --apply-link ]]; then mode=--full; link=${2:?Missing link}; fi
case "$mode" in --full|--gre-only|--offline) ;; *) echo 'install.sh [--public IPv4|--local|--full|--gre-only|--offline|--apply-link LINK]'; exit 2;; esac
echo '8eb5909de31113716f977b96e1ceb865b59c3b996f153209898a4d12ae58d5ab  gre-tunnel.sh' | sha256sum -c -
if [[ "$mode" != --offline ]]; then
    apt-get update
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-remove python3 iproute2 iputils-ping kmod iptables openssl curl ca-certificates procps cron
    if [[ "$mode" == --full ]]; then
        DEBIAN_FRONTEND=noninteractive apt-get install -y --no-remove wireguard-tools
    fi
fi
case "$(uname -m)" in
    x86_64) arch=amd64;;
    aarch64) arch=arm64;;
    *) echo 'Supported CPUs: amd64, arm64' >&2; exit 1;;
esac
artifacts="$base_dir/bin"
if [[ "${GOZAR_BUILD_FROM_SOURCE:-0}" == 1 && "$mode" != --offline ]]; then
    bash build.sh
elif [[ -z "$access" && "$mode" == --offline && -f bin/SHA256SUMS ]]; then
    echo 'Using locally built offline package'
elif [[ -s "prebuilt/linux-$arch.tar.gz" ]]; then
    echo "Using bundled Linux $arch programs (no Go download)"
    sha256sum -c "prebuilt/linux-$arch.sha256"
    artifacts="$work/programs"
    mkdir "$artifacts"
    tar -xzf "prebuilt/linux-$arch.tar.gz" -C "$artifacts" gozar gozar-engine gozar-zlmk SHA256SUMS
elif [[ "$mode" == --offline ]]; then
    echo "Missing offline programs for $arch" >&2
    exit 1
else
    bash build.sh
fi
(cd "$artifacts" && sha256sum -c SHA256SUMS)
python3 -c 'import sys; assert sys.version_info >= (3,9)'
for tool in ip ping openssl systemctl; do command -v "$tool" >/dev/null; done
install -d -m755 /opt/gozar /usr/local/lib/gozar
install -d -m700 /etc/gozar /etc/gozar/frp /etc/gozar/tunnels /etc/gozar/zlmk
install -m644 native.py speed.py frp.py broken.py zlmk.py tasks.py gre-tunnel.sh /opt/gozar/
install -m644 LICENSE NOTICE /usr/local/lib/gozar/
install -m755 scripts/gozar-kernel.sh /usr/local/lib/gozar/gozar-kernel
install -m755 scripts/gozar-watchdog.sh /usr/local/lib/gozar/gozar-watchdog
install -m644 systemd/*.service systemd/*.timer pkg/localproxy/gozar-proxy.service /etc/systemd/system/
for file in gozar gozar-engine gozar-zlmk; do
    install -m755 "$artifacts/$file" "/usr/local/bin/$file.new"
    mv -f "/usr/local/bin/$file.new" "/usr/local/bin/$file"
done
# Preserve the previous local login key on an upgrade, never overwrite a configured login.
if [[ ! -f /etc/gozar/state.json && -s /etc/gozar/token ]]; then
    python3 - <<'PY'
import os,re,json
from pathlib import Path
os.umask(0o077)
key=Path('/etc/gozar/token').read_text().strip()
if re.fullmatch('[a-f0-9]{64}',key):
    with open('/etc/gozar/state.json','x') as out: json.dump({'panel_code':key,'panel_port':9467,'tunnels':[]},out)
PY
fi
for side in frps frpc; do
    unit=/etc/systemd/system/gozar-$side@.service
    cat > "$unit" <<EOF
[Unit]
Description=Gozar $side %i
Wants=network-online.target
After=network-online.target
[Service]
DynamicUser=yes
IPAccounting=yes
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
LoadCredential=settings.toml:/etc/gozar/frp/%i/settings.toml
LoadCredential=server.crt:/etc/gozar/frp/%i/server.crt
ExecStart=/opt/gozar/$side -c %d/settings.toml
Restart=on-failure
RestartSec=5
[Install]
WantedBy=multi-user.target
EOF
    if [[ "$side" == frps ]]; then
        sed -i '/^\[Service\]/a LoadCredential=server.key:/etc/gozar/frp/%i/server.key' "$unit"
    fi
done

systemctl daemon-reload
if [[ -n "$access" ]]; then
    systemctl stop gozar.service gozar-agent.service
    if ! /usr/local/bin/gozar access >/dev/null || ! python3 -I scripts/panel-access.py "$access"; then
        systemctl start gozar.service gozar-agent.service
        exit 1
    fi
else
    /usr/local/bin/gozar access >/dev/null
fi
systemctl enable gozar.service
systemctl restart gozar.service
if [[ "$mode" != --gre-only ]]; then
    systemctl enable gozar-agent.service
    systemctl restart gozar-agent.service
fi
systemctl is-active gozar.service
if [[ -n "$access" && "$access" != local ]]; then
    port=$(python3 -c 'import json; print(int(json.load(open("/etc/gozar/state.json")).get("panel_port",9467)))')
    if command -v ufw >/dev/null && LC_ALL=C ufw status | grep -q '^Status: active'; then
        ufw allow "$port/tcp" comment 'Gozar HTTPS'
    fi
    echo "Allow TCP $port in the provider firewall. Verify the SHA256 certificate fingerprint before login."
fi
echo 'Login: sudo gozar access'
if [[ -n "$link" ]]; then /usr/local/bin/gozar apply-link "$link"; fi
if [[ "$mode" == --gre-only ]]; then exit 0; fi
if [[ "$mode" == --offline && ! -f frp_0.73.0_linux_amd64.tar.gz && ! -f frp_0.73.0_linux_arm64.tar.gz ]]; then
    echo 'FRP skipped, no archive provided.'
    exit 0
fi
case "$(uname -m)" in
    x86_64) arch=amd64; digest=9fdf16309634dcee8ef9158de71384a923b7d0ddaa9a20bce86bcbab4d79a32e;;
    aarch64) arch=arm64; digest=c90ec4f6d315ec016f238b30057bf1040346b3d6105ac1e09e4ac350a9cd2efa;;
    *) echo 'Optional engines require amd64 or arm64'; exit 1;;
esac
base="frp_0.73.0_linux_$arch"
if [[ "$mode" == --offline ]]; then
    cp "$base.tar.gz" "$work/frp.tgz"
else
    if ! curl -fsSL --retry 2 --connect-timeout 12 --max-time 90 "https://github.com/fatedier/frp/releases/download/v0.73.0/$base.tar.gz" -o "$work/frp.tgz"; then
        echo "Optional FRP download failed. Gozar is running. Use sudo /usr/local/bin/gozar access" >&2
        exit 0
    fi
fi
echo "$digest  $work/frp.tgz" | sha256sum -c -
tar -xzf "$work/frp.tgz" -C "$work" "$base/frps" "$base/frpc"
for f in frps frpc; do
    install -m755 "$work/$base/$f" "/opt/gozar/$f.new"
    mv -f "/opt/gozar/$f.new" "/opt/gozar/$f"
done
