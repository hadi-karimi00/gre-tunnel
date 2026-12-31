#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[[ $EUID -eq 0 ]] || { echo 'Run sudo bash install.sh'; exit 1; }
[[ -d /run/systemd/system ]] || { echo 'systemd required'; exit 1; }
mode=${1:---full}
case "$mode" in --full|--gre-only|--offline) ;; *) echo 'install.sh [--full|--gre-only|--offline]'; exit 2;; esac
echo '8eb5909de31113716f977b96e1ceb865b59c3b996f153209898a4d12ae58d5ab  gre-tunnel.sh' | sha256sum -c -
if [[ "$mode" != --offline ]]; then
    apt-get update
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-remove python3 iproute2 iputils-ping kmod iptables openssl curl ca-certificates
    if [[ "$mode" == --full ]]; then
        DEBIAN_FRONTEND=noninteractive apt-get install -y --no-remove wireguard-tools
    fi
fi
python3 -c 'import sys; assert sys.version_info >= (3,9)'
for tool in ip ping openssl systemctl; do command -v "$tool" >/dev/null; done
install -d -m755 /opt/gozar /opt/gozar/web
install -d -m700 /etc/gozar /etc/gozar/frp
install -m644 native.py speed.py engine.py frp.py broken.py gateway.py server.py gre-tunnel.sh /opt/gozar/
install -m644 web/{index.html,guide.html,guide-en.html,guide-en.js,link.js,locale.js,style.css,panel.css,app.js,methods.js,guide.js,font.woff2,OFL.txt} /opt/gozar/web/
if [[ ! -s /etc/gozar/token ]]; then
    (umask 077; openssl rand -hex 32 > /etc/gozar/token)
fi
install -m644 gozar.service /etc/systemd/system/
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
systemctl enable gozar.service
systemctl restart gozar.service
echo 'Gozar: ssh -NT -L 9467:127.0.0.1:9467 USER@SERVER'
echo 'Open http://127.0.0.1:9467 and get the key with: sudo cat /etc/gozar/token'
if [[ "$mode" == --gre-only ]]; then exit 0; fi
case "$(uname -m)" in
    x86_64) arch=amd64; digest=9fdf16309634dcee8ef9158de71384a923b7d0ddaa9a20bce86bcbab4d79a32e;;
    aarch64) arch=arm64; digest=c90ec4f6d315ec016f238b30057bf1040346b3d6105ac1e09e4ac350a9cd2efa;;
    *) echo 'Optional engines require amd64 or arm64'; exit 1;;
esac
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
base="frp_0.73.0_linux_$arch"
if [[ "$mode" == --offline ]]; then
    cp "$base.tar.gz" "$work/frp.tgz"
else
    curl -fsSL --retry 2 "https://github.com/fatedier/frp/releases/download/v0.73.0/$base.tar.gz" -o "$work/frp.tgz"
fi
echo "$digest  $work/frp.tgz" | sha256sum -c -
tar -xzf "$work/frp.tgz" -C "$work" "$base/frps" "$base/frpc"
for f in frps frpc; do
    install -m755 "$work/$base/$f" "/opt/gozar/$f.new"
    mv -f "/opt/gozar/$f.new" "/opt/gozar/$f"
done
if [[ -x /usr/local/bin/ctunnel ]]; then
    /usr/local/bin/ctunnel version
    echo 'Keeping existing C-Tunnel. MCP integration tested with 2.2.2.'
elif [[ "$mode" == --offline ]]; then
    case "$arch" in
      amd64) sha=9791c479cef8d75d2ecbdfce5f9d839eeb32209ac3c48838736b46e271e3b773;;
      arm64) sha=f3a98d3879c1690e0c7940b5a3149a59175d725dd92bb2c98ea8b1d4903da355;;
    esac
    archive="ctunnel-offline-$arch.tar.gz"
    echo "$sha  $archive" | sha256sum -c -
    tar -xzf "$archive" -C "$work"
    CTUNNEL_NO_MENU=1 bash "$work/ctunnel-offline/install.sh"
else
    curl -fsSL --retry 2 https://github.com/CIAUB/C-Tunnel/releases/download/v2.2.2/install.sh -o "$work/ct-install"
    echo "c18a121dc79cbfde6405b4bdcbc1c7f9758fed8d44fe6cde51c828cb18599de2  $work/ct-install" | sha256sum -c -
    CTUNNEL_NO_MENU=1 bash "$work/ct-install" v2.2.2
fi
systemctl is-active gozar.service
