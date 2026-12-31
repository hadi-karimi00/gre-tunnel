"""Loopback gateway for the complete official UI. Both logins are required."""
from http.client import HTTPConnection, HTTPException
from http.cookies import SimpleCookie
import re
import secrets
import threading
import time

from native import require

lock = threading.Lock()
grants = {}
MAX_BODY = 128 * 1024 * 1024


def grant(status, host, token):
    base = status.get('base_path', '')
    require(status.get('service') == 'active' and status.get('allowed_ips') == '127.0.0.1,::1'
            and not status.get('domain') and not status.get('tls_enabled')
            and re.fullmatch('/[a-zA-Z0-9_-]{6,64}', base)
            and 1024 <= status['port'] <= 65535 and status['port'] != 9467,
            'پنل رسمی باید در حالت دسترسی محلی فعال باشد')
    sid = secrets.token_urlsafe(32)
    now = time.monotonic()
    with lock:
        for key in list(grants):
            if grants[key][0] <= now:
                grants.pop(key)
        if len(grants) >= 64:
            grants.pop(next(iter(grants)))
        grants[sid] = (now + 3600, host, base, status['port'], token)
    return base + '/', f'gozar_ui={sid}; HttpOnly; SameSite=Strict; Path={base}/; Max-Age=3600'


def revoke(host):
    with lock:
        for key in list(grants):
            if grants[key][1] == host:
                del grants[key]


def relay(h, token):
    if not h.valid_host() or h.headers.get('Sec-Fetch-Site', 'same-origin') not in ('same-origin', 'none'):
        return h.reply({}, 403)
    cookies = SimpleCookie()
    cookies.load(h.headers.get('Cookie', ''))
    with lock:
        entry = grants.get(cookies['gozar_ui'].value) if 'gozar_ui' in cookies else None
    if not entry:
        return h.reply({}, 403)
    deadline, host, base, port, secret = entry
    if (time.monotonic() >= deadline or host != h.headers['Host'] or secret != token or
            not h.path.startswith(base + '/') or '..' in h.path.split('?')[0] or
            h.headers.get('Transfer-Encoding')):
        return h.reply({}, 403)
    try:
        n = int(h.headers.get('Content-Length', 0))
    except ValueError:
        return h.reply({}, 400)
    if not 0 <= n <= MAX_BODY:
        return h.reply({}, 413)
    headers = {'Host': host, 'Content-Length': str(n)}
    for k in ('Origin', 'Accept', 'Content-Type', 'Last-Event-ID', 'X-CSRF-Token', 'X-Requested-With'):
        if h.headers.get(k):
            headers[k] = h.headers[k]
    headers['Cookie'] = '; '.join(item.OutputString() for k, item in cookies.items()
                                  if re.fullmatch('ct_session_v2_[0-9a-f]{24}', k))
    conn = HTTPConnection('127.0.0.1', port, timeout=100)
    started = False
    try:
        conn.request(h.command, h.path, h.rfile.read(n) if n else None, headers)
        res = conn.getresponse()
        h.send_response(res.status)
        started = True
        h.send_header('X-Frame-Options', 'SAMEORIGIN')
        h.send_header('Cache-Control', 'no-store')
        for k, v in res.getheaders():
            if k.lower() == 'content-security-policy':
                v = re.sub('frame-ancestors [^;]*', "frame-ancestors 'self'", v)
            elif k.lower() == 'set-cookie':
                if not v.startswith('ct_session_v2_'):
                    continue
            elif k.lower() not in ('content-type', 'content-disposition', 'x-content-type-options',
                                   'referrer-policy', 'permissions-policy', 'content-encoding'):
                continue
            h.send_header(k, v)
        h.end_headers()
        while True:
            chunk = res.read1(65536)
            if not chunk:
                break
            h.wfile.write(chunk)
    except (OSError, HTTPException):
        if not started:
            h.reply({'error':'پنل C-Tunnel در دسترس نیست'}, 502)
    finally:
        conn.close()
