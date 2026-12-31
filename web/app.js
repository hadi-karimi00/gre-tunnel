'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const b = s => '<bdi dir="ltr">'+esc(s)+'</bdi>';
const opt = (v, label=v) => '<option value="'+esc(v)+'">'+esc(label)+'</option>';
const fa = n => Number(n).toLocaleString(english?'en-US':'fa-IR',{maximumFractionDigits:2});
const ask=s=>window.confirm(tr(s));
const pages = {overview:'نمای کلی ترافیک',suite:'C-Tunnel',home:'تانل‌ها',new:'ساخت تانل',lab:'تست و مقایسه',library:'راهنمای روش‌ها'};
let key='', state={}, tab='home', kind='native', timer, lastReport='', busy=false;
const samples=new Map();
function toast(message,error=false){
  clearTimeout(timer);
  $('toast').textContent=message;
  $('toast').hidden=false;
  $('toast').className=error?'error':'';
  timer=setTimeout(()=>$('toast').hidden=true,error?9000:4000);
}
async function api(op,data={}){
  const res=await fetch('/api/'+op,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(data)});
  const obj=await res.json();
  if(!res.ok) throw Error(obj.error||'درخواست ناموفق بود');
  return obj.result;
}
async function work(btn,fn){
  if(btn?.disabled) return;
  if(btn) btn.disabled=true;
  try {await fn()}catch(e){toast(e.message,true)}
  finally{if(btn) btn.disabled=false}
}
function display(title,value,secret=false){
  $('heading').textContent=title;
  $('content').innerHTML=(secret?'<p class="warn">این کد خصوصی است. فقط در پنل سرور مقابل وارد کنید.</p>':'')+'<pre id="output" dir="auto"></pre><button id="copy">کپی</button>';
  $('output').textContent=typeof value==='string'?value:JSON.stringify(value,null,2);
  $('copy').onclick=async()=>{
    try{await navigator.clipboard.writeText($('output').textContent);$('copy').textContent='کپی شد'}
    catch{const range=document.createRange();range.selectNodeContents($('output'));getSelection().removeAllRanges();getSelection().addRange(range)}
  };
  $('dialog').showModal();
}
$('dialog').onclose=()=>$('content').replaceChildren();
function show(page){
  tab=page;
  for(const p of Object.keys(pages)) $(p).hidden=p!==page;
  $('title').textContent=pages[page];
  document.querySelectorAll('nav button').forEach(el=>el.classList.toggle('selected',el.dataset.tab===page));
  if(page==='new') builder('native');
  if(page==='lab') readReport();
  window.scrollTo(0,0);
}
function choose(value){
  show('new');
  builder(value==='native'||value==='bn'||value==='frp'||value==='import'||value==='ct'?value:'ct',value);
}
function size(n){
  const i=Math.min(4,Math.floor(Math.log(Math.max(1,n))/Math.log(1024)));
  return fa(n/1024**i)+' '+['B','KB','MB','GB','TB'][i];
}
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
  return '<div class="diagram">'+side(right,t.local_ip,t.role==='iran'?'ایران':'خارج')+
    '<div class="pathway '+status+'"><div class="through">'+b(rateText(rx))+' ↓</div><div class="track"><i></i><i></i><i></i></div><div class="through">'+b(rateText(tx))+' ↑</div></div>'+
    side(left,t.remote_ip,t.role==='iran'?'خارج':'ایران')+'</div>';
}
let totals=[null,null];
function list(){
  const rows=state.tunnels, active=rows.filter(t=>t.active).length;
  document.querySelector('.hero').hidden=rows.length>0;
  $('live').textContent=tr('به‌روز در')+' '+new Date().toLocaleTimeString(english?'en-GB':'fa-IR');
  $('stats').innerHTML=[['فعال محلی',active+' / '+rows.length],['↓ دریافت لحظه‌ای',rateText(totals[0])],['↑ ارسال لحظه‌ای',rateText(totals[1])],['حجم ثبت‌شده',size(rows.reduce((n,t)=>n+(t.rx||0)+(t.tx||0),0))]].map(([label,v])=>'<div><small>'+label+'</small><strong>'+esc(v)+'</strong></div>').join('');
  $('chart').innerHTML='<div class="chartlabels">'+b('↓ '+rateText(totals[0]))+' '+b('↑ '+rateText(totals[1]))+'</div>'+plot(historyRates,true);
  $('byTunnel').innerHTML='<table><tr><th>نام</th><th>روش</th><th>سرعت دریافت</th><th>سرعت ارسال</th><th>کل دریافت</th><th>کل ارسال</th></tr>'+
    rows.map(t=>'<tr>'+[t.name,t.method,rateText(t.speed.rx),rateText(t.speed.tx),t.rx==null?'—':size(t.rx),t.tx==null?'—':size(t.tx)].map(v=>'<td>'+b(v)+'</td>').join('')+'</tr>').join('')+'</table>';
  $('list').innerHTML=rows.map((t,i)=>{
    if($('filter').value!=='all' && t.active!==($('filter').value==='up'))return '';
    if(![t.name,t.method,t.local_ip,t.remote_ip].join(' ').toLowerCase().includes($('search').value.toLowerCase().trim()))return '';
    const btn=(op,text)=>'<button data-row="'+i+'" data-op="'+op+'" class="'+(op==='delete'?'danger':'')+'">'+text+'</button>';
    const gre=t.kind==='native', ct=t.kind==='ct';
    const extra=t.kind==='bn-existing'?'مدیر اصلی':gre?b(t.inside+' → '+t.peer)+' · '+b('MTU '+t.mtu):ct?b((t.ports||[]).join(', '))+' '+(t.reverse?'معکوس':'مستقیم'):b(t.public+' → '+t.target);
    return '<article class="box tunnel"><div class="row between"><h3>'+b(t.name)+'　<span class="chip">'+(gre?'GRE اصلی':ct?'C-Tunnel / '+esc(t.method):esc(t.method))+'</span></h3><span class="chip '+(t.active?'good':'bad')+'">'+(t.active?'● فعال':'○ قطع')+'</span></div>'+
      diagram(t)+'<div class="miniPlot">'+plot(t.speed.points)+'</div><div class="row between meta"><small>'+extra+'</small>'+
      (t.rx!=null?'<small>'+b('↓ '+size(t.rx)+'   ↑ '+size(t.tx))+'</small>':'<small>شمارنده در دسترس نیست</small>')+'</div>'+
      '<div class="row actions">'+(t.active?btn('stop','قطع'):btn('start','وصل'))+
      (gre?btn('status','تست اصلی')+btn('lab','پینگ و سرعت')+btn('pair','کد اتصال'):ct?btn('pair','لینک اتصال')+btn('inspect','جزئیات و پینگ')+btn('restart','راه‌اندازی مجدد'):t.kind==='bn-existing'?'':t.kind==='bn'?(t.role==='iran'?btn('test','تست سرعت')+btn('pair','کد اتصال'):''):btn('test','تست پورت')+(t.role==='iran'?btn('pair','کد اتصال'):''))+(t.kind==='bn-existing'?'':btn('delete','حذف'))+'</div></article>';
  }).join('')||'<div class="box empty"><h3>تانلی در این فهرست نیست</h3><p>برای شروع، سرور فعلی و آدرس سمت مقابل را مشخص کنید.</p><button data-choose="native">＋ ساخت GRE</button></div>';
}
async function refresh(){
  if(busy)return;
  busy=true;
  try{
    state=await api('state');
    totals=sample(state.tunnels);
    $('host').textContent=state.host+' • '+(state.ips.find(x=>!x.includes(':'))||state.ips[0]||'local');
    $('warnings').innerHTML=state.warnings.map(x=>'<div class="warn">'+esc(x)+'</div>').join('');
    list();
    const old=$('greList').value;
    $('greList').innerHTML=state.tunnels.filter(t=>t.active&&t.kind==='native').map(t=>opt(t.name)).join('')||opt('','GRE فعالی وجود ندارد');
    if([...$('greList').options].some(o=>o.value===old))$('greList').value=old;
    const methods=Object.keys(state.methods);
    $('extras').hidden=!methods.length;
    if($('checks').children.length!==methods.length){
      $('checks').innerHTML=methods.map(m=>'<label><input type="checkbox" value="'+esc(m)+'" '+(['gre','tcp'].includes(m)?'checked':'')+'>'+esc(m)+'</label>').join('');
    }
  }finally{busy=false}
}
$('auth').onsubmit=e=>{
  e.preventDefault();
  work(e.submitter,async()=>{
    key=$('token').value.trim();
    try{await refresh()}catch(e){key='';throw e}
    $('token').value='';$('login').hidden=true;$('shell').hidden=false;
    $('testhost').value=state.ips.find(ip=>!ip.includes(':'))||'';
    $('catalog').innerHTML=Object.entries(catalog).map(([m,[mode,desc,hint]])=>'<article class="box"><h2>'+b(m==='native'?'GRE':m)+'　<span class="chip">'+mode+'</span></h2><h3>'+desc+'</h3><p>'+hint+'</p><button data-choose="'+m+'">تنظیم این روش ←</button>　<a href="/guide.html#steps-'+m+'">راهنمای مرحله‌ای</a></article>').join('');
    show(location.hash==='#library'?'library':'home');
  });
};
$('logout').onclick=async()=>{try{await api('logout')}finally{location.reload()}};
$('search').oninput=list;
$('theme').onclick=()=>{
  const light=document.body.classList.toggle('light');
  localStorage.setItem('appearance',light?'light':'dark');
  $('theme').textContent=light?'☾':'☀';
};
if(localStorage.getItem('appearance')==='light')$('theme').click();
$('openSuite').onclick=e=>work(e.currentTarget,async()=>{
  let panel=await api('panel',{action:'status'});
  if(panel.service!=='active'){
    if(!ask('پنل رسمی در حالت دسترسی محلی راه‌اندازی شود؟ فهرست دسترسی به لوپ‌بک و نشست به ۱۵ دقیقه تنظیم می‌شود.'))return;
    await api('panel',{action:'start'});
    await new Promise(resolve=>setTimeout(resolve,1300));
  }
  $('suiteFrame').src=await api('embedded');
  $('suiteFrame').hidden=$('suiteBar').hidden=false;
  $('suiteIntro').hidden=true;
});
$('closeSuite').onclick=()=>{
  $('suiteFrame').removeAttribute('src');
  $('suiteFrame').hidden=$('suiteBar').hidden=true;
  $('suiteIntro').hidden=false;
};
$('stopSuite').onclick=e=>work(e.currentTarget,async()=>{
  if(ask('سرویس وب C-Tunnel متوقف شود؟')){await api('panel',{action:'stop'});$('closeSuite').click()}
});
$('refresh').onclick=e=>work(e.currentTarget,refresh);
$('filter').onchange=list;
setInterval(()=>{if(key&&['home','overview'].includes(tab)&&!document.hidden&&!$('dialog').open&&!document.querySelector('#list button:active'))work(null,refresh)},3000);
function field(name,title,value='',type='text',rules='required'){
  return '<label>'+title+'<input dir="ltr" name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+rules+'></label>';
}
function select(name,title,choices){
  return '<label>'+title+'<select name="'+name+'">'+choices+'</select></label>';
}
function builder(type,initial){
  kind=type;
  document.querySelectorAll('.tabs button').forEach(el=>el.classList.toggle('selected',el.dataset.choose===kind));
  $('plan').hidden=!['ct','import'].includes(kind);
  $('save').hidden=false;
  $('save').textContent=kind==='import'?'بررسی و اتصال':'ساخت و فعال‌سازی';
  const iran=state.ips.find(x=>!x.includes(':'))||'';
  const role=select('role','این سرور',opt('iran','ایران')+opt('kharej','خارج'));
  const name=field('name','نام تانل',kind==='native'?'gre-kh':'link1','text','required maxlength="'+(kind==='native'?15:10)+'"');
  const ips=field('local_ip','آی‌پی همین سرور',iran)+field('remote_ip','آی‌پی سرور مقابل');
  const area=$('formarea');
  if(kind==='native'){
    area.innerHTML='<h2>GRE اصلی • پیشنهادی</h2><p>روی هر دو سرور رنج و MTU یکسان وارد کنید. برای هر مسیر جدید نام و رنج جدا بگیرید.</p><div class="grid">'+role+name+ips+field('prefix','سه بخش اول رنج داخلی','10.10.90')+field('mtu','MTU',1390,'number','min="576" max="1476" required')+'</div><code id="route"></code><p class="warn">کد اصلی IP forwarding را روشن و rp_filter سراسری را صفر می‌کند و برای GRE قانون فایروال می‌گذارد. GRE رمزنگاری ندارد.</p>';
    const f=$('builder').elements;
    function route(){const i=f.role.value==='iran'?1:2;$('route').textContent=f.prefix.value+'.'+i+'/30 → '+f.prefix.value+'.'+(3-i)+'/30'}
    f.role.onchange=()=>{if(['gre-kh','gre-ir'].includes(f.namedItem('name').value))f.namedItem('name').value=f.role.value==='iran'?'gre-kh':'gre-ir';route()};
    f.prefix.oninput=route;route();
  } else if(kind==='import'){
    area.innerHTML='<h2>اتصال سمت دوم</h2><p>کد GRE، کد FRP، کد BrokenNode یا لینک C-Tunnel را فقط از سرور خودتان بگیرید. کد GRE فرم را آماده می‌کند و پیش از ساخت می‌توانید نام را تغییر دهید.</p><label>لینک خصوصی<textarea required name="link" dir="ltr" placeholder="gre://…   /   ctunnel://…   /   frp://…"></textarea></label>';
  } else if((kind==='frp'&&!state.frp)||(kind==='ct'&&!Object.keys(state.methods).length)){
    area.innerHTML='<p class="warn">موتور در دسترس نیست. از پوشهٔ پروژه روی هر دو سرور نصب کامل را اجرا کنید.</p><code>sudo bash install.sh --full</code><a href="/guide.html">راهنما و نصب آفلاین</a>';
    $('plan').hidden=$('save').hidden=true;
  } else if(kind==='bn'){
    area.innerHTML='<h2>BrokenNode • انتقال پورت</h2><p>از ایران شروع کنید. کلید AEAD خودکار است. کد خصوصی bn:// را در پنل خارج ← اتصال سمت دوم وارد کنید.</p><a href="/guide.html#steps-bn">راهنمای مرحله‌ای</a>';
    if(!state.bn){
      area.innerHTML+='<p class="warn">هستهٔ این افزونه فقط به شکل فایل اجرایی منتشر شده است. در صورت اعتماد، آن را در پوشهٔ پروژه روی هر دو سرور نصب کنید.</p><code>sudo bash add-brokennode.sh</code>';
      $('save').hidden=true;
    }else{
      area.innerHTML+='<div class="grid">'+name+select('transport','روش',Object.keys(bnMethods).map(m=>opt(m)).join(''))+select('direction','جهت',opt('reverse','معکوس')+opt('direct','مستقیم'))+field('iran','آی‌پی ایران',iran)+field('kharej','آی‌پی خارج')+field('control','پورت ارتباط',8443,'number')+field('public','پورت عمومی ایران',50758,'number')+field('target','پورت مقصد خارج',50758,'number')+'</div><p id="bnHint"></p>';
      const transport=$('builder').elements.transport;
      transport.onchange=()=>$('bnHint').textContent=bnMethods[transport.value];
      transport.onchange();
    }
  } else if(kind==='frp'){
    area.innerHTML='<h2>FRP معکوس</h2><p>ساخت را روی ایران آغاز کنید. کد خصوصی را در پنل خارج ← اتصال سمت دوم وارد کنید. پورت عمومی ایران به سرویس محلی خارج منتقل می‌شود.</p><div class="grid">'+name+select('protocol','نوع ترافیک',opt('tcp')+opt('udp'))+field('iran','آی‌پی ایران',iran)+field('kharej','آی‌پی خارج')+field('control','پورت کنترل TCP',7000,'number')+field('public','پورت عمومی ایران',50758,'number')+field('target','پورت محلی خارج',50758,'number')+'</div>';
  } else{
    area.innerHTML='<h2>موتور C-Tunnel</h2><div class="grid">'+select('method','روش',Object.keys(state.methods).map(m=>opt(m)).join(''))+select('direction','جهت','')+'</div><p id="methodHint"></p><div class="grid">'+role+name+ips+field('ports','پورت ایران=خارج، با ویرگول جدا کنید','50758=50758','text','')+field('port','پورت تانل • خالی برای خودکار','','number','min="1" max="65535"')+select('profile','پروفایل',['auto','eco','turbo','hyper'].map(x=>opt(x)).join(''))+field('mtu','MTU اختیاری','','number','min="576" max="9000"')+'</div><details><summary>تنظیمات پیشرفتهٔ MCP</summary><p>گزینه‌های سازگار با روش انتخابی را با قالب JSON وارد کنید. پیش از اجرا تنظیمات را بررسی کنید.</p><code>{"lanes": 2, "quota_gb": 50, "rate_mbps": 100}</code><textarea name="options" dir="ltr">{}</textarea></details><p>در حالت معکوس ابتدا ایران، در حالت مستقیم ابتدا شنونده را بسازید. پس از ساخت، لینک اتصال را به سمت مقابل بدهید.</p>';
    const f=$('builder').elements;
    f.method.value=state.methods[initial]?initial:'tcp';
    f.method.onchange=()=>{
      const v=f.method.value,m=state.methods[v];
      f.direction.innerHTML=(m.direct_available?opt('direct','مستقیم'):'')+(m.reverse_available?opt('reverse','معکوس'):'');
      $('methodHint').textContent=(catalog[v]||[null,m.title,m.summary]).slice(1).join(' • ');
      $('methodHint').append(' ');
      const guide=document.createElement('a');guide.href='/guide.html#steps-'+v;guide.textContent='راهنمای مرحله‌ای';$('methodHint').append(guide);
    };f.method.onchange();
  }
}
function formData(){
  const c=Object.fromEntries(new FormData($('builder')));
  for(const k of ['mtu','control','port','public','target'])if(k in c){if(c[k])c[k]=Number(c[k]);else delete c[k]}
  if(kind==='ct'){
    const options=JSON.parse(c.options);
    if(!options||Array.isArray(options)||typeof options!=='object')throw Error('یک شیء JSON وارد کنید');
    c.reverse=c.direction==='reverse';
    c.ports=c.ports.split(',').map(p=>p.trim()).filter(Boolean);
    delete c.direction;delete c.options;
    return {...options,...c};
  }
  if(kind==='frp')c.role='iran';
  if(kind==='import')c.link=c.link.trim();
  return c;
}
$('plan').onclick=e=>work(e.currentTarget,async()=>{
  if(!$('builder').reportValidity())return;
  const c=formData();if(c.link?.startsWith('gre://'))return fillPeer(c.link);display('پیش‌نمایش',await(kind==='import'?api('preview',c):api('plan',{config:c})));
});
$('builder').onsubmit=e=>{
  e.preventDefault();
  work(e.submitter,async()=>{
    const c=formData(),type=kind;
    let result;
    if(type==='import'){
      if(c.link.startsWith('gre://'))return fillPeer(c.link);
      const preview=await api('preview',c);
      if(!ask(tr('این تنظیمات ممکن است اتصال قبلی همان سرور را به‌روز کند. اعمال شود؟')+'\n'+JSON.stringify(preview,null,2)))return;
      result=await api('import',c);
    }else{
      if(type==='ct')await api('plan',{config:c});
      if(!ask(english?'Create '+c.name+' on this server?':'تانل '+c.name+' روی همین سرور ساخته شود؟'))return;
      result=await api('create',{config:c,kind:type});
    }
    $('formarea').replaceChildren();
    show('home');await refresh();
    if(type==='ct'){
      if(result.warning)toast(result.warning,true);
      display('لینک اتصال سمت دوم',await api('pair',{kind:type,name:c.name}),true);
    }else if(type==='frp'||type==='bn')display('کد اتصال سمت خارج',result,true);
    else if(type==='native')display('کد GRE برای سمت مقابل',peer(c),true);
    else toast('تنظیمات اعمال شد. وضعیت و پینگ را بررسی کنید.');
  });
};
function peer(t){
  const role=t.role==='iran'?'kharej':'iran';
  return 'gre://'+btoa(JSON.stringify({role,local_ip:t.remote_ip,remote_ip:t.local_ip,
    prefix:t.prefix,mtu:t.mtu,name:role==='iran'?'gre-kh':'gre-ir'}));
}
function fillPeer(link){
  let c;
  try {
    c=JSON.parse(atob(link.slice(6)));
    if(!['iran','kharej'].includes(c.role)||!state.ips.includes(c.local_ip))throw Error();
  } catch {throw Error('کد GRE نامعتبر است یا آی‌پی محلی آن روی این سرور نیست')}
  builder('native');
  const f=$('builder').elements;
  for(const field of ['role','local_ip','remote_ip','prefix','mtu','name'])f.namedItem(field).value=c[field];
  f.prefix.oninput();
  toast('اطلاعات سمت مقابل وارد شد. نام و آدرس‌ها را بررسی و سپس تانل را بسازید.');
}
document.addEventListener('click',e=>{
  const btn=e.target.closest('button');
  if(!btn)return;
  const {tab:page,choose:choice,op,row,speed}=btn.dataset;
  if(page)show(page);
  if(choice)choose(choice);
  if(speed)work(btn,()=>greTest(speed));
  if(!op)return;
  const t=state.tunnels[row];
  if(op==='lab'){show('lab');$('greList').value=t.name;return}
  if(op==='pair'&&t.kind==='native'){display('کد GRE برای سمت مقابل',peer(t),true);return}
  if(['stop','restart','delete'].includes(op)&&!ask(btn.textContent+' '+t.name+' '+tr('روی همین سرور؟')+(op==='delete'?' '+tr('تنظیمات حذف می‌شود.'):'')))return;
  work(btn,async()=>{
    const result=await api(op,{name:t.name,kind:t.kind});
    if(['status','test','pair','inspect'].includes(op))display(btn.textContent,result,op==='pair');
    else{await refresh();toast('عملیات انجام شد')}
  });
});
async function greTest(op){
  const name=$('greList').value;
  if(!name)throw Error('یک GRE فعال انتخاب کنید');
  toast('در حال اجرا…');
  const result=await api(op,{name});
  if(op==='listen'){toast(result);return}
  samples.set(name,{...samples.get(name),...result,method:name,mode:'GRE',ok:true});
  $('speeds').innerHTML=table([...samples.values()]);
  toast('آزمون تمام شد');
}
function table(rows){
  if(!rows.length)return '';
  const best=(label,eligible,score)=>{
    const row=rows.filter(r=>r.ok&&eligible(r)).sort((a,b)=>score(a)-score(b))[0];
    return row?'<p>'+tr(label)+' • '+b(row.method+' / '+row.mode)+'</p>':'';
  };
  return '<div class="tablewrap"><table><tr><th>روش</th><th>جهت</th><th>تأخیر ms</th><th>نوسان ms</th><th>افت %</th><th>دریافت Mbps</th><th>ارسال Mbps</th></tr>'+
    rows.map(r=>'<tr><td>'+b(r.method)+(r.ok?'':' ⚠')+'</td><td>'+esc(r.mode)+'</td>'+['rtt','jitter','loss','down','up'].map(k=>'<td>'+(r[k]==null?'—':fa(r[k]))+'</td>').join('')+'</tr>').join('')+'</table></div>'+
    best('کمترین افت و سپس تأخیر برای تماس و بازی',r=>r.rtt!=null&&r.loss<100,r=>r.loss*1e6+r.rtt+r.jitter)+
    best('بیشترین سرعت دریافت',r=>r.down>0,r=>-r.down)+best('بیشترین سرعت ارسال',r=>r.up>0,r=>-r.up)+
    '<small>اعداد مربوط به همین آزمون هستند. نتیجه‌های ناپایدار موتور از پیشنهادها کنار گذاشته می‌شوند.</small>';
}
$('mode').onchange=()=>{
  const server=$('mode').value==='listen';
  $('testfields').hidden=server;$('testlink').required=!server;
  $('testhost').value=server?state.ips[0]||'':'';
};
$('toggle').onclick=()=>{
  const items=[...$('checks').querySelectorAll('input')],v=items.some(x=>!x.checked);
  items.forEach(x=>x.checked=v);
};
$('compare').onsubmit=e=>{
  e.preventDefault();
  work(e.submitter,async()=>{
    const methods=[...$('checks').querySelectorAll(':checked')].map(x=>x.value);
    await api('compare',{mode:$('mode').value,host:$('testhost').value.trim(),link:$('testlink').value.trim(),methods});
    $('testlink').value='';await readReport();
  });
};
$('cancel').onclick=e=>work(e.currentTarget,async()=>{await api('cancel');await readReport()});
async function readReport(){
  const r=await api('comparison');
  if(lastReport===JSON.stringify(r))return;
  lastReport=JSON.stringify(r);
  $('report').innerHTML=r.running?'<p>آزمون فعال است. پس از پایان پاسخ‌دهنده را متوقف کنید. توقف خودکار تا ۱۰ دقیقه.</p>'+(r.link?'<pre>'+esc(r.info)+'</pre><button id="secret">نمایش لینک خصوصی تست</button>':''):table(r.rows||[])+(r.report?'<details open><summary>گزارش کامل موتور</summary><pre>'+esc(r.report)+'</pre></details>':'');
  if($('secret'))$('secret').onclick=()=>display('لینک خصوصی تست',r.link,true);
}
setInterval(()=>{if(key&&tab==='lab'&&!document.hidden)work(null,readReport)},2500);
$('extras').addEventListener('click',e=>{
  const btn=e.target.closest('button');
  if(!btn)return;
  const {tool,panel}=btn.dataset;
  if(panel==='start'&&!ask('پنل رسمی شروع شود؟ اگر خاموش باشد، فهرست مجاز آن به لوپ‌بک و نشست به ۱۵ دقیقه تغییر می‌کند.'))return;
  if(panel==='stop'&&!ask('پنل رسمی C-Tunnel متوقف شود؟'))return;
  work(btn,async()=>display(btn.textContent,tool?await api('diagnose',{tool}):await api('panel',{action:panel})));
});
document.querySelectorAll('.language').forEach(button=>button.addEventListener('click',()=>{
  if(state.tunnels)list();
  if(samples.size)$('speeds').innerHTML=table([...samples.values()]);
  if(tab==='lab'){lastReport='';work(null,readReport)}
}));
