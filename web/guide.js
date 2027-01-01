'use strict';
const $=id=>document.getElementById(id);
for(const [id,[mode,desc,hint]] of Object.entries(catalog)){
  const entry=document.createElement('article');
  entry.className='box';
  for(const [tag,text] of [['h3',(id==='native'?'GRE اصلی':id)+' • '+mode],['strong',desc],['p',hint]]){
    const el=document.createElement(tag);el.textContent=text;entry.append(el);
  }
  $('catalog').append(entry);
}
const carriers={
 ipip:'پروتکل IP شمارهٔ ۴ برای IPv4 خام',gre:'پروتکل ۴۷ در حالت خام',xgre:'پروتکل ۴۷ و کلیدهای مسیر هماهنگ',
 wireguard:'UDP و ابزار WireGuard در هر دو سمت',eoip:'پروتکل ۴۷ و شناسهٔ مشترک EoIP',vxlan:'UDP با شناسهٔ یکسان VNI',
 tcp:'TCP',tcpmux:'TCP با چندجریانی',ws:'TCP و پشتیبانی HTTP Upgrade',wsmux:'TCP و نشست مشترک WebSocket',
 wss:'TCP و TLS معتبر',wssmux:'TCP و TLS برای نشست مشترک',udp:'UDP برای KCP',faketcp:'UDP',
 'quic-datagram':'UDP و اثر انگشت TLS شنونده',atlas:'TCP و UDP با شماره پورت یکسان',helios:'TCP و TLS 1.3',
 'stealth-tcp':'TCP و رابط TUN در حالت رابط‌دار','stealth-ws':'TCP و WebSocket',
 'game-udp':'UDP','game-fec':'UDP با ظرفیت افزونه','game-dup':'UDP با ظرفیت ارسال تکراری','game-kcp':'UDP برای KCP'
};
function methodName(id){
  return ({zlmk:'ZLMK • پیشنهادی',native:'GRE اصلی',frp:'FRP',bn:'BrokenNode'})[id]||'گذر / '+id;
}
for(const [i,id] of Object.keys(catalog).entries()){
  $('walkMethod').add(new Option(methodName(id),id));
  const link=document.createElement('a');
  link.href='#steps-'+id;link.textContent='مراحل ساخت و تست ←';
  $('catalog').children[i].append(document.createElement('br'),link);
}
for(const [m,desc] of Object.entries(bnMethods)){
  const p=document.createElement('p');p.textContent=m+' • '+desc;$('bnGuide').append(p);
}
function walk(){
  const requested=location.hash.slice(7);
  const id=location.hash.startsWith('#steps-')&&Object.hasOwn(catalog,requested)?requested:'zlmk';
  $('walkMethod').value=id;
  const [mode,desc,hint]=catalog[id], link=(target,text)=>'<a href="#'+target+'">'+text+'</a>';
  const items=[
    ['نصب دو سمت','گذر را روی ایران و خارج نصب کنید. '+link('install','دستورهای نصب و SSH')+' را ببینید و هر پنل را با کلید خودش باز کنید.'],
    ['آماده‌سازی مقصد','روی خارج، '+link('pg','پاسارگاد، نود و ورودی VLESS')+' را با پورت نمونهٔ 50758 آماده کنید. وضعیت نود و پورت را بررسی کنید.']
  ];
  if(id==='zlmk'){
    items[1][1]='در '+link('zlmk','راهنمای ایران به ترکیه')+'، وضعیت نود پاسارگاد و دسترسی محلی به پورت 10401 ترکیه را بررسی کنید.';
    items.push(['ساخت در ایران','ZLMK، معکوس، WebSocket + TLS، کنترل 8445 و نگاشت 50758=10401/tcp را انتخاب کنید. پورت عمومی ایران آزاد باشد. برای ورودی سنایی، حالت محلی و نگاشت 40001=10401/tcp را طبق راهنما انتخاب کنید.'],
    ['اتصال ترکیه','در «ورود با کد» ترکیه کد خصوصی zlmk:// ایران را بررسی و ثبت کنید. در حالت مستقیم جای شروع و ورود کد را عوض کنید.'],
    ['آزمون مسیر','در ایران از کارت ZLMK تست سرعت بگیرید. گزارش هر دو سمت را بررسی کنید.']);
  }else if(id==='native'){
    items.push(['ساخت روی ایران','در '+link('gre','GRE اصلی')+' نقش ایران، نام gre-kh، رنج 10.10.90 و MTU برابر 1390 بگذارید. پروتکل ۴۷ را فقط بین دو IP مجاز کنید.'],
      ['اتصال سمت خارج','کد gre:// را از ایران بردارید. در خارج «ورود با کد» را بزنید، آدرس‌ها و نام gre-ir را بررسی و ساخت را تأیید کنید. از دو طرف «تست اصلی» بگیرید.'],
      ['تنظیم سنایی ایران','در '+link('sanaei','اینباند کاربر و ساب')+' مقصد، IP عمومی خارج است. فقط در اوتباند از آدرس داخلی خارج یعنی 10.10.90.2 استفاده کنید. تگ ورودی را به اوتباند متناظر وصل کنید.']);
  }else if(id==='frp'||id==='bn'){
    const frp=id==='frp';
    items.push(['ساخت در ایران',link(id,frp?'FRP':'افزونهٔ BrokenNode')+' را روی دو سرور آماده کنید. '+(frp?'کنترل TCP را 7000 و نوع سرویس را TCP بگذارید.':'برای شروع TCP معکوس و پورت کنترل 8443 بگذارید.')+' پورت عمومی ایران و مقصد خارج را 50758 تنظیم کنید.'],
      ['اتصال سمت خارج','کد خصوصی '+(frp?'frp://':'bn://')+' را از پنل ایران در «ورود با کد» خارج وارد کنید. سرویس مقصد روی 127.0.0.1:50758 در دسترس باشد.'],
      ['آزمون انتقال',frp?'«تست پورت» را بزنید و روی هر دو سرور وضعیت سرویس را ببینید.':'در ایران «تست سرعت» را بزنید. گزارش را با وضعیت سرویس سمت خارج تطبیق دهید.']);
  }else{
    const reverse=mode!=='مستقیم',pin=['quic-datagram','atlas','helios'].includes(id);
    items.push(['انتخاب جهت','در تانل‌های من ← ۲۳ روش دیگر، روش '+id+' را انتخاب کنید. '+(reverse?'در این مثال جهت معکوس را انتخاب و از ایران شروع کنید.':'جهت مستقیم است. پارامترهای ایران و خارج باید منطبق باشند. از ایران شروع کنید.')+(mode==='هر دو'?' برای جهت مستقیم، جای شنونده و اتصال‌گیرنده عوض می‌شود.':'')],
      ['تنظیم ارتباط','نیاز مسیر پایهٔ '+id+'، '+carriers[id]+' است. پورت کاربر را 50758=50758، پروفایل را auto و پورت تانل را در ابتدا خالی بگذارید. با «بررسی تنظیمات» پورت و گزینه‌های نهایی را بخوانید. در حالت معکوس پورت حامل تعیین‌شده توسط موتور را هم بررسی کنید.'],
      ['جفت‌سازی','پس از ساخت، لینک خصوصی gozar:// را در «ورود با کد» خارج بررسی و تأیید کنید. '+(pin?'اثر انگشت TLS شنونده را از مسیر مطمئن تطبیق دهید. ':'')+link('ct','جزئیات جهت، پورت و اتصال مجدد')],
      ['آزمون '+id,'در '+link('bench','تست سرعت')+' پاسخ‌دهندهٔ ایران را فعال کنید. در خارج لینک را وارد و فقط '+id+' را انتخاب کنید. «جزئیات و پینگ» سرویس و دسترسی واقعی به پورت کاربر را نیز بررسی کنید.']);
  }
  items.push(['ساخت کانفیگ کاربر','در '+link('pg','Groups و Hosts پاسارگاد')+' ورودی را به گروه بدهید. آدرس Host باید IP ایران و پورت آن پورت عمومی ایران باشد. '+(id==='native'?'برای اشتراک، '+link('sub','ورودی ساب')+' را هم تنظیم کنید.':'پورت منتقل‌شده را هم‌زمان در سنایی اشغال نکنید.')+' سپس کاربر و '+link('link','لینک کانفیگ')+' را بسازید.'],
    ['پینگ نهایی','کانفیگ را در کلاینت وارد کنید. '+link('ping','Real delay و تست درخواست واقعی')+' را بزنید و آدرس خروجی و ترافیک دو سمت را کنترل کنید.']);
  $('walkBody').innerHTML='<div class="walkintro"><h3>'+desc+'</h3><p>'+hint+'</p></div><ol>'+items.map(([t,d])=>'<li><strong>'+t+'</strong><div>'+d+'</div></li>').join('')+'</ol>';
  if(location.hash.startsWith('#steps-'))$('walk').scrollIntoView();
}
$('walkMethod').onchange=()=>{location.hash='steps-'+$('walkMethod').value};
window.addEventListener('hashchange',()=>{if(location.hash.startsWith('#steps-'))walk()});
walk();
