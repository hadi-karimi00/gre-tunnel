"""Private point-to-point GRE. Adapter to the original, unmodified user script."""
import ipaddress as ip
import json
import os
from pathlib import Path
import re
import subprocess
import hashlib

SCRIPT = Path(__file__).with_name('gre-tunnel.sh')
DIGEST = '8eb5909de31113716f977b96e1ceb865b59c3b996f153209898a4d12ae58d5ab'
LEGACY = Path('/etc/gre-tunnel')
PRIVATE = [ip.ip_network(n) for n in ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def run(*args, timeout=12):
    result = subprocess.run(args, capture_output=True, text=True, timeout=timeout,
                            env=dict(os.environ, LC_ALL='C'))
    require(result.returncode == 0, result.stderr.strip()[:500] or 'اجرای فرمان ناموفق بود')
    return result.stdout


def name_of(name):
    require(isinstance(name, str) and re.fullmatch('[a-zA-Z][a-zA-Z0-9_-]{0,14}', name)
            and name not in ('lo', 'gre0', 'gretap0', 'erspan0'), 'نام رابط نامعتبر است')
    return name


def addr(value):
    require(isinstance(value, str) and '%' not in value, 'آدرس IP نامعتبر است')
    a = ip.ip_address(value)
    require(not (a.is_multicast or a.is_loopback or a.is_unspecified or a.is_link_local
                 or a.is_reserved or getattr(a, 'ipv4_mapped', None)), 'آدرس تک‌مقصدی لازم است')
    return a


def config(data):
    role = data['role']
    require(role in ('iran', 'kharej'), 'نقش نامعتبر است')
    local, remote = addr(data['local_ip']), addr(data['remote_ip'])
    require(local != remote and local.version == remote.version == 4, 'دو IPv4 متفاوت وارد کنید')
    net = ip.ip_network(data['prefix'] + '.0/30')
    require(net.version == 4 and any(net.subnet_of(p) for p in PRIVATE)
            and local not in net and remote not in net, 'رنج خصوصی مجزا لازم است')
    mtu = data['mtu']
    require(type(mtu) is int and 576 <= mtu <= 1476, 'MTU باید بین ۵۷۶ و ۱۴۷۶ باشد')
    i = 1 if role == 'iran' else 2
    return dict(name=name_of(data['name']), role=role, local_ip=str(local), remote_ip=str(remote),
                prefix=data['prefix'], mtu=mtu, inside=str(net[i]), peer=str(net[3-i]))


def path(name):
    return LEGACY / (name_of(name) + '.conf')


def read(name):
    p = path(name)
    require(p.is_file() and not p.is_symlink(), 'فایل تنظیمات پیدا نشد')
    lines = p.read_text().splitlines()
    require(len(lines) == 5 and all(re.fullmatch('[A-Z_]+=[0-9.]+', x) for x in lines),
            'فرمت تنظیمات با فایل اصلی مطابقت ندارد')
    d = dict(line.split('=') for line in lines)
    prefix, side = d['TUN_IP'].rsplit('.', 1)
    c = config(dict(name=name, role='iran' if side == '1' else 'kharej',
                    local_ip=d['LOCAL_IP'], remote_ip=d['REMOTE_IP'],
                    prefix=prefix, mtu=int(d['MTU'])))
    require((c['inside'], c['peer']) == (d['TUN_IP'], d['PEER_IP']), 'آدرس داخلی نامعتبر است')
    return c


def configs():
    for p in sorted(LEGACY.glob('*.conf')):
        yield read(p.stem)


def links():
    return {r['ifname']: r for r in json.loads(run('ip', '-j', '-d', '-s', 'link', 'show'))}


def local_ips():
    return [a['local'] for r in json.loads(run('ip', '-j', 'addr', 'show'))
            for a in r.get('addr_info', []) if a.get('scope') == 'global']


def owned(c, row):
    info = row.get('linkinfo', {})
    meta = info.get('info_data', {})
    return (info.get('info_kind') == 'gre'
            and meta.get('local') == c['local_ip'] and meta.get('remote') == c['remote_ip'])


def check(c):
    require(c['local_ip'] in local_ips(), 'IP محلی روی سرور نیست. سرور پشت NAT نیاز به بررسی جدا دارد.')
    require(not (LEGACY / (c['name'] + '.conf')).exists(), 'این نام برای تانل قدیمی ثبت شده است')
    for other in configs():
        if other['name'] == c['name']:
            continue
        require(c['prefix'] != other['prefix'], 'رنج قبلاً استفاده شده است')
        require((c['local_ip'], c['remote_ip']) != (other['local_ip'], other['remote_ip']),
                'برای این دو IP قبلاً GRE ساخته شده است')
    net = ip.ip_network(c['prefix'] + '.0/30')
    for route in json.loads(run('ip', '-j', '-4', 'route', 'show', 'table', 'main')):
        dst = route.get('dst', 'default')
        if dst != 'default' and route.get('dev') != c['name']:
            require(not net.overlaps(ip.ip_network(dst, strict=False)), 'رنج با مسیر ' + dst + ' تداخل دارد')


def script(action, c):
    require(hashlib.sha256(SCRIPT.read_bytes()).hexdigest() == DIGEST, 'فایل اصلی GRE تغییر کرده است')
    args = ['bash', str(SCRIPT), action]
    inputs = ''
    if action == 'install':
        inputs = '\n'.join(['1' if c['role'] == 'iran' else '2', c['name'], c['local_ip'],
                            c['remote_ip'], c['prefix'], str(c['mtu'])]) + '\n'
    else:
        args.append(c['name'])
    p = subprocess.run(args, input=inputs, text=True, capture_output=True, timeout=70,
                       env=dict(os.environ, LC_ALL='C'))
    require(not p.returncode, (p.stderr + p.stdout)[-1200:] or 'خطای اسکریپت GRE')
    return p.stdout


def manage(action, name, data=None):
    target = path(name)
    row = links().get(name)
    if action == 'create':
        c = config(data)
        require(c['name'] == name and not row and not target.is_symlink(), 'نام تکراری است')
        require(not Path('/etc/systemd/system', name + '.service').exists(), 'نام سرویس اشغال است')
        check(c)
        return script('install', c)
    c = read(name)
    require(not row or owned(c, row), 'نوع یا آدرس این رابط با فایل تنظیمات یکسان نیست')
    unit = 'gre-tunnel@' + name + '.service'
    if action == 'start':
        if not row:
            run('systemctl', 'restart', unit, timeout=50)
        run('systemctl', 'enable', '--now', unit, timeout=50)
    elif action == 'stop':
        run('systemctl', 'disable', '--now', unit, timeout=50)
        if name in links():
            script('down', c)
    elif action == 'delete':
        return script('remove', c)
    elif action == 'status':
        return script('status', c)
    else:
        raise ValueError('عملیات نامعتبر است')


def inventory():
    rows = links()
    result = []
    for c in configs():
        row = rows.get(c['name'], {})
        stats = row.get('stats64', row.get('stats', {}))
        result.append(dict(c, kind='native', method='gre', active=owned(c, row) and 'UP' in row.get('flags', []),
                           rx=stats.get('rx', {}).get('bytes', 0), tx=stats.get('tx', {}).get('bytes', 0)))
    return result


def service_counters(unit):
    """Read the whole service, including transport overhead, where cgroup BPF is supported."""
    raw = run('systemctl', 'show', '-p', 'IPAccounting', '-p', 'IPIngressBytes',
              '-p', 'IPEgressBytes', unit)
    props = dict(line.split('=', 1) for line in raw.splitlines() if '=' in line)
    if props.get('IPAccounting') != 'yes':
        return {}
    values = [props.get(k, '') for k in ('IPIngressBytes', 'IPEgressBytes')]
    if not all(v.isdigit() and int(v) < 2**64-1 for v in values):
        return {}
    return dict(rx=int(values[0]), tx=int(values[1]))
