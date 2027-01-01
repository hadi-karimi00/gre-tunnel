"""ZLMK pairing and lifecycle. Create at the listener, import at the dialer."""
import base64
import json
import os
import stat
from pathlib import Path
import re
import secrets
import shutil
import socket
import ssl
import subprocess
import tempfile
import time

from native import addr, local_ips, name_of, require, run, service_counters

ROOT = Path('/etc/gozar/zlmk')
BIN = Path('/usr/local/bin/gozar-zlmk')
PUBLIC = ('name', 'direction', 'transport', 'iran', 'kharej', 'control', 'ports', 'sni', 'pool', 'bind')
PRIVATE = ('token', 'peer_cert')


def parse_ports(raw, control):
    require(isinstance(raw, str) and len(raw) <= 512, 'Invalid port list')
    seen = set()
    out = []
    for item in raw.split(','):
        m = re.fullmatch(r'([1-9][0-9]{0,4})(?:=([1-9][0-9]{0,4}))?(?:/(tcp|udp|both))?', item.strip())
        require(m, 'Example: 50758=10401/tcp, 53000=53000/both')
        p, target, proto = int(m[1]), int(m[2] or m[1]), m[3] or 'tcp'
        require(1024 <= p <= 65535 and 1024 <= target <= 65535 and p != control and
                target != control and p not in seen and p != 9467 and target != 9467,
                'Invalid, duplicate or reserved port')
        seen.add(p)
        out.append(f'{p}={target}/{proto}')
    require(1 <= len(out) <= 32, 'Select 1–32 mappings')
    return out


def validate(c):
    name_of(c['name'])
    require(c['bind'] in ('public','local'),'Invalid bind address')
    require(c['direction'] in ('direct','reverse') and c['transport'] in ('wssnomux','tlsnomux','aead'),
            'Invalid direction or transport')
    require(addr(c['iran']).version == addr(c['kharej']).version == 4 and c['iran'] != c['kharej'],
            'Enter two distinct IPv4 addresses')
    require(type(c['control']) is int and 1024 <= c['control'] <= 65535 and c['control'] != 9467,
            'Invalid control port')
    require(type(c['pool']) is int and 1 <= c['pool'] <= 64, 'Pool must be 1–64')
    require(re.fullmatch(r'(?=.{1,200}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}',c['sni']),
            'Invalid TLS name')
    parse_ports(c['ports'],c['control'])


def listener(c):
    return 'iran' if c['direction']=='reverse' else 'kharej'


def generate(c):
    c = dict({'bind':'public'}, **c)
    c = {k:c[k] for k in PUBLIC}
    validate(c)
    c.update(role=listener(c),token=secrets.token_hex(32),peer_cert='',local_key='')
    if c['transport'] != 'aead':
        with tempfile.TemporaryDirectory() as folder:
            key = Path(folder)/'listener.key'
            crt = Path(folder)/'listener.crt'
            run('openssl','req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1',
                '-nodes','-days','825','-keyout',str(key),'-out',str(crt),'-subj','/CN='+c['sni'],
                '-addext','subjectAltName=DNS:'+c['sni'])
            c.update(peer_cert=crt.read_text(),local_key=key.read_text())
    return c


def pairing(c):
    require(c['role']==listener(c),'Get the link from the listening server')
    body = {k:c[k] for k in (*PUBLIC,*PRIVATE)}
    return 'zlmk://' + base64.urlsafe_b64encode(json.dumps(body).encode()).decode()


def unpack(link):
    require(link.startswith('zlmk://') and len(link)<8192,'Invalid pairing code')
    d=json.loads(base64.b64decode(link[7:],altchars=b'-_',validate=True))
    c={k:d[k] for k in (*PUBLIC,*PRIVATE)}
    validate(c)
    require(re.fullmatch('[0-9a-f]{64}',c['token']),'Invalid token')
    if c['transport']!='aead':
        ssl.PEM_cert_to_DER_cert(c['peer_cert'])
    c.update(role='kharej' if listener(c)=='iran' else 'iran',local_key='')
    return c


