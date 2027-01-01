"""Change the dashboard listener while both state writers are stopped."""
import ipaddress
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile


def save(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, mode='w', delete=False) as out:
        json.dump(data, out, indent=2)
        out.flush()
        os.fsync(out.fileno())
    os.replace(out.name, path)


def configure(root, host):
    os.umask(0o077)
    state = json.loads((root/'state.json').read_text())
    panel = json.loads((root/'panel.json').read_text())
    if host == 'local':
        panel.update(public_access=False, domain='', cert_file='', key_file='')
    else:
        ip = ipaddress.IPv4Address(host)
        if ip.is_unspecified or ip.is_loopback or ip.is_multicast or ip.is_link_local or ip.is_reserved:
            raise ValueError('Enter the server IPv4 address')
        folder = Path(tempfile.mkdtemp(dir=root, prefix='panel-ip-'))
        cert, key = folder/'cert.pem', folder/'key.pem'
        subprocess.run(['openssl','req','-x509','-newkey','ec','-pkeyopt',
                        'ec_paramgen_curve:prime256v1','-nodes','-days','365',
                        '-keyout',str(key),'-out',str(cert),'-subj','/CN='+host,
                        '-addext','subjectAltName=IP:'+host,
                        '-addext','basicConstraints=critical,CA:FALSE',
                        '-addext','extendedKeyUsage=serverAuth'],check=True)
        panel.update(public_access=True, domain=host, cert_file=str(cert), key_file=str(key))
        print(f"https://{host}:{state.get('panel_port',9467)}/",flush=True)
        subprocess.run(['openssl','x509','-in',str(cert),'-noout','-fingerprint','-sha256'],check=True)
    state['panel_code'] = secrets.token_hex(32)
    save(root/'state.json', state)
    save(root/'panel.json', panel)


if __name__ == '__main__':
    configure(Path('/etc/gozar'), sys.argv[1])
