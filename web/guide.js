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
    $('result').value=match[1]+host+':'+port+(match[2]||'');
    $('copy').hidden=$('result').hidden=false;
  }catch{$('error').textContent='لینک، آدرس یا پورت معتبر نیست. IPv6 را داخل کروشه بگذارید.'}
};
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('result').value);$('error').textContent='کپی شد'}
  catch{$('result').select();$('error').textContent='متن انتخاب شد. دستی کپی کنید.'}
};
