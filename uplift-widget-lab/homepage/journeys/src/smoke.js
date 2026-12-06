// Minimal DOM stand-in so every step and follow-up can be rendered under node.
const fs=require('fs');
let src=fs.readFileSync(process.argv[2],'utf8');
src=src.replace(/render\(\);\n\}\)\(\);\s*$/,'render();globalThis.__T={S,render,VIEWS,buildItems,FLOWS,who,island,openCo,fuShow,openMsg,msgBody,pickObj,apptT,due,TODAY,NOW};})();');
const els={};
function mk(name){const cl=new Set();const e={name,innerHTML:'',textContent:'',className:'',value:'',hidden:false,inert:false,tabIndex:0,dataset:{},offsetWidth:1,offsetParent:{},clientHeight:780,scrollTop:0,scrollHeight:0,
 style:{setProperty(){}},classList:{add:c=>cl.add(c),remove:c=>cl.delete(c),toggle:(c,on)=>{if(on===undefined)on=!cl.has(c);on?cl.add(c):cl.delete(c);return on},contains:c=>cl.has(c)},
 setAttribute(){},removeAttribute(){},getAttribute(){return null},addEventListener(){},focus(){},scrollIntoView(){},insertAdjacentHTML(){},
 querySelector:s=>q(s),querySelectorAll:()=>[],contains:()=>false,matches:()=>false,closest:()=>null,parentNode:{remove(){}}};return e;}
function q(s){return els[s]||(els[s]=mk(s));}
global.document={querySelector:q,querySelectorAll:()=>[],addEventListener(){},activeElement:null,body:{},contains:()=>true};
global.matchMedia=()=>({matches:false});global.requestAnimationFrame=f=>0;global.addEventListener=()=>{};global.innerWidth=390;
global.location={hash:''};
eval(src);
const T=globalThis.__T;const out=[];
function check(label){const h=q('#view').innerHTML;if(/undefined|NaN|\[object/.test(h))throw new Error(label+' has undefined/NaN: '+h.match(/.{60}(undefined|NaN|\[object).{40}/)[0]);out.push(label+' ok '+h.length);}
const picks={tattoo:['flash','fine','custom'],piercing:['lobe','helix'],racing:['solo','buddies','founders']};
for(const f of Object.keys(picks)){for(const id of picks[f]){
  T.S.flow=f;const s=T.S.sel[f];s.pick=id;
  if(f==='tattoo'){s.place='Forearm';s.size='Small';s.idea='A wave';}
  if(f==='piercing'){s.metal=id==='helix'?'gold':'titanium';}
  if(f!=='racing'){s.day=4;s.slot=1;}
  if(f==='racing'&&id==='buddies'){s.d2='Sam Lee';}
  const steps=T.FLOWS[f].steps;
  for(let i=0;i<steps.length;i++){
    if(steps[i]==='booked'){T.S.paid[f]={amt:T.due(f),last4:'4242',at:T.NOW,code:'UP-AB12',member:'0001-1234'};}
    T.S.at[f]=i;T.render();check(`${f}/${id}/${steps[i]}`);
    const b=q('#boxT').textContent,n=q('#boxN').textContent;if(/undefined|NaN/.test(b+n))throw new Error('island '+b+n);
  }
  const items=T.buildItems(f);
  items.forEach((it,k)=>{const h=T.msgBody(it);if(/undefined|NaN|\[object/.test(h+it.nb+it.pv+it.tl+it.rel))throw new Error(`${f}/${id} item ${k} bad: ${it.tl}`);});
  out.push(`${f}/${id} follow-ups: ${items.length} -> `+items.map(i=>i.ch+':'+i.tl+' ('+i.rel+')').join(' | '));
  T.S.at[f]=0;T.S.paid[f]=null;T.S.seen[f]=false;T.S.sel[f]=f==='tattoo'?{pick:null,place:null,size:null,idea:'',day:null,slot:null}:f==='piercing'?{pick:null,metal:'titanium',day:null,slot:null}:{pick:null,car:'911 GT3',num:'42',d2:'',d3:''};
}}
// checkout summary for each flow
for(const [f,id] of [['tattoo','fine'],['piercing','conch'],['racing','founders']]){T.S.flow=f;const s=T.S.sel[f];s.pick=id;if(f==='tattoo'){s.place='Wrist';s.size='Tiny'}if(f!=='racing'){s.day=2;s.slot=3}T.S.at[f]=T.FLOWS[f].steps.indexOf('review');T.render();T.openCo();out.push(`checkout ${f}: `+q('#coAmt').textContent+' | '+q('#coItems').innerHTML.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()+' | '+q('#coPer').textContent);}
console.log(out.join('\n'));
