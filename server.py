"""Loopback-only web console. Access with SSH local port forwarding."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import threading

import gateway
import broken
import engine
import frp
import native
import speed
from native import require

WEB = Path(__file__).parent / 'web'
TOKEN = Path('/etc/gozar/token')
compare = engine.Comparison()
mutex = threading.Lock()


def dispatch(op, d):
    name = d.get('name')
    if op == 'state':
        result = dict(host=socket.gethostname(), ips=native.local_ips(), tunnels=[], warnings=[],
                      bn=broken.BIN.is_file(), frp=all((frp.BINS / f).exists() for f in ('frpc', 'frps')), methods={})
        for module in (native, frp, engine, broken):
            try:
                if module == engine:
                    if not engine.BIN.exists():
                        continue
                    result['methods'] = engine.methods()
                result['tunnels'].extend(module.inventory())
            except (OSError, KeyError, ValueError, subprocess.TimeoutExpired) as e:
                result['warnings'].append(module.__name__ + ' • ' + str(e)[:300])
        return result
    if op == 'comparison':
        return compare.status()
    if op == 'ping':
        return speed.ping(name)
    if op == 'speed':
        return speed.measure(name)
    if op == 'listen':
        speed.listen(name)
        return 'تا ۹۰ ثانیه منتظر یک اتصال از سمت مقابل است.'
    if op == 'status':
        return native.manage('status', name)
    if op == 'preview':
        if d['link'].startswith('bn://'):
            return {k: v for k, v in broken.unpack(d['link']).items() if k != 'token'}
        if d['link'].startswith('frp://'):
            return {k: v for k, v in frp.unpack(d['link']).items() if k not in ('cert', 'token')}
        return engine.import_link(d['link'], False)
    with mutex:
        if op == 'panel':
            return engine.panel(d['action'])
        if op == 'diagnose':
            require(d['tool'] in ('system_status', 'traffic_stats', 'kernel_routes', 'check_update',
                                  'backup_export'), 'گزارش ناشناخته است')
            return engine.call(d['tool'])
        if op == 'compare':
            return compare.launch(d)
        if op == 'cancel':
            return compare.stop()
        if op == 'import':
            if d['link'].startswith('bn://'):
                return broken.create(dict(link=d['link']))
            if d['link'].startswith('frp://'):
                return frp.create(dict(role='kharej', link=d['link']))
            return engine.import_link(d['link'], True)
        if op == 'plan':
            return engine.plan(d['config'], True)
        kind = d['kind']
        if op == 'create':
            c = d['config']
            if kind == 'bn':
                require('link' not in c, 'کد را در اتصال سمت دوم وارد کنید')
                return broken.create(c)
            if kind == 'native':
                return native.manage('create', c['name'], c)
            if kind == 'frp':
                require(c['role'] == 'iran', 'ساخت FRP را از ایران آغاز کنید')
                return frp.create(c)
            if kind == 'ct':
                return engine.plan(c, False)
        if op in ('start', 'stop', 'delete', 'pair', 'test', 'inspect', 'restart'):
            if kind in ('bn', 'bn-existing'):
                return broken.manage(op, name, kind == 'bn-existing')
            if kind == 'native':
                return native.manage(op, name)
            if kind == 'frp':
                return frp.manage(op, name)
            if kind == 'ct':
                if op == 'pair':
                    return engine.call('setup_link_generate', name=name)['link']
                if op == 'delete':
                    return engine.call('delete_tunnel', name=name, confirm=True)
                if op == 'inspect':
                    return engine.call('get_tunnel', name=name)
                if op in ('start', 'stop', 'restart'):
                    return engine.call('tunnel_action', name=name, action=op)
    raise ValueError('درخواست ناشناخته است')


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(12)

    def log_message(self, *args):
        pass

    def reply(self, body, code=200, mime='application/json'):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        if getattr(self, 'session_cookie', None):
            self.send_header('Set-Cookie', self.session_cookie)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; "
                         "object-src 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(body)

    def valid_host(self):
        host = self.headers.get('Host', '')
        return (re.fullmatch(r'(localhost|127\.0\.0\.1)(:\d{1,5})?', host) and
                self.headers.get('Origin', 'http://' + host) == 'http://' + host)

    def do_GET(self):
        page = 'index.html' if self.path == '/' else self.path[1:]
        if page == 'favicon.ico':
            return self.reply(b'', 204)
        if '/' in page:
            return self.upstream()
        if not self.valid_host() or page not in ('index.html', 'app.js', 'style.css', 'guide.html',
                                                 'guide-en.html', 'guide-en.js', 'link.js', 'locale.js', 'font.woff2', 'panel.css', 'methods.js', 'guide.js'):
            return self.reply({}, 404)
        self.reply((WEB / page).read_bytes(), mime=mimetypes.guess_type(page)[0])

    def upstream(self):
        gateway.relay(self, TOKEN.read_text().strip())

    do_PUT = do_DELETE = do_PATCH = upstream

    def do_POST(self):
        if not self.path.startswith('/api/'):
            return self.upstream()
        if not self.valid_host():
            return self.reply({}, 403)
        secret = TOKEN.read_text().strip()
        if len(secret) < 32 or not secrets.compare_digest(
                self.headers.get('Authorization', '').encode(), ('Bearer ' + secret).encode()):
            return self.reply({'error': 'کلید ورود معتبر نیست'}, 401)
        try:
            n = int(self.headers.get('Content-Length', 0))
            require(0 < n <= 32768 and self.headers.get_content_type() == 'application/json',
                    'اندازه یا نوع داده نامعتبر است')
            data = json.loads(self.rfile.read(n))
            require(isinstance(data, dict), 'داده نامعتبر است')
            if self.path == '/api/embedded':
                result, self.session_cookie = gateway.grant(engine.panel('status'), self.headers['Host'], secret)
            elif self.path == '/api/logout':
                gateway.revoke(self.headers['Host'])
                result = True
            else:
                result = dispatch(self.path[5:], data)
        except subprocess.TimeoutExpired:
            return self.reply({'error': 'زمان درخواست تمام شد. وضعیت سرویس را بررسی کنید.'}, 504)
        except (TypeError, AttributeError, KeyError, IndexError, RecursionError):
            return self.reply({'error': 'فیلدهای ورودی ناقص یا نامعتبر است'}, 400)
        except (ValueError, OSError) as exc:
            return self.reply({'error': str(exc)[:1200]}, 400)
        self.reply({'result': result})


if __name__ == '__main__':
    os.umask(0o077)
    ThreadingHTTPServer(('127.0.0.1', 9467), Handler).serve_forever()
