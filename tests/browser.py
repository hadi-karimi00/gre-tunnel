"""Drive the real embedded dashboard. Only screenshot examples use sample counters."""
from pathlib import Path
import json, os, shutil, sys, time
from playwright.sync_api import sync_playwright

cfg=json.load(sys.stdin)
directory=Path(__file__).resolve().parents[1]/'screenshots'
errors=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(viewport={'width':1440,'height':1020},color_scheme='dark',locale='fa-IR')
    page.set_default_timeout(6000)
    page.on('pageerror',lambda error:(errors.append(str(error)),print('JS',error,error.stack[:240])))
    page.on('console',lambda msg:print(msg.text[:145]) if msg.type=='error' else None)
    def snap(name):
        page.wait_for_timeout(350)
        if os.getenv('GOZAR_SCREENSHOTS'):
            page.screenshot(path=directory/(name+'.png'),animations='disabled',style='#h-host { visibility:hidden } #gz-snow {display:none}')
    page.goto(cfg['base'])
    page.fill('#login-code',cfg['code'])
    page.press('#login-code','Enter')
    page.wait_for_selector('#nav-routes')
    if page.locator('html').get_attribute('lang')!='fa':page.click('#lang-btn')
    page.wait_for_selector('#routeList > *')
    assert not page.locator('#routeWarnings').inner_text(),page.locator('#routeWarnings').inner_text()
    # Synthetic network inventory for a stable demo with documentation addresses.
    start=time.monotonic()
    def state(route):
        if route.request.post_data_json['op']!='state':return route.abort()
        tunnels=[]
        for i,(kind,name,method) in enumerate([('zlmk','istanbul','ZLMK / wssnomux'),('native','gre-tr','GRE'),('frp','ankara','FRP / TCP'),('bn','relay','BrokenNode / TCP')]):
            v=int((time.monotonic()-start+60)*[18700000,4800000,650000,0][i])
            tunnels.append(dict(kind=kind,name=name,method=method,role='iran',active=i!=3,local_ip='192.0.2.10',remote_ip='198.51.100.'+str(20+i),rx=v,tx=int(v*.34),ports=['50758=10401/tcp'],pairable=True,tcp=12,udp=0,idle=8,drops=0,inside='10.10.90.1',peer='10.10.90.2',mtu=1390,public=50760+i,target=10401))
        route.fulfill(json={'result':dict(ips=['192.0.2.10'],warnings=[],tunnels=tunnels,bn=True,frp=True,zlmk=True)})
    page.route('**/local',state)
    def click(key):page.click('[data-route="'+key+'"]')
    click('zlmk')
    page.fill('#routeEditor [name=kharej]','198.51.100.20')
    snap('add-zlmk')
    page.select_option('[name=bind]','local')
    assert page.input_value('#routeEditor [name=ports]')=='40001=10401/tcp'
    page.click('#lang-btn')
    assert page.input_value('#routeEditor [name=ports]')=='40001=10401/tcp'
    page.click('#lang-btn')
    click('close')
    for k in ['native','frp','bn','import']:
        click(k)
        page.wait_for_selector('#routeEditor form')
        if k!='import':snap('add-'+('gre' if k=='native' else k))
        click('close')
    page.wait_for_selector('.cube.fast')
    snap('dashboard')
    page.set_viewport_size({'width':390,'height':844})
    page.wait_for_timeout(400)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    snap('mobile')
    page.set_viewport_size({'width':1440,'height':1020})
    page.click('#lang-btn')
    snap('english')
    page.click('#theme-btn')
    page.wait_for_selector('#dlg-theme')
    page.keyboard.press('Escape')
    page.click('#lang-btn')
    page.click('#nav-test')
    page.wait_for_selector('#view-test')
    snap('method-test')
    page.click('#nav-routes')
    click('more')
    snap('protocols')
    for lang in ['','-en']:
        page.goto(cfg['base'].split('/',3)[0]+'//'+cfg['base'].split('/')[2]+'/guide'+lang+'.html')
        methods=page.locator('#walkMethod option').evaluate_all('options=>options.map(x=>x.value)')
        assert methods[:2]==['zlmk','native'] and len(methods)>=27,methods
        for key in methods:
            page.select_option('#walkMethod',key)
            page.wait_for_function("id=>location.hash==='#steps-'+id",arg=key)
            page.wait_for_timeout(30)
            assert 'undefined' not in page.inner_text('#walkBody')
            if key in ['zlmk','native','atlas'] and not lang:snap(key+'-guide')
        for key in ['pg','sanaei','link']:
            page.evaluate("id=>location.hash=id",key)
            if not lang:snap(key)
        params='?security=tls&sni=example.org&type=tcp#sample'
        page.fill('#source','vless://sample@198.51.100.20:10401'+params)
        page.fill('#address','192.0.2.10')
        page.fill('#port','50758')
        page.click('#generate')
        assert page.input_value('#result')=='vless://sample@192.0.2.10:50758'+params
    browser.close()
    assert not errors,errors
