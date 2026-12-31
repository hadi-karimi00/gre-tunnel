"""Optional, separately pinned BrokenNode stream adapter, plus existing manager units."""
import base64
import json
from pathlib import Path
import re
import secrets
import shutil
import subprocess

from native import service_counters, addr, local_ips, name_of, require, run

BIN = Path('/opt/gozar/brokennode')
ROOT = Path('/etc/gozar/broken')
EXTERNAL = Path('/etc/brokennode')
STREAMS = ('tcp', 'mtcp', 'mptcp', 'ws', 'tcpnomux', 'kcp', 'sctp')
FIELDS = ('name', 'iran', 'kharej', 'direction', 'control', 'public', 'target', 'transport')


def validate(c):
    name_of(c['name'])
    require(c['transport'] in STREAMS and c['direction'] in ('direct', 'reverse'),
            'روش یا جهت پشتیبانی نمی‌شود')
    require(addr(c['iran']).version == addr(c['kharej']).version == 4 and c['iran'] != c['kharej'],
            'دو IPv4 متفاوت وارد کنید')
    for k in ('control', 'public', 'target'):
        require(type(c[k]) is int and 1024 <= c[k] <= 65535, 'پورت نامعتبر است')
    require(c['control'] not in (c['public'], c['target']), 'پورت کنترل باید مجزا باشد')
    require(re.fullmatch('[a-f0-9]{64}', c['token']), 'کلید نامعتبر است')


def settings(c):
    validate(c)
    iran = c['role'] == 'iran'
    listener = 'iran' if c['direction'] == 'reverse' else 'kharej'
    out = dict(mode='server' if iran else 'client', transport=c['transport'], encryption='aead',
               token=c['token'], direction=c['direction'], keepalive=10, log_level='info')
    out['bind_addr' if listener == c['role'] else 'remote_addr'] = f"{c[listener]}:{c['control']}"
    if iran:
        out['ports'] = [f"{c['public']}={c['target']}"]
    else:
        out['target_host'] = '127.0.0.1'
    return out


def unpack(link):
    require(link.startswith('bn://') and len(link) < 2048, 'کد اتصال نامعتبر است')
    obj = json.loads(base64.urlsafe_b64decode(link[5:]))
    c = {k: obj[k] for k in (*FIELDS, 'token')}
    validate(c)
    return dict(c, role='kharej')


def create(data):
    require(BIN.is_file(), 'افزونهٔ BrokenNode نصب نشده است')
    if 'link' in data:
        c = unpack(data['link'])
    else:
        c = dict({k: data[k] for k in FIELDS}, token=secrets.token_hex(32), role='iran')
    out = settings(c)
    require(c[c['role']] in local_ips(), 'IP محلی روی سرور نیست')
    folder = ROOT / c['name']
    require(not folder.exists(), 'نام تکراری است')
    folder.mkdir(mode=0o700)
    try:
        (folder / 'config.json').write_text(json.dumps(out))
        (folder / 'meta.json').write_text(json.dumps(c))
    except Exception:
        shutil.rmtree(folder)
        raise
    manage('start', c['name'])
    if c['role'] == 'iran':
        return manage('pair', c['name'])


def manage(op, name, external=False):
    name_of(name)
    unit = ('brokennode@' if external else 'gozar-bn@') + name + '.service'
    folder = ROOT / name
    require((EXTERNAL / (name + '.json')).is_file() if external else (folder / 'meta.json').is_file(),
            'تنظیمات پیدا نشد')
    if op in ('start', 'stop', 'delete'):
        require(not external or op != 'delete', 'حذف این مورد از مدیر اصلی انجام می‌شود')
        run('systemctl', 'enable' if op == 'start' else 'disable', '--now', unit, timeout=40)
        if op == 'delete':
            shutil.rmtree(folder)
        return
    require(not external, 'از مدیر اصلی استفاده کنید')
    c = json.loads((folder / 'meta.json').read_text())
    if op == 'pair':
        require(c['role'] == 'iran', 'کد اتصال را از ایران دریافت کنید')
        return 'bn://' + base64.urlsafe_b64encode(json.dumps(c).encode()).decode()
    if op == 'test':
        require(c['role'] == 'iran', 'تست سرعت را از ایران بگیرید')
        log = Path('/run/gozar-bntest-' + name + '.log')
        log.unlink(missing_ok=True)
        try:
            p = subprocess.run(['systemctl', 'start', 'gozar-bntest@' + name + '.service'],
                               capture_output=True, text=True, timeout=55)
            output = log.read_text(errors='replace') if log.exists() else ''
            result = (output + p.stderr).replace(c['token'], '[private]')[-2400:]
        finally:
            log.unlink(missing_ok=True)
        require(p.returncode == 0, result or 'آزمون سرعت ناموفق بود')
        return result
    raise ValueError('عملیات نامعتبر است')


def active(unit):
    return run('systemctl', 'show', '-p', 'ActiveState', '--value', unit).strip() == 'active'


def inventory():
    out = []
    for path in ROOT.glob('*/meta.json'):
        c = json.loads(path.read_text())
        name = name_of(c['name'])
        out.append(dict(**service_counters('gozar-bn@' + name), kind='bn', name=name, role=c['role'], method='BN / ' + c['transport'],
                        local_ip=c[c['role']], remote_ip=c['kharej' if c['role'] == 'iran' else 'iran'],
                        public=c['public'], target=c['target'], active=active('gozar-bn@' + name)))
    for path in EXTERNAL.glob('*.json'):
        if not re.fullmatch('[a-zA-Z][a-zA-Z0-9_-]{0,14}', path.stem) or path.is_symlink():
            continue
        try:
            d = json.loads(path.read_text())
        except (OSError, ValueError):
            continue
        if not isinstance(d, dict) or d.get('mode') not in ('server', 'client') or not d.get('transport'):
            continue
        name = name_of(path.stem)
        out.append(dict(**service_counters('brokennode@' + name), kind='bn-existing', name=name, method='BrokenNode / '+d['transport'],
                        role='iran' if d['mode']=='server' else 'kharej',
                        local_ip=d.get('local_ip') or d.get('bind_addr') or 'local',
                        remote_ip=d.get('remote_ip') or d.get('remote_addr') or '…',
                        active=active('brokennode@' + name)))
    return out
