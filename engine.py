"""Adapter for the separately installed upstream C-Tunnel executable."""
import base64
import functools
import json
from pathlib import Path
import re
import subprocess
import tempfile
import threading
import time

from native import addr, local_ips, require

BIN = Path('/usr/local/bin/ctunnel')
STORE = Path('/etc/ctunnel')


def call(tool, **params):
    require(BIN.is_file(), 'موتور C-Tunnel نصب نشده است')
    frames = [
        dict(id=1, method='initialize', params=dict(protocolVersion='2025-03-26', capabilities={},
                                                   clientInfo=dict(name='gozar', version='1'))),
        dict(method='notifications/initialized', params={}),
        dict(id=2, method='tools/call', params=dict(name='ctunnel_' + tool, arguments=params))]
    stdin = ''.join(json.dumps(dict(frame, jsonrpc='2.0')) + '\n' for frame in frames)
    p = subprocess.run([BIN, 'mcp', '--store', STORE], input=stdin, capture_output=True,
                       text=True, timeout=50)
    for line in p.stdout.splitlines():
        obj = json.loads(line)
        if obj.get('id') == 2:
            require('result' in obj, 'خطای MCP در اجرای ' + tool)
            result = obj['result']
            if result.get('isError'):
                raise ValueError(result['content'][0]['text'][:600])
            return result['structuredContent']
    raise ValueError('پاسخ MCP دریافت نشد. نسخهٔ C-Tunnel را بررسی کنید.')


@functools.lru_cache(maxsize=1)
def methods():
    return {m['name']: m for m in call('list_protocols')['protocols']}


def inventory():
    out = []
    for item in call('list_tunnels')['tunnels']:
        c, s = item['config'], item['status']
        out.append(dict(kind='ct', name=c['name'], method=c['method'], role=c['role'],
                        local_ip=c['local_ip'], remote_ip=c['remote_ip'], active=s['up'],
                        reverse=c.get('reverse', False), ports=c.get('ports', []),
                        port=c['port'], rx=s['rx_bytes'], tx=s['tx_bytes']))
    return out


def plan(data, dry):
    c = dict(data)
    m = methods()[c['method']]
    require(m['reverse_available' if c.get('reverse') else 'direct_available'], 'جهت پشتیبانی نمی‌شود')
    local, remote = addr(c['local_ip']), addr(c['remote_ip'])
    require(local != remote and local.version == remote.version, 'دو IP متفاوت از یک خانواده لازم است')
    require(c['role'] in ('iran', 'kharej'), 'نقش نامعتبر است')
    require(re.fullmatch('[a-z0-9-]{1,10}', c['name']), 'نام C-Tunnel نامعتبر است')
    c.update(dry_run=dry, start=not dry)
    result = call('create_tunnel', **c)
    result['tunnel'].pop('token_preview', None)
    return result


def import_link(link, apply):
    require(len(link) <= 8192 and re.fullmatch('ctunnel://[A-Za-z0-9_-]+', link), 'لینک نامعتبر است')
    cfg = call('setup_link_parse', link=link)['config']
    cfg.pop('token_preview', None)
    if apply:
        # CLI handles index collisions, key exchange, and matching-peer updates.
        p = subprocess.run([BIN, 'apply-link', link], capture_output=True, timeout=60)
        require(not p.returncode, 'اعمال لینک ناموفق بود. فهرست و وضعیت سرویس را بررسی کنید.')
    return cfg


RATE = r'(?:(\d+(?:\.\d+)?) ([GM])bps|FAILED|unmeasured|-)'
ROW = re.compile(r'^([🟢🟡])\s+(DIRECT|REVERSE)\s+(\S+)\s+([\d.]+) ms ±([\d.]+)\s+(\d+)%\s+'
                 + RATE + r'\s+' + RATE, re.M)


