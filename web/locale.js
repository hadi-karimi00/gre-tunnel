'use strict';
const labels={
  "گذر | مدیریت تانل": "Gozar | Tunnel manager",
  "گذر": "Gozar",
  "ورود به پنل تانل": "Sign in to Gozar",
  "کلید ورود را از ترمینال همین سرور بگیرید.": "Get the key from this server’s terminal.",
  "کلید مدیریت": "Management key",
  "ورود به پنل ←": "Sign in →",
  "راهنمای نصب و اتصال امن": "Installation and secure access",
  "پنل تانل": "Tunnels",
  "نمای کلی": "Overview",
  "تانل‌ها": "Tunnels",
  "ساخت تانل": "New tunnel",
  "تست سرعت": "Speed test",
  "انتخاب روش": "Methods",
  "راهنما": "Guide",
  "راهنمای سرعت": "Speed colors",
  "واحد مگابیت بر ثانیه": "Megabits per second",
  "۱۰۰ و بیشتر": "100 or higher",
  "۱۰ تا ۱۰۰": "10 to 100",
  "کمتر از ۱۰": "Below 10",
  "بدون ترافیک": "Idle",
  "قطع": "Stop",
  "خروج از پنل ↗": "Sign out ↗",
  "＋ تانل جدید": "＋ New tunnel",
  "ترافیک لحظه‌ای تانل‌ها": "Live tunnel traffic",
  "● زنده": "● Live",
  "مجموع نرخ ثبت‌شدهٔ رابط‌ها و سرویس‌های قابل اندازه‌گیری در این نشست، تا ۶۰ نمونهٔ اخیر": "Combined rates for interfaces and services with counters, up to 60 samples in this session.",
  "همهٔ امکانات C-Tunnel در گذر": "Full C-Tunnel panel in Gozar",
  "از همین صفحه به نمای کلی، نمودارها، مدیریت، انتقال پورت، سهمیه، تست اتصال، بکاپ، ربات و تنظیمات موتور دسترسی دارید. ورود به این بخش به کد پنل رسمی از منوی Web Panel نیاز دارد.": "Access the overview, charts, tunnel management, port forwarding, quotas, connection tests, backups, bot and settings here. Use the official login code from the Web Panel menu.",
  "گذر دسترسی برنامه را به لوپ‌بک محدود می‌کند. سرویس رسمی روی همهٔ رابط‌ها گوش می‌دهد. پورت آن را در فایروال عمومی نکنید.": "Gozar restricts access to loopback. The upstream service listens on all interfaces. Keep its port private in the firewall.",
  "شروع و نمایش در همین پنل ←": "Start and open here →",
  "بستن بخش": "Close view",
  "توقف پنل موتور": "Stop upstream panel",
  "نشست پنل رسمی مستقل است. پیش از خروج، از این بخش هم خارج شوید.": "The upstream session is independent. Sign out of it before leaving.",
  "روش پیشنهادی": "Recommended",
  "تانل GRE ایران و خارج": "Iran to foreign GRE",
  "اتصال نقطه‌به‌نقطه با اسکریپت اصلی شما": "Point-to-point connectivity with your original script",
  "ساخت GRE ←": "Create GRE →",
  "مراحل اتصال": "Setup guide",
  "همه وضعیت‌ها": "All states",
  "فقط فعال": "Active",
  "فقط غیرفعال": "Inactive",
  "ورود با کد": "Import code",
  "GRE پیشنهادی": "Recommended GRE",
  "• رنگ مکعب راست نرخ دریافت و چپ نرخ ارسال را نشان می‌دهد. فعال بودن سرویس محلی را با تست مسیر بررسی کنید.": "• Right cube shows receive rate, left shows transmit rate. Test the path to check the remote end.",
  "ابزارها و پنل کامل C-Tunnel": "C-Tunnel tools and full panel",
  "گزارش‌ها از MCP خوانده می‌شوند. برای ویرایش پیشرفته، بکاپ کامل، سهمیه، زمان‌بندی، پروکسی، ربات و به‌روزرسانی، پنل رسمی را باز کنید.": "Reports come from MCP. The C-Tunnel tab includes advanced edits, backup, quotas, scheduling, proxy, bot and updates.",
  "وضعیت سرور": "Server status",
  "آمار ترافیک": "Traffic stats",
  "مسیرهای کرنل": "Kernel routes",
  "خلاصهٔ بکاپ": "Backup summary",
  "بررسی نسخه": "Check version",
  "پنل رسمی جداست. سرویس روی همهٔ رابط‌ها گوش می‌دهد. دسترسی در برنامه به لوپ‌بک محدود می‌شود. در فایروال هم پورت مدیریتی را عمومی نکنید.": "The upstream web service listens on all interfaces. Access is restricted to loopback in the app. Keep its management port private in the firewall.",
  "وضعیت پنل": "Panel status",
  "راه‌اندازی و آدرس اتصال": "Start and show address",
  "توقف پنل تکمیلی": "Stop panel",
  "اتصال سمت دوم": "Pair the other end",
  "ساخت و فعال‌سازی": "Create and start",
  "بررسی تنظیمات": "Validate",
  "بررسی GRE فعال": "Test an active GRE",
  "ابتدا در سمت مقابل «آماده‌سازی» را بزنید. سپس اینجا سرعت را بگیرید. هر جهت ۱۶ مگابایت دادهٔ آزمایشی منتقل می‌کند. پینگ به آماده‌سازی نیاز ندارد.": "Start the listener at the other end, then measure from here. Each direction uses 16 MiB. Ping works independently.",
  "آماده‌سازی ۹۰ ثانیه‌ای": "Listen for 90 s",
  "پینگ و افت": "Ping and loss",
  "شروع تست سرعت": "Measure speed",
  "مقایسهٔ روش‌های C-Tunnel": "Compare C-Tunnel methods",
  "روی ایران پاسخ‌دهنده را روشن کنید، سپس لینک خصوصی را در پنل خارج وارد کنید. پورت‌های اعلام‌شده را فقط برای سرور مقابل مجاز کنید. تعداد بیشتر روش‌ها، مصرف ترافیک را بیشتر می‌کند.": "Start the responder in Iran. Enter its private test link on the foreign server. Allow the listed ports only for the peer. Each extra method increases data usage.",
  "این سرور": "This server",
  "ایران • پاسخ‌دهنده": "Iran • responder",
  "خارج • مقایسه": "Foreign • compare",
  "آی‌پی ایران": "Iran IP",
  "لینک تست": "Test link",
  "انتخاب همه / هیچ‌کدام": "Select all / none",
  "شروع آزمون": "Start test",
  "توقف و پاک کردن نتیجه": "Stop and clear",
  "روش را بر اساس نیاز انتخاب کنید. نتیجهٔ آزمون بین سرورهای خودتان معیار نهایی است.": "Choose a method for your workload. Test the actual route before making a decision.",
  "نمای کلی ترافیک": "Traffic overview",
  "تست و مقایسه": "Speed and comparison",
  "راهنمای روش‌ها": "Method guide",
  "درخواست ناموفق بود": "Request failed",
  "این کد خصوصی است. فقط در پنل سرور مقابل وارد کنید.": "This code is private. Enter it only on the intended peer.",
  "کپی": "Copy",
  "کپی شد": "Copied",
  "منتظر نمونه‌های ترافیک…": "Waiting for traffic samples…",
  "ایران": "Iran",
  "خارج": "Foreign",
  "به‌روز در": "Updated at",
  "فعال محلی": "Active locally",
  "↓ دریافت لحظه‌ای": "↓ Receive",
  "↑ ارسال لحظه‌ای": "↑ Transmit",
  "حجم ثبت‌شده": "Total traffic",
  "نام": "Name",
  "روش": "Method",
  "سرعت دریافت": "Receive rate",
  "سرعت ارسال": "Transmit rate",
  "کل دریافت": "Received",
  "کل ارسال": "Sent",
  "مدیر اصلی": "Original manager",
  "معکوس": "Reverse",
  "مستقیم": "Direct",
  "GRE اصلی": "Original GRE",
  "● فعال": "● Active",
  "○ قطع": "○ Offline",
  "شمارنده در دسترس نیست": "No counters available",
  "وصل": "Start",
  "تست اصلی": "Original test",
  "پینگ و سرعت": "Ping and speed",
  "کد اتصال": "Pairing code",
  "لینک اتصال": "Setup link",
  "جزئیات و پینگ": "Details and ping",
  "راه‌اندازی مجدد": "Restart",
  "تست پورت": "Port test",
  "حذف": "Delete",
  "تانلی در این فهرست نیست": "No tunnels to display",
  "برای شروع، سرور فعلی و آدرس سمت مقابل را مشخص کنید.": "Choose this server and enter the peer address to begin.",
  "＋ ساخت GRE": "＋ Create GRE",
  "GRE فعالی وجود ندارد": "No active GRE",
  "تنظیم این روش ←": "Set up →",
  "راهنمای مرحله‌ای": "Step-by-step guide",
  "پنل رسمی در حالت دسترسی محلی راه‌اندازی شود؟ فهرست دسترسی به لوپ‌بک و نشست به ۱۵ دقیقه تنظیم می‌شود.": "Start the official panel? Access will be set to loopback and sessions to 15 minutes.",
  "سرویس وب C-Tunnel متوقف شود؟": "Stop the C-Tunnel web service?",
  "بررسی و اتصال": "Review and pair",
  "نام تانل": "Tunnel name",
  "آی‌پی همین سرور": "Local IP",
  "آی‌پی سرور مقابل": "Peer IP",
  "GRE اصلی • پیشنهادی": "Original GRE • recommended",
  "روی هر دو سرور رنج و MTU یکسان وارد کنید. برای هر مسیر جدید نام و رنج جدا بگیرید.": "Enter the same subnet and MTU at both ends. Use a distinct name and subnet for each route.",
  "سه بخش اول رنج داخلی": "First three private IPv4 octets",
  "کد اصلی IP forwarding را روشن و rp_filter سراسری را صفر می‌کند و برای GRE قانون فایروال می‌گذارد. GRE رمزنگاری ندارد.": "The original script enables IP forwarding, sets global rp_filter to zero and adds firewall rules. GRE is unencrypted.",
  "کد GRE، کد FRP، کد BrokenNode یا لینک C-Tunnel را فقط از سرور خودتان بگیرید. کد GRE فرم را آماده می‌کند و پیش از ساخت می‌توانید نام را تغییر دهید.": "Use a GRE, FRP, BrokenNode or C-Tunnel code from your own server. A GRE code fills the form so you can review the name first.",
  "لینک خصوصی": "Private code",
  "موتور در دسترس نیست. از پوشهٔ پروژه روی هر دو سرور نصب کامل را اجرا کنید.": "Engine unavailable. Run the full installer on both hosts from the project directory.",
  "راهنما و نصب آفلاین": "Guide and offline setup",
  "BrokenNode • انتقال پورت": "BrokenNode • port forwarding",
  "از ایران شروع کنید. کلید AEAD خودکار است. کد خصوصی bn:// را در پنل خارج ← اتصال سمت دوم وارد کنید.": "Start on Iran. The AEAD key is generated automatically. Import the private bn:// code on the foreign peer.",
  "هستهٔ این افزونه فقط به شکل فایل اجرایی منتشر شده است. در صورت اعتماد، آن را در پوشهٔ پروژه روی هر دو سرور نصب کنید.": "This engine is distributed only as a binary. Install it on both hosts only if you trust the publisher.",
  "جهت": "Direction",
  "آی‌پی خارج": "Foreign IP",
  "پورت ارتباط": "Transport port",
  "پورت عمومی ایران": "Public port in Iran",
  "پورت مقصد خارج": "Foreign destination port",
  "FRP معکوس": "Reverse FRP",
  "ساخت را روی ایران آغاز کنید. کد خصوصی را در پنل خارج ← اتصال سمت دوم وارد کنید. پورت عمومی ایران به سرویس محلی خارج منتقل می‌شود.": "Start on Iran and import the secure code at the foreign end. The public port in Iran forwards to the local service abroad.",
  "نوع ترافیک": "Traffic type",
  "پورت کنترل TCP": "TCP control port",
  "پورت محلی خارج": "Foreign local port",
  "موتور C-Tunnel": "C-Tunnel engine",
  "پورت ایران=خارج، با ویرگول جدا کنید": "Iran=foreign ports, comma separated",
  "پورت تانل • خالی برای خودکار": "Tunnel port • blank for automatic",
  "پروفایل": "Profile",
  "MTU اختیاری": "Optional MTU",
  "تنظیمات پیشرفتهٔ MCP": "Advanced MCP settings",
  "گزینه‌های سازگار با روش انتخابی را با قالب JSON وارد کنید. پیش از اجرا تنظیمات را بررسی کنید.": "Enter options for this method as JSON. Validate before applying.",
  "در حالت معکوس ابتدا ایران، در حالت مستقیم ابتدا شنونده را بسازید. پس از ساخت، لینک اتصال را به سمت مقابل بدهید.": "For reverse mode, start on Iran. In direct mode, start at the listener. Copy the setup link to the peer.",
  "یک شیء JSON وارد کنید": "Enter a JSON object",
  "پیش‌نمایش": "Preview",
  "این تنظیمات ممکن است اتصال قبلی همان سرور را به‌روز کند. اعمال شود؟": "This may update the existing peer. Apply settings?",
  "تانل": "Tunnel",
  "روی همین سرور ساخته شود؟": "Create on this server?",
  "لینک اتصال سمت دوم": "Peer setup link",
  "کد اتصال سمت خارج": "Foreign pairing code",
  "کد GRE برای سمت مقابل": "GRE pairing code",
  "تنظیمات اعمال شد. وضعیت و پینگ را بررسی کنید.": "Settings applied. Check status and ping.",
  "کد GRE نامعتبر است یا آی‌پی محلی آن روی این سرور نیست": "The GRE code is invalid or its local IP is absent.",
  "اطلاعات سمت مقابل وارد شد. نام و آدرس‌ها را بررسی و سپس تانل را بسازید.": "Peer settings imported. Review the name and IPs before creating the tunnel.",
  "روی همین سرور؟": "on this server?",
  "تنظیمات حذف می‌شود.": "Settings will be deleted.",
  "عملیات انجام شد": "Done",
  "یک GRE فعال انتخاب کنید": "Choose an active GRE tunnel",
  "در حال اجرا…": "Running…",
  "آزمون تمام شد": "Test complete",
  "تأخیر ms": "RTT ms",
  "نوسان ms": "Jitter ms",
  "افت %": "Loss %",
  "دریافت Mbps": "Download Mbps",
  "ارسال Mbps": "Upload Mbps",
  "کمترین افت و سپس تأخیر برای تماس و بازی": "Lowest loss, then latency for calls and gaming",
  "بیشترین سرعت دریافت": "Highest download rate",
  "بیشترین سرعت ارسال": "Highest upload rate",
  "اعداد مربوط به همین آزمون هستند. نتیجه‌های ناپایدار موتور از پیشنهادها کنار گذاشته می‌شوند.": "Results apply to this test. Unstable results are excluded from recommendations.",
  "آزمون فعال است. پس از پایان پاسخ‌دهنده را متوقف کنید. توقف خودکار تا ۱۰ دقیقه.": "Test running. Stop the responder when finished. Automatic timeout is 10 minutes.",
  "نمایش لینک خصوصی تست": "Show private test link",
  "گزارش کامل موتور": "Full engine report",
  "لینک خصوصی تست": "Private test link",
  "پنل رسمی شروع شود؟ اگر خاموش باشد، فهرست مجاز آن به لوپ‌بک و نشست به ۱۵ دقیقه تغییر می‌کند.": "Start the official panel? If stopped, this sets a loopback allowlist and 15-minute sessions.",
  "پنل رسمی C-Tunnel متوقف شود؟": "Stop the official C-Tunnel panel?",
  "جست‌وجوی نام، روش یا IP": "Search name, method or IP",
  "هر دو": "Both",
  "کلید ورود معتبر نیست": "Invalid management key",
  "تا ۹۰ ثانیه منتظر یک اتصال از سمت مقابل است.": "Waiting up to 90 seconds for one peer connection.",
  "روشن یا تیره": "Light or dark",
  "تغییر پوسته": "Toggle theme",
  "به‌روزرسانی": "Refresh",
  "جست‌وجو": "Search",
  "فیلتر وضعیت": "Status filter",
  "تانل فعال": "Active tunnel",
  "بستن": "Close",
  "پنل کامل C-Tunnel": "Full C-Tunnel panel"
};
for(const [id,[mode,desc,hint]] of Object.entries(catalog)){
  labels[desc]=id==='native'?'Original GRE':id==='bn'?'BrokenNode':id.toUpperCase()+' • '+labels[mode];
  labels[hint]=hintsEN[id];labels[desc+' • '+hint]=hintsEN[id];
}
Object.entries(bnMethods).forEach(([m,desc],i)=>{labels[desc]=[
  'One shared TCP link for ordinary streams.','Several parallel TCP links for concurrent users.',
  'Experimental kernel Multipath TCP. Enable it at both ends.','WebSocket with multiplexing.',
  'Dedicated connection per user. Check file descriptor limits.','KCP over UDP with error correction.',
  'SCTP must be available in both kernels and allowed on the path.'
][i]});
let english=localStorage.getItem('language')==='en';
const originalText=new WeakMap(),originalAttr=new WeakMap();
function tr(s){return english&&Object.hasOwn(labels,s)?labels[s]:s}
function localize(root){
  const nodes=[];
  if(root.nodeType===3)nodes.push(root);
  else if(root.nodeType===1){
    const it=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    while(it.nextNode())nodes.push(it.currentNode);
    for(const el of [root,...root.querySelectorAll('[title],[placeholder],[aria-label],a[href]')]){
      if(el.tagName==='A'&&/^\/guide(-en)?\.html/.test(el.getAttribute('href')||'')){
        el.target='_blank';
        el.rel='noopener noreferrer';
        el.href=(english?'/guide-en.html':'/guide.html')+el.hash;
      }
      if(!originalAttr.has(el))originalAttr.set(el,{});
      const attrs=originalAttr.get(el);
      for(const k of ['title','placeholder','aria-label']){
        if(el.hasAttribute(k)){
          if(!(k in attrs))attrs[k]=el.getAttribute(k);
          el.setAttribute(k,tr(attrs[k]));
        }
      }
    }
  }
  for(const node of nodes){
    if(node.parentElement?.closest('pre,code,bdi,script,textarea,svg'))continue;
    const value=originalText.get(node)??node.nodeValue;
    const k=value.trim();
    if(!k||!Object.hasOwn(labels,k))continue;
    const newValue=value.replace(k,tr(k));
    originalText.set(node,value);
    if(node.nodeValue!==newValue)node.nodeValue=newValue;
  }
}
function language(en){
  english=en;
  localStorage.setItem('language',en?'en':'fa');
  document.documentElement.lang=en?'en':'fa';
  document.documentElement.dir=en?'ltr':'rtl';
  document.querySelectorAll('.language').forEach(el=>el.textContent=en?'فارسی':'EN');
  localize(document.documentElement);
}
const observer=new MutationObserver(records=>{
  for(const r of records)for(const el of r.addedNodes)localize(el);
});
observer.observe(document.body,{subtree:true,childList:true});
document.querySelectorAll('.language').forEach(el=>el.onclick=()=>language(!english));
language(english);
function accent(value){
  document.body.dataset.tone=value;
  localStorage.setItem('tone',value);
  document.querySelectorAll('[data-color]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.color===value));
}
document.querySelectorAll('[data-color]').forEach(el=>el.onclick=()=>accent(el.dataset.color));
accent(localStorage.getItem('tone')||'mint');
