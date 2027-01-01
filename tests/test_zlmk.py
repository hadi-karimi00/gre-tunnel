import os
from pathlib import Path
import json
import socket
import subprocess
import tempfile
import threading
import time
import unittest

import zlmk
import tasks
from unittest.mock import patch

EXE=Path(os.environ.get('ZLMK_TEST_BINARY','bin/gozar-zlmk')).resolve()
BASE=dict(name='tr1',iran='192.0.2.10',kharej='198.51.100.20',pool=2,bind='local',
          sni='peer.gozar.invalid',control=18445,ports='50758=10401/both')


def free():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        return sock.getsockname()[1]


class TestZLMK(unittest.TestCase):
    def test_validation(self):
        for invalid in ('0=10401','8080=9467','8445=1','40001=22','99999','4001,4001','5000=30/any'):
            with self.assertRaises(ValueError):
                zlmk.parse_ports(invalid,8445)

    def test_private_pairing(self):
        listener=zlmk.generate(dict(BASE,transport='wssnomux',direction='reverse'))
        link=zlmk.pairing(listener)
        peer=zlmk.unpack(link)
        self.assertEqual(peer['bind'],'local')
        self.assertFalse(peer['local_key'])
        self.assertTrue(listener['local_key'])
        self.assertEqual(peer['peer_cert'],listener['peer_cert'])
        self.assertEqual(zlmk.settings(listener)['user_bind'],'127.0.0.1')
        preview=tasks.execute('preview',{'link':link})
        self.assertEqual(preview['role'],'kharej')
        self.assertTrue({'local_key','token','peer_cert'}.isdisjoint(preview))
        with self.assertRaises(ValueError):
            zlmk.pairing(peer)
        for fields in [dict(control=9467),dict(iran=BASE['kharej']),dict(bind='invalid'),
                       dict(pool=65),dict(sni='example.com/../test'),dict(name='../test')]:
            with self.assertRaises(ValueError):
                zlmk.validate(dict(listener,**fields))

    def test_lifecycle(self):
        with tempfile.TemporaryDirectory() as d, patch.object(zlmk,'ROOT',Path(d)), \
             patch.object(zlmk,'BIN',Path(__file__)), patch.object(zlmk,'local_ips',return_value=[BASE['iran']]), \
             patch.object(zlmk,'run',return_value='active'), patch.object(zlmk.time,'sleep'):
            config=dict(BASE,transport='aead',direction='reverse')
            link=tasks.execute('create',dict(kind='zlmk',config=config))
            args=dict(kind='zlmk',name=config['name'])
            self.assertEqual(tasks.execute('pair',args),link)
            with self.assertRaises(FileExistsError):
                tasks.execute('create',dict(kind='zlmk',config=config))
            for op in ('stop','start','delete'):
                tasks.execute(op,args)
            self.assertFalse(list(Path(d).iterdir()))

    @unittest.skipUnless(EXE.exists(),'build gozar-zlmk before the live transport checks')
    def test_transfers(self):
        for method in ('wssnomux','tlsnomux','aead'):
            for direction in ('reverse','direct'):
                with self.subTest(method=method,direction=direction):
                    self.exercise(method,direction)

    def exercise(self,method,direction):
        with tempfile.TemporaryDirectory() as d, socket.socket() as tcp, socket.socket(type=socket.SOCK_DGRAM) as udp:
            tcp.bind(('127.0.0.1',0))
            dst=tcp.getsockname()[1]
            tcp.listen()
            udp.bind(('127.0.0.1',dst))
            public,ctl=free(),free()
            listener=zlmk.generate(dict(BASE,transport=method,direction=direction,control=ctl,ports=f'{public}={dst}/both'))
            other=zlmk.unpack(zlmk.pairing(listener))
            self.assertFalse(other['local_key'])
            self.assertNotEqual(listener['role'],other['role'])
            assert listener['token']==other['token']
            def echo_tcp():
                conn,_=tcp.accept()
                with conn:
                    while buf:=conn.recv(65536):
                        conn.sendall(buf)
            def echo_udp():
                payload,host=udp.recvfrom(8192)
                udp.sendto(payload,host)
            procs=[]
            try:
                for c in (listener,other):
                    cfg=zlmk.settings(c)
                    cfg['listen_addr' if c is listener else 'remote_addr']=f'127.0.0.1:{ctl}'
                    filename=Path(d)/(c['role']+'.json')
                    filename.write_text(json.dumps(cfg))
                    procs.append(subprocess.Popen([EXE,'-c',filename],env=dict(os.environ,RUNTIME_DIRECTORY=d if c['role']=='iran' else ''),stderr=subprocess.PIPE))
                for _ in range(100):
                    if (Path(d)/'measure.sock').exists():break
                    time.sleep(.04)
                time.sleep(.4)
                for p in procs:
                    if p.poll() is not None:self.fail(p.stderr.read().decode())
                with socket.socket(socket.AF_UNIX) as sock:
                    sock.settimeout(15)
                    sock.connect(str(Path(d)/'measure.sock'))
                    result=sock.recv(1024).decode().strip()
                    self.assertTrue(result.startswith('RTT '),result)
                threading.Thread(target=echo_tcp,daemon=True).start()
                threading.Thread(target=echo_udp,daemon=True).start()
                with socket.create_connection(('127.0.0.1',public),timeout=10) as s:
                    data=os.urandom(131073)
                    s.sendall(data)
                    with s.makefile('rb') as stream:
                        received=stream.read(len(data))
                    self.assertTrue(received==data,'TCP mismatch')
                    if method=='wssnomux' and direction=='reverse':
                        for _ in range(40):
                            path=Path(d)/'counters.json'
                            current=json.loads(path.read_text()) if path.exists() else {}
                            if current.get('rx',0)>=len(data):break
                            time.sleep(.1)
                        self.assertGreaterEqual(current['rx'],len(data))
                        self.assertGreaterEqual(current['tx'],len(data))
                        self.assertEqual(current['tcp'],1)
                with socket.socket(type=socket.SOCK_DGRAM) as s:
                    s.settimeout(8)
                    data=os.urandom(1292)
                    s.sendto(data,('127.0.0.1',public))
                    self.assertTrue(s.recv(8192)==data,'UDP mismatch')
                print('PASS',method,direction,'TCP + UDP',result,flush=True)
            finally:
                for p in procs:p.terminate()
                for p in procs:
                    try:p.wait(4)
                    except subprocess.TimeoutExpired:p.kill();p.wait()
                    p.stderr.close()
