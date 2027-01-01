'use strict';
const $=id=>document.getElementById(id);
const methodNames={zlmk:'ZLMK · Recommended',native:'Original GRE',frp:'FRP',bn:'BrokenNode'};
for(const id of Object.keys(catalog))$('walkMethod').add(new Option(methodNames[id]||'Gozar / '+id,id));
function walk(){
  const m=location.hash.slice(7);
  const id=Object.hasOwn(catalog,m)?m:'zlmk';
  $('walkMethod').value=id;
  const mode=catalog[id][0], dir=mode==='هر دو'?'direct or reverse':mode==='مستقیم'?'direct':'reverse';
  const page=id==='native'?'gre':methodNames[id]?id:'ct';
  const code=({zlmk:'zlmk',native:'gre',bn:'bn',frp:'frp'})[id]||'gozar';
  const steps=[
    'Follow <a href="#install">installation</a> on both servers. Open one local dashboard per host.',
    'Create the <a href="#pg">foreign node and service</a> on port '+(id==='zlmk'?10401:50758)+'.',
    'Choose <a href="#'+page+'">'+$('walkMethod').selectedOptions[0].text+'</a> in the setup form. Use '+dir+' mode. '+hintsEN[id],
    'Review both addresses. '+(id==='native'?'Match the private prefix and MTU.':'Set the public and target ports. Allow the transport between peers.'),
    'Copy the private '+code+':// code to the other host and check the preview. <a href="#bench">Run a path test.</a>',
    id==='native'?'Configure <a href="#sanaei">3x-ui</a> with the foreign public IP as inbound target and the internal address only in the outbound.':'Check port forwarding before binding any other service to the public port.',
    'Set the public Host to Iran, assign the group and create a <a href="#link">client link</a>. Finish with a <a href="#ping">real request</a>.'
  ];
  $('walkBody').innerHTML='<ol>'+steps.map(s=>'<li>'+s+'</li>').join('')+'</ol>';
  if(location.hash.startsWith('#steps-'))$('walk').scrollIntoView();
}
$('walkMethod').onchange=()=>location.hash='steps-'+$('walkMethod').value;
window.onhashchange=()=>{if(location.hash.startsWith('#steps-'))walk()};
walk();
