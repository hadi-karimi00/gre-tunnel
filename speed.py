"""One-shot, bounded TCP throughput on a configured GRE interface."""
import os
import re
import socket
import subprocess
import threading
import time

from native import links, owned, read, require

PORT = 45209
SIZE = 16 * 1024 * 1024
BLOCK = os.urandom(65536)
guard = threading.Lock()
listeners = {}


def endpoint(name):
    c = read(name)
    row = links().get(name, {})
    require(owned(c, row) and 'UP' in row.get('flags', []), 'رابط GRE فعال نیست')
    return c


def ping(name):
    c = endpoint(name)
    p = subprocess.run(['ping', '-n', '-I', name, '-c', '8', '-i', '0.25', '-w', '6', c['peer']],
                       capture_output=True, text=True, timeout=8, env=dict(os.environ, LC_ALL='C'))
    match = re.search(r'([\d.]+)% packet loss', p.stdout)
    require(match, 'اجرای پینگ ناموفق بود')
    stats = re.search(r'= [\d.]+/([\d.]+)/[\d.]+/([\d.]+) ms', p.stdout)
    return dict(loss=float(match[1]), rtt=float(stats[1]) if stats else None,
                jitter=float(stats[2]) if stats else None)


def transfer(sock, send):
    start = time.monotonic()
    left = SIZE
    while left:
        require(time.monotonic() - start < 30, 'زمان انتقال تمام شد')
        if send:
            sock.sendall(BLOCK)
            left -= len(BLOCK)
        else:
            chunk = sock.recv(min(left, len(BLOCK)))
            require(chunk, 'ارتباط قطع شد')
            left -= len(chunk)
    if send:
        require(sock.recv(1) == b'!', 'تأیید دریافت نشد')
    else:
        sock.sendall(b'!')
    return round(SIZE * 8 / (time.monotonic() - start) / 1e6, 2)


def bind(c, port):
    s = socket.socket()
    try:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_BINDTODEVICE, c['name'].encode() + b'\0')
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        s.bind((c['inside'], port))
        return s
    except Exception:
        s.close()
        raise


def listen(name):
    c = endpoint(name)
    with guard:
        require(name not in listeners, 'پاسخ‌دهنده فعال است')
        s = bind(c, PORT)
        s.listen(1)
        s.settimeout(90)
        listeners[name] = s
    def serve():
        try:
            with s:
                conn, (host, _) = s.accept()
                with conn:
                    conn.settimeout(6)
                    if host == c['peer'] and conn.recv(4, socket.MSG_WAITALL) == b'GZR1':
                        transfer(conn, False)
                        transfer(conn, True)
        except (OSError, ValueError):
            pass
        finally:
            with guard:
                listeners.pop(name, None)
    global worker
    worker = threading.Thread(target=serve, daemon=True)
    worker.start()


def measure(name):
    c = endpoint(name)
    with bind(c, 0) as s:
        s.settimeout(6)
        s.connect((c['peer'], PORT))
        s.sendall(b'GZR1')
        return dict(up=transfer(s, True), down=transfer(s, False))
