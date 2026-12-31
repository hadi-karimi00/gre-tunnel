#!/usr/bin/env bash
set -euo pipefail
[[ $EUID -eq 0 && -f /opt/gozar/broken.py ]] || { echo 'Install Gozar first, then use sudo bash add-brokennode.sh'; exit 1; }
rev=50eb84cf36245c8a52b12169497209deac851cb2
case "$(uname -m)" in
  x86_64) arch=amd64; digest=4a7a7eeb08f48e45f97c4254697d616f31c3e61cf0ac7ac67e77c46d60fa072e;;
  aarch64) arch=arm64; digest=6b12e5cb15a3f8c548480f08aff80de9773dfc556636dc8959eafbed11040b1a;;
  *) echo 'amd64 or arm64 required'; exit 1;;
esac
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
file=brokennode-linux-$arch
if [[ ${1:-} == --offline ]]; then
    cp "$file" "$work/core"
else
    curl -fsSL --retry 2 "https://raw.githubusercontent.com/BrokenCodeee/BrokenNode/$rev/bin/$file" -o "$work/core"
fi
echo "$digest  $work/core" | sha256sum -c -
install -d -m700 /etc/gozar/broken
install -m755 "$work/core" /opt/gozar/brokennode.new
mv -f /opt/gozar/brokennode.new /opt/gozar/brokennode
cat >/etc/systemd/system/gozar-bn@.service <<'UNIT'
[Unit]
Description=Gozar BrokenNode stream %i
Wants=network-online.target
After=network-online.target
[Service]
DynamicUser=yes
IPAccounting=yes
User=gozar-bn
RuntimeDirectory=gozar-bn-%i
RuntimeDirectoryMode=0700
BindPaths=/run/gozar-bn-%i:/run/brokennode
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
LoadCredential=config.json:/etc/gozar/broken/%i/config.json
ExecStartPre=/opt/gozar/brokennode -check -c %d/config.json
ExecStart=/opt/gozar/brokennode -c %d/config.json
Restart=on-failure
RestartSec=5
[Install]
WantedBy=multi-user.target
UNIT
cat >/etc/systemd/system/gozar-bntest@.service <<'UNIT'
[Unit]
Description=Gozar BrokenNode speed test %i
Requisite=gozar-bn@%i.service
After=gozar-bn@%i.service
[Service]
Type=oneshot
TimeoutStartSec=45
DynamicUser=yes
User=gozar-bn
BindPaths=/run/gozar-bn-%i:/run/brokennode
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
LoadCredential=config.json:/etc/gozar/broken/%i/config.json
StandardOutput=truncate:/run/gozar-bntest-%i.log
StandardError=inherit
ExecStart=/opt/gozar/brokennode speedtest -c %d/config.json -t 5 -p 1
UNIT
systemctl daemon-reload
echo 'BrokenNode v2.8.51 ready. Refresh Gozar on both servers.'
