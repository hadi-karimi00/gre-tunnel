import base64
import json
import unittest

import broken


class TestExtensions(unittest.TestCase):
    def test_streams(self):
        for method in broken.STREAMS:
            for direction in ('direct', 'reverse'):
                data = dict(name='edge', direction=direction, transport=method,
                            iran='192.0.2.10', kharej='192.0.2.20', public=50758,
                            target=50759, control=8443, token='f'*64, role='iran')
                link = 'bn://' + base64.urlsafe_b64encode(json.dumps(data).encode()).decode()
                left, right = broken.settings(data), broken.settings(broken.unpack(link))
                listener, peer = (left, right) if direction == 'reverse' else (right, left)
                self.assertEqual(listener['bind_addr'], peer['remote_addr'])
                self.assertEqual(left['ports'], ['50758=50759'])
                self.assertEqual(right['target_host'], '127.0.0.1')
                self.assertEqual(right['encryption'], 'aead')
                for bad in [dict(token=''), dict(name='../bad'), dict(control=50758),
                            dict(direction='other'), dict(transport='other'), dict(target=22)]:
                    with self.assertRaises(ValueError):
                        broken.settings(dict(data, **bad))
