"""One isolated frps/frpc pair per named reverse port forward."""
import base64
import json
from pathlib import Path
import re
import secrets
import shutil
import socket
import time

from native import service_counters, addr, name_of, require, run, local_ips

ROOT = Path('/etc/gozar/frp')
BINS = Path('/opt/gozar')


def validate(c):
    name_of(c['name'])
    require(c['role'] in ('iran', 'kharej') and c['protocol'] in ('tcp', 'udp'), 'نوع FRP نامعتبر است')
    require(addr(c['iran']).version == addr(c['kharej']).version and c['iran'] != c['kharej'],
            'دو IP متفاوت از یک خانواده وارد کنید')
    for key in ('control', 'public', 'target'):
        require(type(c[key]) is int and 1024 <= c[key] <= 65535, 'پورت FRP بین ۱۰۲۴ و ۶۵۵۳۵ باشد')
    require(c['control'] != c['public'], 'پورت کنترل باید مجزا باشد')


def unit(c):
    return 'gozar-frp' + ('s' if c['role'] == 'iran' else 'c') + '@' + name_of(c['name']) + '.service'


def render(c, token, folder):
    validate(c)
    require(re.fullmatch('[a-f0-9]{64}', token), 'توکن FRP نامعتبر است')
    common = f'''auth.method = "token"
auth.token = "{token}"
auth.additionalScopes = ["HeartBeats", "NewWorkConns"]
'''
    if c['role'] == 'iran':
        return common + f'''bindAddr = "{c['iran']}"
bindPort = {c['control']}
proxyBindAddr = "{c['iran']}"
allowPorts = [{{ single = {c['public']} }}]
transport.tls.force = true
transport.tls.certFile = "{folder}/server.crt"
transport.tls.keyFile = "{folder}/server.key"
'''
    return common + f'''serverAddr = "{c['iran']}"
serverPort = {c['control']}
loginFailExit = false
transport.tls.enable = true
transport.tls.trustedCaFile = "{folder}/server.crt"
transport.tls.serverName = "{c['iran']}"
[[proxies]]
name = "{c['name']}"
type = "{c['protocol']}"
localIP = "127.0.0.1"
localPort = {c['target']}
remotePort = {c['public']}
'''


def pairing(c):
    folder = ROOT / c['name']
    require(c['role'] == 'iran', 'کد اتصال را از ایران دریافت کنید')
    payload = dict(c, cert=(folder / 'server.crt').read_text(), token=(folder / 'token').read_text())
    return 'frp://' + base64.urlsafe_b64encode(json.dumps(payload).encode()).decode()


def unpack(link):
    require(link.startswith('frp://') and len(link) < 8000, 'کد اتصال FRP نامعتبر است')
    v = json.loads(base64.urlsafe_b64decode(link[6:]))
    v['role'] = 'kharej'
    validate(v)
    require(re.fullmatch(r'-----BEGIN CERTIFICATE-----\n[A-Za-z0-9+/=\n]+-----END CERTIFICATE-----\n?',
                         v['cert']), 'گواهی نامعتبر است')
    return v


def create(data):
    server = data['role'] == 'iran'
    source = data if server else unpack(data['link'])
    c = {key: source[key] for key in ('name', 'iran', 'kharej', 'role', 'protocol', 'control', 'public', 'target')}
    validate(c)
    require(c[c['role']] in local_ips(), 'IP محلی روی سرور نیست')
    folder = ROOT / c['name']
    require(not folder.exists(), 'نام FRP تکراری است')
    folder.mkdir(mode=0o700)
    try:
        if server:
            token = secrets.token_hex(32)
            run('openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '365',
                '-subj', '/CN=gozar', '-addext', 'subjectAltName=IP:' + c['iran'],
                '-keyout', folder / 'server.key', '-out', folder / 'server.crt')
            (folder / 'token').write_text(token)
        else:
            token = source['token']
            (folder / 'server.crt').write_text(source['cert'])
        (folder / 'meta.json').write_text(json.dumps(c))
        settings = folder / 'settings.toml'
        settings.write_text(render(c, token, '/run/credentials/' + unit(c)))
        run(BINS / ('frps' if server else 'frpc'), 'verify', '-c', settings)
    except Exception:
        shutil.rmtree(folder)
        raise
    manage('start', c['name'])
    return pairing(c) if server else ''


def read(name):
    c = json.loads((ROOT / name_of(name) / 'meta.json').read_text())
    validate(c)
    require(c['name'] == name, 'نام نامعتبر است')
    return c


def manage(action, name):
    c = read(name)
    if action == 'start':
        run('systemctl', 'enable', '--now', unit(c))
    elif action in ('stop', 'delete'):
        run('systemctl', 'disable', '--now', unit(c))
        if action == 'delete':
            shutil.rmtree(ROOT / name)
    elif action == 'pair':
        return pairing(c)
    elif action == 'test':
        # A TCP handshake checks only the listener, not application data.
        port = c['public'] if c['role'] == 'iran' and c['protocol'] == 'tcp' else c['control']
        start = time.monotonic()
        with socket.create_connection((c['iran'], port), timeout=4):
            return f'TCP {port} • {(time.monotonic()-start)*1000:.1f} ms • فقط اتصال به پورت'
    else:
        raise ValueError('عملیات نامعتبر است')


def inventory():
    out = []
    for path in ROOT.glob('*/meta.json'):
        c = read(path.parent.name)
        state = run('systemctl', 'show', '-p', 'ActiveState', '--value', unit(c)).strip()
        out.append(dict(c, **service_counters(unit(c)), kind='frp', method='frp-' + c['protocol'], active=state == 'active',
                        local_ip=c[c['role']], remote_ip=c['kharej' if c['role'] == 'iran' else 'iran']))
    return out
