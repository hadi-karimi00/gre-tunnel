"""Optional upstream integration tests with an isolated, temporary state directory."""
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import engine


@unittest.skipUnless(os.environ.get('CTUNNEL_TEST_BINARY'), 'set CTUNNEL_TEST_BINARY to a trusted v2.2.2 executable')
class TestUpstream(unittest.TestCase):
    def test_plans_and_links(self):
        with tempfile.TemporaryDirectory() as d, \
                patch.object(engine, 'BIN', Path(os.environ['CTUNNEL_TEST_BINARY']).resolve()), \
                patch.object(engine, 'STORE', Path(d)):
            engine.methods.cache_clear()
            self.addCleanup(engine.methods.cache_clear)
            methods = engine.methods()
            self.assertEqual(len(methods), 23)
            base = dict(name='demo', role='iran', local_ip='192.0.2.10', remote_ip='198.51.100.20',
                        ports=['50758=50758'], profile='auto')
            n = 0
            for method, caps in methods.items():
                for direction in ('direct', 'reverse'):
                    if caps[direction + '_available']:
                        with self.subTest(method=method, direction=direction):
                            c = dict(base, method=method, reverse=direction == 'reverse')
                            self.assertTrue(engine.plan(c, True)['dry_run'])
                            n += 1
            self.assertEqual(n, 31)
            self.assertEqual(engine.inventory(), [])
            engine.call('create_tunnel', **base, method='tcp', reverse=True, start=False)
            self.assertEqual(engine.inventory()[0]['method'], 'tcp')
            link = engine.call('setup_link_generate', name='demo')['link']
            result = engine.import_link(link, False)
            self.assertEqual(result['role'], 'kharej')
            self.assertNotIn('token_preview', result)
