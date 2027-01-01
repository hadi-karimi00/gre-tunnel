'use strict';
document.body.classList.toggle('light',localStorage.getItem('appearance')==='light');
document.body.dataset.tone=localStorage.getItem('tone')||'mint';
const enGuide=document.documentElement.lang==='en';
function clear(){
  $('error').textContent='';
  $('result').value='';
  $('copy').hidden=$('result').hidden=true;
}
for(const id of ['source','address','port'])$(id).oninput=clear;
$('clear').onclick=()=>{clear();$('source').value=''};
$('generate').onclick=()=>{
  clear();
  try{
    const match=/^(vless:\/\/[^@\s/?#]+@)(?:\[[a-f\d:]+\]|[\w.-]+):\d{1,5}([/?#]\S*)?$/i.exec($('source').value.trim());
    const address=$('address').value.trim(),port=Number($('port').value);
    if(!match||!Number.isInteger(port)||port<1||port>65535||!/^([\w.-]+|\[[a-f\d:]+\])$/i.test(address))throw Error();
    const host=new URL('https://'+address).hostname;
    const params=new URL($('source').value.trim()).searchParams;
    if(['tls','reality'].includes(params.get('security')?.toLowerCase())&&!params.get('sni')){
      $('error').textContent=enGuide?'Set the original TLS server name (SNI) in the source link before changing its host.':'قبل از تغییر آدرس، نام صحیح سرور (SNI) را در تنظیمات لینک اصلی وارد کنید.';
      return;
    }
    $('result').value=match[1]+host+':'+port+(match[2]||'');
    $('copy').hidden=$('result').hidden=false;
  }catch{$('error').textContent=enGuide?'Invalid link, host or port. Use brackets around IPv6.':'لینک، آدرس یا پورت معتبر نیست. IPv6 را داخل کروشه بگذارید.'}
};
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('result').value);$('error').textContent=enGuide?'Copied':'کپی شد'}
  catch{$('result').select();$('error').textContent=enGuide?'Text selected. Copy it manually.':'متن انتخاب شد. دستی کپی کنید.'}
};
