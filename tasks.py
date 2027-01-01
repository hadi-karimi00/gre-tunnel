"""One local operation over stdin. No network listener or external management daemon."""
import json
import os
import subprocess
import sys
import broken
import frp
import native
import speed
import zlmk
from native import name_of, require


def execute(op, data):
    if op == 'state':
        result = dict(ips=native.local_ips(), tunnels=[], warnings=[],
                      zlmk=zlmk.BIN.is_file(), bn=broken.BIN.is_file(), frp=all((frp.BINS / f).exists() for f in ('frpc', 'frps')))
        for module in (zlmk, native, frp, broken):
            try:
                result['tunnels'].extend(module.inventory())
            except (OSError, KeyError, ValueError, subprocess.TimeoutExpired) as e:
                result['warnings'].append(module.__name__ + ' • ' + str(e)[:300])
        return result
    if op in ('preview', 'import'):
        link = data['link']
        require(link.startswith(('bn://','frp://','zlmk://')), 'Invalid link')
        module = zlmk if link.startswith("zlmk://") else broken if link.startswith('bn://') else frp
        config = module.unpack(link)
        if op == 'preview':
            return {k:v for k,v in config.items() if k not in ('cert','token','peer_cert','local_key')}
        return module.create(dict(role='kharej', link=link))
    kind = data['kind']
    if op == 'create':
        config = data['config']
        require('link' not in config, 'Use the pairing form')
        if kind == 'native':
            return native.manage(op, config['name'], config)
        if kind == 'zlmk':
            return zlmk.create(config)
        if kind == 'bn':
            return broken.create(config)
        if kind == 'frp':
            require(config['role']=='iran', 'Start on the Iran server')
            return frp.create(config)
    name = name_of(data['name'])
    if kind=='zlmk':
        return zlmk.manage(op,name)
    if kind == 'native':
        if op in ('ping','speed'):
            return (speed.ping if op=='ping' else speed.measure)(name)
        if op == 'listen':
            speed.endpoint(name)
            native.run('systemctl','start','gozar-measure@'+name+'.service')
            return True
        if op in ('status','start','stop','delete'):
            return native.manage(op,name)
    if op in ('start','stop','delete','test','pair'):
        if kind in ('bn','bn-existing'):
            return broken.manage(op,name,kind=='bn-existing')
        if kind=='frp':
            return frp.manage(op,name)
    raise ValueError('Invalid operation')


if __name__ == '__main__':
    os.umask(0o077)
    if len(sys.argv)==3 and sys.argv[1]=='listen':
        name = name_of(sys.argv[2])
        speed.listen(name)
        speed.worker.join(160)
    else:
        try:
            request = json.load(sys.stdin)
            print(json.dumps(dict(result=execute(request['op'],request['data']))))
        except (ValueError, KeyError, OSError, TypeError, IndexError, AttributeError,
                RecursionError, subprocess.TimeoutExpired) as exc:
            print(json.dumps(dict(error=str(exc)[:1200] or 'Invalid request')))