def settings(c):
    validate(c)
    port=c['control']
    out=dict(mode='iran' if c['role']=='iran' else 'foreign', direction=c['direction'],
             user_bind='127.0.0.1' if c['bind']=='local' else '0.0.0.0',
             transport=c['transport'], ports=parse_ports(c['ports'],port), target_host='127.0.0.1',
             token=c['token'], peer_cert=c['peer_cert'], local_key=c['local_key'], sni=c['sni'],
             pool_min_idle=c['pool'], pool_max_idle=c['pool']*2, keepalive_sec=10,
             idle_max_age_sec=120, udp_stale_drop_ms=500, pad=True)
    out['listen_addr' if c['role']==listener(c) else 'remote_addr']=f"{c[listener(c)]}:{port}"
    return out


def create(data):
    require(BIN.is_file(), 'ZLMK is not installed')
    c = unpack(data['link']) if 'link' in data else generate(data)
    require(c[c['role']] in local_ips(),'IP این سمت روی سرور نیست. معکوس را از ایران و مستقیم را از ترکیه شروع کنید.')
    folder = ROOT / c['name']
    folder.mkdir(mode=0o700)
    try:
        (folder/'meta.json').write_text(json.dumps(c))
        (folder/'config.json').write_text(json.dumps(settings(c)))
        manage('start',c['name'])
    except Exception:
        try:
            manage('stop',c['name'])
        except Exception:
            pass
        shutil.rmtree(folder)
        raise
    if c['role']==listener(c):
        return pairing(c)


def manage(op,name):
    folder=ROOT/name_of(name)
    require((folder/'meta.json').is_file(),'ZLMK configuration not found')
    c=json.loads((folder/'meta.json').read_text())
    unit='gozar-zlmk@'+name+'.service'
    if op=='pair':
        return pairing(c)
    if op=='test':
        require(c['role']=='iran','Run from Iran')
        with socket.socket(socket.AF_UNIX) as sock:
            sock.settimeout(60)
            sock.connect('/run/gozar-zlmk-'+name+'/measure.sock')
            msg=sock.makefile('rb').readline(1024).decode().strip()
            require(msg.startswith('RTT '),msg or 'No reply')
            return msg
    if op=='status':
        return run('journalctl','-u',unit,'--no-pager','-n','35').replace(c['token'],'[private]')
    require(op in ('start','stop','delete'),'Invalid action')
    # The unit template is installed once. Changing its boot symlink should
    # not reload every systemd unit on each individual tunnel operation.
    run('systemctl','--no-reload','enable' if op=='start' else 'disable',unit,timeout=25)
    run('systemctl','start' if op=='start' else 'stop',unit,timeout=55)
    if op=='start':
        time.sleep(.45)
        run('systemctl','is-active',unit)
    if op=='delete':
        shutil.rmtree(folder)


def counters(name, unit):
    # A DynamicUser service supplies these values. Never follow links as root.
    try:
        path = '/run/gozar-zlmk-' + name + '/counters.json'
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, 'rb') as f:
            info = os.fstat(fd)
            if stat.S_ISREG(info.st_mode) and time.time() - info.st_mtime < 6:
                data = json.loads(f.read(1024))
                keys = ('rx', 'tx', 'tcp', 'udp', 'idle', 'drops')
                if all(type(data[k]) is int and data[k] >= 0 for k in keys):
                    return {k:data[k] for k in keys}
    except (OSError, KeyError, ValueError, TypeError):
        pass
    return service_counters(unit)


def inventory():
    out=[]
    for path in ROOT.glob('*/meta.json'):
        c=json.loads(path.read_text())
        name=name_of(path.parent.name)
        unit='gozar-zlmk@'+name+'.service'
        out.append(dict(**counters(name, unit),kind='zlmk',name=name,role=c['role'],
                        local_ip=c[c['role']],remote_ip=c['kharej' if c['role']=='iran' else 'iran'],
                        method='ZLMK / '+c['transport'],direction=c['direction'],pairable=c['role']==listener(c),
                        bind=c['bind'],ports=parse_ports(c['ports'],c['control']),
                        active=run('systemctl','show','-p','ActiveState','--value',unit).strip()=='active'))
    return out
