import hashlib
import http.client
import json
from pathlib import Path
import socket
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch

import engine
import frp
import native
import server
import speed

BASE = dict(name='gre-kh', role='iran', local_ip='192.0.2.10',
            remote_ip='198.51.100.20', prefix='10.10.90', mtu=1390)
CONFIG = '''LOCAL_IP=192.0.2.10
REMOTE_IP=198.51.100.20
TUN_IP=10.10.90.1
PEER_IP=10.10.90.2
MTU=1390
'''
ROW = dict(flags=['UP'], linkinfo=dict(info_kind='gre', info_data={
    'local': BASE['local_ip'], 'remote': BASE['remote_ip']}))


class TestGRE(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for obj, attr, value in [(native, 'LEGACY', Path(tmp.name)), (native, 'links', lambda: {}),
                                 (native, 'local_ips', lambda: [BASE['local_ip']])]:
            change = patch.object(obj, attr, value)
            change.start()
            self.addCleanup(change.stop)

    def test_exact_script(self):
        self.assertEqual(hashlib.sha256(native.SCRIPT.read_bytes()).hexdigest(),
                         '8eb5909de31113716f977b96e1ceb865b59c3b996f153209898a4d12ae58d5ab')
        subprocess.run(['bash', '-n', native.SCRIPT], check=True)

    def test_roles(self):
        self.assertEqual(native.config(BASE)['inside'], '10.10.90.1')
        self.assertEqual(native.config(dict(BASE, role='kharej'))['inside'], '10.10.90.2')

    @patch('native.run', return_value='[]')
    @patch('native.subprocess.run', return_value=subprocess.CompletedProcess([], 0, 'ok', ''))
    def test_original_actions(self, command, run):
        native.manage('create', 'gre-kh', BASE)
        self.assertEqual(command.call_args.args[0], ['bash', str(native.SCRIPT), 'install'])
        self.assertEqual(command.call_args.kwargs['input'], '1\ngre-kh\n192.0.2.10\n198.51.100.20\n10.10.90\n1390\n')
        native.path('gre-kh').write_text(CONFIG)
        with patch.object(native, 'links', return_value={'gre-kh': ROW}):
            self.assertTrue(native.inventory()[0]['active'])
            native.manage('status', 'gre-kh')
            self.assertEqual(command.call_args.args[0][-2:], ['status', 'gre-kh'])
            native.manage('stop', 'gre-kh')
            self.assertEqual(command.call_args.args[0][-2:], ['down', 'gre-kh'])
        native.manage('start', 'gre-kh')
        run.assert_called_with('systemctl', 'enable', '--now', 'gre-tunnel@gre-kh.service', timeout=50)
        native.manage('delete', 'gre-kh')
        self.assertEqual(command.call_args.args[0][-2:], ['remove', 'gre-kh'])

    def test_bad_values(self):
        for invalid in [dict(name='../a'), dict(name='gre0'), dict(name='eth0;id'),
                        dict(mtu=1477), dict(prefix='1.1.1'), dict(prefix='10.0.0\n'),
                        dict(local_ip=BASE['remote_ip']), dict(remote_ip='127.0.0.1')]:
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                native.config(dict(BASE, **invalid))

    def test_config_not_sourced_by_panel(self):
        native.path('gre-kh').write_text(CONFIG.replace('1390', '$(echo 1390)'))
        with self.assertRaises(ValueError):
            native.manage('delete', 'gre-kh')

    def test_ownership_and_duplicates(self):
        native.path('gre-kh').write_text(CONFIG)
        with patch.object(native, 'links', return_value={'gre-kh': {'linkinfo': {'info_kind': 'veth'}}}):
            with self.assertRaises(ValueError):
                native.manage('delete', 'gre-kh')
        for change in (dict(prefix='10.10.91'), dict(remote_ip='203.0.113.1')):
            with self.assertRaises(ValueError):
                native.check(dict(BASE, name='gre-tr', **change))

    @patch('native.run', return_value='[{"dst":"10.10.0.0/16","dev":"eth0"}]')
    def test_overlap(self, _):
        with self.assertRaises(ValueError):
            native.check(BASE)

    def test_transfer(self):
        left, right = socket.socketpair()
        with left, right:
            left.settimeout(4)
            right.settimeout(4)
            t = threading.Thread(target=speed.transfer, args=(left, True))
            t.start()
            self.assertGreater(speed.transfer(right, False), 0)
            t.join(5)
            self.assertFalse(t.is_alive())


class TestOthers(unittest.TestCase):
    def test_frp(self):
        c = dict(name='test', iran=BASE['local_ip'], kharej=BASE['remote_ip'], role='iran',
                 control=7000, protocol='tcp', public=50758, target=50759)
        s = frp.render(c, 'a'*64, '/run/credentials/test')
        self.assertIn('allowPorts = [{ single = 50758 }]', s)
        self.assertIn('transport.tls.force = true', s)
        client = frp.render(dict(c, role='kharej'), 'a'*64, '/run/credentials/test')
        self.assertIn('localPort = 50759', client)
        self.assertIn('transport.tls.trustedCaFile', client)
        for fields in [dict(public=7000), dict(target=22), dict(iran='bad'), dict(protocol='http')]:
            with self.assertRaises(ValueError):
                frp.validate(dict(c, **fields))

    def test_verdict(self):
        rows = engine.measured('🟢 REVERSE  tcp  5.2 ms ±0.2   0%    1.10 Gbps   5.10 Mbps\n'
                               '🟡 DIRECT   gre  6.0 ms ±1.2   20%   FAILED      unmeasured')
        self.assertEqual(rows[0]['down'], 1100)
        self.assertEqual(rows[0]['up'], 5.1)
        self.assertFalse(rows[1]['ok'])
        self.assertIsNone(rows[1]['up'])

    def test_api(self):
        with tempfile.TemporaryDirectory() as d, patch.object(server, 'TOKEN', Path(d)/'key'):
            server.TOKEN.write_text('a'*64)
            svc = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
            thread = threading.Thread(target=svc.serve_forever)
            thread.start()
            try:
                def request(**headers):
                    client = http.client.HTTPConnection(*svc.server_address, timeout=3)
                    client.request('POST', '/api/comparison', '{}', {'Content-Type': 'application/json', **headers})
                    res = client.getresponse()
                    json.loads(res.read())
                    client.close()
                    return res.status
                auth = 'Bearer ' + 'a'*64
                self.assertEqual(request(), 401)
                self.assertEqual(request(Authorization=auth, Host='untrusted.example'), 403)
                self.assertEqual(request(Authorization=auth, Origin='http://untrusted.example'), 403)
                self.assertEqual(request(Authorization=auth), 200)
            finally:
                svc.shutdown()
                svc.server_close()
                thread.join()


if __name__ == '__main__':
    unittest.main()
