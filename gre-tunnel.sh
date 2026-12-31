#!/usr/bin/env bash
# مدیریت تانل GRE بین سرور ایران و خارج. روی هر دو سرور همین فایل اجرا می‌شود.
# استفاده: bash gre-tunnel.sh [install|status|remove|up|down] [نام تانل]
set -euo pipefail

BIN=/usr/local/sbin/gre-tunnel
CONF_DIR=/etc/gre-tunnel
UNIT=/etc/systemd/system/gre-tunnel@.service

die() { echo "خطا: $*" >&2; exit 1; }

valid_ip() {
    local o a
    [[ $1 =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || return 1
    IFS=. read -ra a <<< "$1"
    for o in "${a[@]}"; do (( 10#$o <= 255 )) || return 1; done
}

valid_name() {
    [[ $1 =~ ^[a-zA-Z][a-zA-Z0-9_-]{0,14}$ && ! $1 =~ ^(gre0|gretap0|erspan0|lo)$ ]]
}

ask() { # ask VAR "متن" [پیش‌فرض]
    local reply
    read -rp "$2${3:+ [$3]}: " reply
    printf -v "$1" '%s' "${reply:-${3:-}}"
}

get_name() {
    NAME=${1:-}
    [[ -n $NAME ]] || ask NAME "نام تانل"
    valid_name "$NAME" || die "نام تانل نامعتبر است"
}

load() {
    [[ -f $CONF_DIR/$NAME.conf ]] || die "تنظیمات تانل $NAME پیدا نشد"
    # shellcheck disable=SC1090
    source "$CONF_DIR/$NAME.conf"
}

fw() { # fw add|del
    command -v iptables >/dev/null || return 0
    local chain flag
    for chain in INPUT OUTPUT; do
        flag=-s; [[ $chain == OUTPUT ]] && flag=-d
        if [[ $1 == add ]]; then
            iptables -C "$chain" -p gre "$flag" "$REMOTE_IP" -j ACCEPT 2>/dev/null ||
                iptables -I "$chain" -p gre "$flag" "$REMOTE_IP" -j ACCEPT
        else
            iptables -D "$chain" -p gre "$flag" "$REMOTE_IP" -j ACCEPT 2>/dev/null || true
        fi
    done
}

# اجرای چندباره‌ی up خطا نمی‌دهد
up() {
    load
    modprobe ip_gre 2>/dev/null || true
    if ip link show "$NAME" >/dev/null 2>&1; then
        ip tunnel change "$NAME" mode gre local "$LOCAL_IP" remote "$REMOTE_IP" ttl 255
    elif ! ip tunnel add "$NAME" mode gre local "$LOCAL_IP" remote "$REMOTE_IP" ttl 255; then
        ip tunnel show >&2
        die "ساخت تانل ناموفق بود (شاید تانل دیگری با همین دو IP وجود دارد)"
    fi
    ip link set "$NAME" mtu "$MTU"
    ip addr replace "$TUN_IP/30" dev "$NAME"
    ip link set "$NAME" up
    sysctl -qw net.ipv4.ip_forward=1
    sysctl -qw net.ipv4.conf.all.rp_filter=0
    sysctl -qw "net.ipv4.conf.$NAME.rp_filter=0"
    fw add
}

down() {
    load
    fw del
    if ip link show "$NAME" >/dev/null 2>&1; then
        ip tunnel del "$NAME"
    fi
}

install_tunnel() {
    local role local_ip remote_ip prefix mtu def_ip def_name host peer old

    echo "1) سرور ایران"
    echo "2) سرور خارج"
    ask role "این سرور کدام است؟ (1/2)"
    case $role in
        1) host=1; peer=2; def_name=gre-kh ;;
        2) host=2; peer=1; def_name=gre-ir ;;
        *) die "فقط 1 یا 2" ;;
    esac

    ask NAME "نام تانل" "$def_name"
    valid_name "$NAME" || die "نام تانل نامعتبر است"

    def_ip=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' || true)
    ask local_ip "IP همین سرور" "$def_ip"
    ask remote_ip "IP سرور مقابل"
    ask prefix "سه بخش اول رنج تانل (روی هر دو سرور یکسان)" "10.10.90"
    ask mtu "MTU" "1390"

    valid_ip "$local_ip" || die "IP همین سرور نامعتبر است"
    valid_ip "$remote_ip" || die "IP سرور مقابل نامعتبر است"
    valid_ip "$prefix.0" || die "رنج تانل نامعتبر است"
    [[ $mtu =~ ^[0-9]+$ ]] && (( mtu >= 576 && mtu <= 1476 )) || die "MTU باید بین 576 و 1476 باشد"

    ip -o -4 addr show | grep -qF " $local_ip/" ||
        die "این IP روی هیچ کارت شبکه‌ای نیست. اگر سرور پشت NAT است، IP داخلی کارت شبکه را بزنید"

    if ip -o -4 addr show | awk -v n="$NAME" '{split($2,d,"@"); if (d[1]!=n) print $4}' |
        grep -qE "^${prefix//./\\.}\.[12]/"; then
        die "رنج $prefix روی اینترفیس دیگری استفاده شده است"
    fi

    # سرویس قدیمی هم‌نام (از دستورهای دستی قبلی)
    old=/etc/systemd/system/$NAME.service
    if [[ -f $old ]] && grep -q "GRE Tunnel" "$old"; then
        systemctl disable --now "$NAME.service" 2>/dev/null || true
        rm -f "$old" "/usr/local/bin/$NAME.sh"
    fi
    if ip link show "$NAME" >/dev/null 2>&1; then
        ip tunnel del "$NAME"
    fi

    mkdir -p "$CONF_DIR"
    cat > "$CONF_DIR/$NAME.conf" <<EOF
LOCAL_IP=$local_ip
REMOTE_IP=$remote_ip
TUN_IP=$prefix.$host
PEER_IP=$prefix.$peer
MTU=$mtu
EOF

    if [[ $(readlink -f "$0") != "$BIN" ]]; then
        install -m 755 "$0" "$BIN"
    fi

    cat > "$UNIT" <<EOF
[Unit]
Description=GRE Tunnel %i
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=$BIN up %i
ExecStop=$BIN down %i

[Install]
WantedBy=multi-user.target
EOF

    if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
        ufw allow proto gre from "$remote_ip" >/dev/null
    fi

    systemctl daemon-reload
    systemctl enable "gre-tunnel@$NAME.service"
    if ! systemctl restart "gre-tunnel@$NAME.service"; then
        journalctl -u "gre-tunnel@$NAME.service" -n 20 --no-pager
        die "سرویس بالا نیامد"
    fi

    echo "تانل $NAME ساخته شد. IP تانل این سرور: $prefix.$host"
    echo
    echo "روی سرور مقابل این مقادیر را وارد کنید:"
    echo "  نقش سرور:       $peer"
    echo "  IP همین سرور:   $remote_ip"
    echo "  IP سرور مقابل:  $local_ip"
    echo "  رنج تانل:       $prefix"
    echo "  MTU:            $mtu"
    echo "بعد تست کنید: bash $BIN status $NAME"
}

status() {
    load
    ip -br addr show "$NAME" || die "اینترفیس $NAME وجود ندارد"
    if ping -c 4 -W 2 "$PEER_IP"; then
        echo "تانل وصل است."
    else
        echo "پینگ جواب نداد. روی هر دو سرور این دستور را اجرا و بسته‌ها را بررسی کنید:"
        echo "  tcpdump -ni any 'ip proto 47 and host $REMOTE_IP'"
    fi
}

remove() {
    load
    systemctl disable --now "gre-tunnel@$NAME.service" 2>/dev/null || true
    down
    if command -v ufw >/dev/null; then
        ufw delete allow proto gre from "$REMOTE_IP" >/dev/null 2>&1 || true
    fi
    rm -f "$CONF_DIR/$NAME.conf"
    echo "تانل $NAME حذف شد."
}

[[ $EUID -eq 0 ]] || die "با root اجرا کنید"

action=${1:-}
if [[ -z $action ]]; then
    echo "1) ساخت تانل"
    echo "2) وضعیت و تست"
    echo "3) حذف تانل"
    ask choice "انتخاب"
    case $choice in
        1) action=install ;;
        2) action=status ;;
        3) action=remove ;;
        *) die "گزینه نامعتبر" ;;
    esac
fi

case $action in
    install) install_tunnel ;;
    up|down|status|remove) get_name "${2:-}"; "$action" ;;
    *) die "استفاده: $0 [install|status|remove|up|down] [نام]" ;;
esac
