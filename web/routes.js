'use strict';
const gozarRoutes=(()=>{
const L=(fa,en)=>persianLabels?fa:en;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const b = s => '<bdi dir="ltr">'+esc(s)+'</bdi>';
const opt = (v, label=v) => '<option value="'+esc(v)+'">'+esc(label)+'</option>';
const series=new Map(),historyRates=[];
function speedClass(n,active=true){
  return !active?'off':n==null?'unknown':n>=100?'fast':n>=10?'steady':n>0?'slow':'idle';
}
function rateText(v){
  return v==null?'—':(v>0&&v<.01?'<0.01':v.toFixed(2))+' Mbps';
}
function sample(rows,now=performance.now()){
  const keys=new Set();
  for(const t of rows){
    const id=t.kind+'/'+t.name;
    keys.add(id);
    const prev=series.get(id);
    const duration=prev?(now-prev.now)/1000:0;
    const valid=prev&&duration>0&&duration<20&&prev.active&&t.active;
    const rate=(v,last)=>valid&&Number.isFinite(v)&&Number.isFinite(last)&&v>=last?(v-last)*8/duration/1e6:null;
    const rx=rate(t.rx,prev?.rx),tx=rate(t.tx,prev?.tx);
    const points=valid?prev.points.slice(-59):[];
    if(rx!=null&&tx!=null)points.push([rx,tx]);
    t.speed={rx,tx,points};
    series.set(id,{rx:t.rx,tx:t.tx,active:t.active,now,points});
  }
  for(const id of series.keys())if(!keys.has(id))series.delete(id);
  const measured=rows.filter(t=>t.speed.rx!=null&&t.speed.tx!=null);
  const pair=['rx','tx'].map(k=>measured.length?measured.reduce((n,t)=>n+t.speed[k],0):null);
  if(measured.length)historyRates.push(pair);
  if(historyRates.length>60)historyRates.shift();
  return pair;
}
function plot(points,large=false){
  if(points.length<2)return large?'<p>منتظر نمونه‌های ترافیک…</p>':'';
  const max=Math.max(.001,...points.flat()), w=600,h=large?200:65;
  const lines=[0,1].map(k=>{
    const coords=points.map((a,i)=>[i*w/(points.length-1),h/2+(k?1:-1)*a[k]*(h/2-3)/max]);
    const d='M'+coords.map(a=>a.map(v=>v.toFixed(1)).join(',')).join(' L');
    return '<path class="area'+k+'" d="'+d+' L600,'+h/2+' H0 Z"/><path class="curve'+k+'" d="'+d+'"/>';
  }).join('');
  return '<svg class="plot" viewBox="0 0 600 '+h+'" preserveAspectRatio="none" aria-hidden="true"><path class="base" d="M0,'+h/2+'H600"/>'+lines+'</svg>';
}
function cube(status){
  return '<svg class="cube '+status+'" viewBox="0 0 90 94" aria-hidden="true"><path class="shadow" d="M7 67L45 47 83 67 45 87Z"/><g stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path fill="currentColor" fill-opacity=".09" d="M12 25 45 7 78 25 78 61 45 80 12 61Z"/><path fill="currentColor" fill-opacity=".48" d="M12 25 45 7 78 25 45 44Z"/><path fill="currentColor" fill-opacity=".22" d="M12 25 45 44 45 80 12 61Z"/><path fill="none" d="M45 80V44L78 25M19 48l19 11M19 54l19 11M52 62l4-2m4-2 4-2m4-2 4-2" /><path fill="none" opacity=".4" d="M23 20l33 18M34 14l33 18M23 31l33-18M34 37l33-18"/></g></svg>';
}
function diagram(t){
  const {rx,tx}=t.speed, left=speedClass(tx,t.active),right=speedClass(rx,t.active);
  const status=speedClass(rx==null||tx==null?null:rx+tx,t.active);
  const side=(klass,ip,label)=>'<div class="end">'+cube(klass)+'<small>'+label+'</small>'+b(ip||'—')+'</div>';
  return '<div class="diagram">'+side(right,t.local_ip,t.role==='iran'?L('ایران','Iran'):L('خارج','Foreign'))+
    '<div class="pathway '+status+'"><div class="through">'+b(rateText(rx))+' ↓</div><div class="track"><i></i><i></i><i></i></div><div class="through">'+b(rateText(tx))+' ↑</div></div>'+
    side(left,t.remote_ip,t.role==='iran'?L('خارج','Foreign'):L('ایران','Iran'))+'</div>';
}
let cache={ips:[],tunnels:[],warnings:[]},items=[],pending=null,initialized=false,editor='',revision=0;
const request=async(op,data={})=>(await api('/local',{method:'POST',body:JSON.stringify({op,data}),timeout:105000})).result;
const btn=(a,label,cls='')=>'<button type="button" class="btn '+cls+'" data-route="'+a+'">'+esc(label)+'</button>';
const action=(a,fa,en,cls)=>btn(a,L(fa,en),cls);
const fld=(k,label,value='',type='text',rules='')=>'<label>'+esc(label)+'<input dir="ltr" name="'+k+'" type="'+type+'" value="'+esc(value)+'" required '+rules+'></label>';
const pick=(k,label,options)=>'<label>'+esc(label)+'<select name="'+k+'">'+options+'</select></label>';
const peer=t=>'gre://'+btoa(JSON.stringify({role:t.role==='iran'?'kharej':'iran',local_ip:t.remote_ip,remote_ip:t.local_ip,prefix:t.prefix,mtu:t.mtu,name:t.role==='iran'?'gre-ir':'gre-kh'}));
function popup(title,value){
  $('routeTitle').textContent=title;
  $('routeOutput').textContent=typeof value==='string'?value:JSON.stringify(value,null,2);
  $('copyRoute').textContent=L('کپی','Copy');
  $('copyRoute').onclick=()=>copyValue($('routeOutput').textContent);
  $('routeResult').onclose=()=>$('routeOutput').textContent='';
  $('routeResult').showModal();
}
function bar(){
 $('routeBar').innerHTML='<div class="rrow"><h2>'+L('تانل‌های من','My tunnels')+'</h2><div class="rtools">'+
 action('zlmk','＋ ZLMK پیشنهادی','＋ ZLMK · Recommended','primary')+action('native','GRE اصلی','Original GRE')+btn('bn','BrokenNode')+btn('frp','FRP')+action('import','ورود با کد','Pair')+
 action('more','۲۳ روش دیگر','23 protocols')+'</div></div><div class="rrow rlegend"><span>'+L('مکعب راست دریافت، چپ ارسال و خط وسط مجموع سرعت را نشان می‌دهد.','Right cube receives, left cube transmits. The line shows their combined rate.')+'</span>'+
 '<div dir="ltr"><i class="fast">● ≥100</i>　<i class="steady">● 10–100</i>　<i class="slow">● &lt;10 Mbps</i></div></div>';
}
function render(){
 $('routeWarnings').textContent=cache.warnings.join(' • ');
 items=[...cache.tunnels,...allTunnels.map(t=>({name:t.name,kind:'core',role:t.role,local_ip:t.local_ip,remote_ip:t.remote_ip,method:t.method,
 active:t.state==='up',state:t.state,rx:t.status?.rx_bytes,tx:t.status?.tx_bytes,ports:t.ports}))];
 sample(items);
 $('routeList').innerHTML=items.map((t,i)=>{
  const z=t.kind==='zlmk',gre=t.kind==='native',core=t.kind==='core',external=t.kind==='bn-existing';
  const extra=gre?t.inside+' → '+t.peer+' · MTU '+t.mtu:(core||z)?(z&&t.bind==='local'?'127.0.0.1:':'')+(t.ports||[]).join(', '):external?'':t.public+' → '+t.target;
  const toolbar=core?action('manage','مدیریت','Manage')+action('edit','ویرایش','Edit')+action('logs','گزارش','Logs')+action('link','لینک سمت دوم','Peer link'):
    (t.active?action('stop','قطع','Stop'):action('start','وصل','Start'))+
    (gre?action('status','تست اصلی','Original test')+action('ping','پینگ','Ping')+action('listen','آماده‌سازی تست','Listen')+action('speed','سرعت','Speed'):
    external?'':t.kind==='frp'?action('test','تست پورت','Port test'):t.role==='iran'?action('test','تست سرعت','Speed test'):'')+
    (z?action('status','گزارش','Logs')+'<a class="btn" href="'+(persianLabels?'/guide.html':'/guide-en.html')+'#link" target="_blank" rel="noopener">'+L('کانفیگ کاربر','User link')+'</a>':'')+
    (!external&&(z?t.pairable:gre||t.role==='iran')?action('pair','کد اتصال','Pairing code'):'')+(!external?action('delete','حذف','Delete','rdel'):'');
  return '<article class="rbox" data-id="'+i+'"><div class="rrow"><strong>'+b(t.name)+'</strong><span>'+b(gre?L('GRE اصلی','Original GRE'):t.method)+'</span><span class="'+(t.active?'fast':'off')+'">'+
   (t.active?(z?L('● سرویس فعال','● Service running'):L('● فعال','● Active')):t.state==='awaiting peer'?L('منتظر همتا','Awaiting peer'):L('○ قطع','○ Offline'))+'</span></div>'+diagram(t)+
   '<div class="miniPlot">'+plot(t.speed.points)+'</div><div class="rrow rlegend">'+b(extra)+b(t.rx==null?'—':'↓ '+(t.rx/1048576).toFixed(1)+'  ↑ '+(t.tx/1048576).toFixed(1)+' MiB')+
   '</div>'+(z&&t.tcp!=null?'<div class="rrow rlegend">'+b('TCP '+t.tcp+' · UDP '+t.udp)+'<span>'+L('آماده','Idle')+' '+t.idle+' · '+L('حذف بستهٔ دیررس','Stale drops')+' '+t.drops+'</span></div>':'')+'<div class="rtools">'+toolbar+'</div></article>';
 }).join('')||'<div class="rbox rempty">'+L('هنوز تانلی ثبت نشده. برای شروع ZLMK را انتخاب کنید.','No tunnels yet. Start with ZLMK.')+'</div>';
}
async function load(){
 if(!initialized){bar();initialized=true}
 if(pending)return pending;
 const seq=revision;
 pending=(async()=>{
  try{
   const next=await request('state');
   if(seq===revision)cache=next;
  }catch(e){if(seq===revision)cache={...cache,tunnels:[],warnings:[e.message]}}
  if(seq===revision&&loaded&&currentView==='routes'&&!$('routeList').querySelector('button:active'))render();
 })().finally(()=>{if(seq===revision)pending=null});
 return pending;
}
function clear(){
 revision++;pending=null;initialized=false;editor='';
 cache={ips:[],tunnels:[],warnings:[]};items=[];series.clear();historyRates.length=0;
 for(const id of ['routeList','routeBar','routeEditor','routeWarnings','routeOutput'])$(id).replaceChildren();
 $('routeResult').close();$('routeEditor').hidden=true;
}
function close(){
 editor='';$('routeEditor').replaceChildren();$('routeEditor').hidden=true;
 if(location.hash.startsWith('#/routes/')) history.replaceState(null,'','#/routes');
}
function open(kind,c={}){
 if(!['zlmk','native','frp','bn','import'].includes(kind))return;
 editor=kind;
 const host=cache.ips.find(x=>!x.includes(':'))||'';
 const title={zlmk:L('مسیر ایران به ترکیه · ZLMK','Iran to Turkey · ZLMK'),native:L('ساخت GRE اصلی','Original GRE'),bn:'BrokenNode',frp:'FRP',import:L('اتصال سمت دوم','Pair a server')}[kind];
 const area=$('routeEditor'); area.hidden=false;
 const head='<div class="rrow"><h3>'+title+'</h3>'+btn('close','×')+'</div>';
 if((kind==='frp'||kind==='bn')&&!cache[kind]){
  area.innerHTML=head+'<p>'+L('در پوشهٔ پروژه روی هر دو سرور اجرا کنید.','Run in the project folder on both servers.')+'</p><code>sudo bash '+(kind==='bn'?'add-brokennode.sh':'install.sh --full')+'</code>';return;
 }
 const name=fld('name',L('نام تانل','Name'),c.name||(kind==='native'?'gre-kh':kind==='zlmk'?'tr1':'link1'),'text','maxlength="15" pattern="[a-zA-Z][a-zA-Z0-9_\\-]{0,14}"');
 const here=L('ایران','Iran'),away=L('خارج','Foreign');
 const port=(k,label,v)=>fld(k,label,v,'number','min="1024" max="65535"');
 let body,info='';
 if(kind==='native'){
   body=name+pick('role',L('این سرور','This server'),opt('iran',here)+opt('kharej',away))+
    fld('local_ip',L('آدرس همین سرور','Local IPv4'),c.local_ip||host)+fld('remote_ip',L('آدرس مقابل','Remote IPv4'),c.remote_ip||'')+
    fld('prefix',L('سه بخش اول رنج داخلی','Private prefix'),c.prefix||'10.10.90')+fld('mtu','MTU',c.mtu||1390,'number','min="576" max="1476"');
   info=L('روی هر دو سمت رنج و MTU یکسان بگذارید. پروتکل ۴۷ لازم است. اسکریپت اصلی تنظیمات سراسری forwarding و rp_filter و فایروال را تغییر می‌دهد.','Use matching prefixes and MTU. Allow IP protocol 47. The original script changes forwarding, rp_filter and firewall rules.');
 }else if(kind==='zlmk'){
   body=name+pick('direction',L('جهت اتصال','Carrier direction'),opt('reverse',L('معکوس · شروع از ایران','Reverse · start in Iran'))+opt('direct',L('مستقیم · شروع از ترکیه','Direct · start in Turkey')))+
     pick('transport',L('روش انتقال','Transport'),opt('wssnomux','WebSocket + TLS')+opt('tlsnomux','TLS')+opt('aead','AEAD'))+
     fld('iran',here+' IPv4',host)+fld('kharej',L('ترکیه','Turkey')+' IPv4')+port('control',L('پورت کنترل TCP','TCP control port'),8445)+
     pick('bind',L('ورودی ایران','Iran listener'),opt('public',L('عمومی · بدون سنایی','Public · standalone'))+opt('local',L('محلی · پشت سنایی','Local · behind 3x-ui')))+
     fld('ports',L('ایران = ترکیه / نوع','Iran = Turkey / protocol'),'50758=10401/tcp')+
     fld('pool',L('اتصال‌های آماده','Idle connections'),8,'number','min="1" max="64"')+fld('sni',L('نام گواهی داخلی','Internal certificate name'),'peer.gozar.invalid');
   info=L('در حالت معکوس کد ایران را در ترکیه وارد کنید. پورت ۱۰۴۰۱ نود پاسارگاد باید روی localhost ترکیه پاسخ بدهد. اگر ۵۰۷۵۸ در سنایی فعال است، حالت محلی را انتخاب کنید و سنایی را به 127.0.0.1:40001 بفرستید. چند نگاشت را با کاما جدا کنید.','In reverse mode, pair in Turkey with the code from Iran. Check PasarGuard Node at localhost:10401. If 3x-ui owns 50758 choose Local and forward to 127.0.0.1:40001. Separate mappings with commas.');
 }else if(kind==='import'){
   body='<label>'+L('کد خصوصی اتصال','Private pairing code')+'<textarea name="link" dir="ltr" required></textarea></label>';
   info=L('کد را فقط از سرور خودتان بگیرید.','Only use a code from your own server.');
 }else{
   const bn=kind==='bn';
   body=name+pick(bn?'transport':'protocol',L('روش','Transport'),(bn?['tcp','mtcp','mptcp','ws','tcpnomux','kcp','sctp']:['tcp','udp']).map(x=>opt(x)).join(''))+
    fld('iran',here+' IP',host)+fld('kharej',away+' IP')+port('public',L('پورت عمومی ایران','Iran public port'),50758)+port('target',L('پورت مقصد خارج','Foreign target port'),50758)+port('control',L('پورت کنترل','Control port'),bn?8443:7000)+
    (bn?pick('direction',L('جهت','Direction'),opt('reverse',L('معکوس','Reverse'))+opt('direct',L('مستقیم','Direct'))):'');
   info=L('از ایران شروع کنید. کد خصوصی را در سمت خارج وارد کنید.','Start in Iran. Enter the private pairing code abroad.');
 }
 area.innerHTML=head+'<form><div class="rfields">'+body+'</div><p id="routeRange" dir="ltr"></p><p>'+info+'</p><div class="rtools"><button class="btn primary" type="submit">'+(kind==='import'?L('بررسی','Review'):L('ساخت و فعال‌سازی','Create and start'))+'</button><a class="btn" target="_blank" rel="noopener" href="'+(persianLabels?'/guide.html':'/guide-en.html')+'#steps-'+(kind==='import'?'zlmk':kind)+'">'+L('راهنمای گام‌به‌گام','Setup guide')+'</a></div></form>';
 const form=area.querySelector('form'),f=form.elements;
 if(kind==='zlmk'){
  f.direction.onchange=()=>{if(!f.iran.value||!f.kharej.value)[f.iran.value,f.kharej.value]=[f.kharej.value,f.iran.value]};
  f.bind.onchange=()=>{if(/^(50758|40001)=10401\/tcp$/.test(f.ports.value))f.ports.value=(f.bind.value==='local'?'40001':'50758')+'=10401/tcp'};
  f.transport.onchange=()=>f.sni.parentNode.hidden=f.transport.value==='aead';
 }
 if(kind==='native'){
  f.role.value=c.role||'iran';
  const update=()=>{const i=f.role.value==='iran'?1:2;$('routeRange').textContent=f.prefix.value+'.'+i+'/30 → '+f.prefix.value+'.'+(3-i)+'/30'};
  f.role.onchange=()=>{const n=f.namedItem('name');if(['gre-kh','gre-ir'].includes(n.value))n.value=f.role.value==='iran'?'gre-kh':'gre-ir';update()};
  f.prefix.oninput=update;update();
 }
 form.onsubmit=async e=>{
   e.preventDefault();
   const submit=form.querySelector('button[type=submit]');if(submit.disabled)return;submit.disabled=true;
   try{
    const config=Object.fromEntries(new FormData(form));
    for(const k of ['pool','mtu','control','public','target'])if(k in config)config[k]=Number(config[k]);
    let value;
    if(kind==='import'){
      const link=config.link.trim();
      if(link.startsWith('gre://')){
        const parsed=JSON.parse(atob(link.slice(6)));
        if(!cache.ips.includes(parsed.local_ip)||!['iran','kharej'].includes(parsed.role))throw Error(L('آدرس یا نقش این سرور اشتباه است.','Incorrect local IP or role.'));
        return open('native',parsed);
      }
      if(link.startsWith('gozar://')){
        close();navigate('#/import');$('i-import-link').value=link;$('i-import-link').dispatchEvent(new Event('input'));return;
      }
      const preview=await request('preview',{link});
      if(!confirm(L('اتصال با این تنظیمات؟','Pair with these settings?')+'\n'+JSON.stringify(preview,null,2)))return;
      await request('import',{link});
    }else{
      if(kind==='frp')config.role='iran';
      if(!confirm(L('ساخت روی همین سرور؟','Create on this server?')+' '+config.name))return;
      value=await request('create',{config,kind});
      if(kind==='native')value=peer(config);
    }
    close();if(value)popup(L('کد خصوصی سمت مقابل','Private peer code'),value);
    else toast(L('انجام شد','Done'),true);
   }catch(e){toast(e.message,false)}
   finally{submit.disabled=false;await load()}
 };
}
function translate(){
 $('routesHelp').href=persianLabels?'/guide.html':'/guide-en.html';
 if(!initialized)return;
 bar();if(editor){
  const values=Object.fromEntries(new FormData($('routeEditor').querySelector('form')||undefined));
  open(editor,values);
  for(const el of $('routeEditor').querySelectorAll('[name]'))if(el.name in values)el.value=values[el.name];
 }
}
async function onClick(event){
 const target=event.target.closest('[data-route]');if(!target||target.disabled)return;
 const op=target.dataset.route;
 if(op==='close')return close();
 if(op==='more')return navigate('#/add');
 if(['zlmk','native','bn','frp','import'].includes(op)){await load();return open(op)}
 const t=items[Number(target.closest('article').dataset.id)];
 if(op==='manage')return jumpToTunnel(t.name);
 if(t.kind==='core')return navigate('#/t/'+encodeURIComponent(t.name)+'/'+op);
 if(['start','stop','delete'].includes(op)&&!confirm(target.textContent+' '+t.name+' '+L('روی همین سرور؟','on this server?')))return;
 target.disabled=true;
 try{
  let result=op==='pair'&&t.kind==='native'?peer(t):await request(op,{kind:t.kind,name:t.name});
  if(op==='listen')result=L('تا ۹۰ ثانیه از سمت مقابل تست سرعت بگیرید.','Start a speed test from the peer within 90 seconds.');
  if(op==='speed')result='↓ '+result.down+' Mbps   ↑ '+result.up+' Mbps';
  if(op==='ping')result='RTT '+(result.rtt??'—')+' ms   ·   Jitter '+(result.jitter??'—')+' ms   ·   Loss '+result.loss+'%';
  if(result!=null)popup(t.name+' • '+target.textContent,result);
  else toast(L('انجام شد','Done'),true);
 }catch(e){toast(e.message,false)}
 finally{target.disabled=false;await load()}
}
document.getElementById('view-routes').addEventListener('click',onClick);
return {refresh:load,clear,open,translate};
})();