def measured(report):
    def rate(value, unit):
        return float(value) * (1000 if unit == 'G' else 1) if value else None
    return [dict(ok=dot == '🟢', mode=mode, method=m, rtt=float(rtt), jitter=float(jitter),
                 loss=int(loss), down=rate(d, du), up=rate(u, uu))
            for dot, mode, m, rtt, jitter, loss, d, du, u, uu in ROW.findall(report)]


class Comparison:
    def __init__(self):
        self.lock = threading.RLock()
        self.process = None
        self.output = None
        self.state = {}

    def stop(self):
        with self.lock:
            if self.process is not None:
                self.process.kill()
                self.process.wait(timeout=3)
                self.output.close()
                self.process = None
            self.state = {}
            return self.state

    def status(self):
        with self.lock:
            return dict(self.state)

    def launch(self, data):
        require(BIN.is_file(), 'C-Tunnel نصب نشده است')
        listener = data['mode'] == 'listen'
        if listener:
            host = str(addr(data['host']))
            require(host in local_ips(), 'IP ایران روی این سرور نیست')
            args = ['conntest-server', host]
        else:
            link, selected = data['link'], data['methods']
            require(isinstance(selected, list) and 1 <= len(selected) <= len(methods()) and
                    all(m in methods() for m in selected), 'روش تست را مشخص کنید')
            require(re.fullmatch('ctunnel-test://[A-Za-z0-9_-]{1,2000}', link), 'لینک تست نامعتبر است')
            payload = json.loads(base64.urlsafe_b64decode(link.split('//')[1] + '==='))
            require(addr(payload['h']) == addr(data['host']), 'IP ایران با لینک تست مطابقت ندارد')
            args = ['conntest', '-only', ','.join(selected), link]
        with self.lock:
            require(self.process is None, 'ابتدا تست جاری را متوقف کنید')
            self.output = tempfile.TemporaryFile()
            self.process = subprocess.Popen([BIN, *args], stdout=self.output, stderr=subprocess.STDOUT,
                                            stdin=subprocess.DEVNULL)
            self.state = dict(running=True, listener=listener, started=int(time.time()))
            threading.Thread(target=self.monitor, args=(self.process,), daemon=True).start()
            return dict(self.state)

    def monitor(self, p):
        import os
        for i in range(1201):
            with self.lock:
                if self.process is not p:
                    return
                raw = os.pread(self.output.fileno(), 64000, 0).decode(errors='replace')
                if i == 1200:
                    p.kill()
                    p.wait()
                    raw = 'زمان آزمون تمام شد'
                if p.poll() is not None:
                    report = re.sub(r'ctunnel-test://[\w-]+', '[private]', raw)
                    self.state = dict(running=False, report=report, rows=measured(report))
                    self.output.close()
                    self.process = None
                    return
                if self.state['listener']:
                    match = re.search(r'ctunnel-test://[\w-]+', raw)
                    if match:
                        self.state.update(link=match[0], info=raw.splitlines()[0])
            time.sleep(.5)


def panel(action):
    if action == 'stop':
        return call('panel_manage', action='stop')
    status = call('panel_manage', action='status')
    if action == 'status':
        return status
    require(action == 'start', 'عملیات پنل نامعتبر است')
    require(not status.get('domain') and not status.get('tls_enabled'),
            'پنل اختصاصی از قبل تنظیم شده است. آن را با sudo ctunnel مدیریت کنید.')
    local = '127.0.0.1,::1'
    if status['service'] != 'active':
        status = call('panel_manage', action='configure', allowed_ips=local, session_minutes=15,
                      port=status.get('port') or 9469)
    require(status.get('allowed_ips') == local and status.get('base_path'),
            'پنل فعال تنظیمات دیگری دارد. ابتدا با sudo ctunnel آن را بررسی کنید.')
    if status['service'] != 'active':
        call('panel_manage', action='start')
    return (f"ssh -NT -L 9469:127.0.0.1:{status['port']} USER@SERVER\n\n"
            f"http://127.0.0.1:9469{status['base_path']}/\n\n"
            "کد ورود را در ترمینال از sudo ctunnel → Web Panel بگیرید. پس از کار پنل تکمیلی را متوقف کنید.")
