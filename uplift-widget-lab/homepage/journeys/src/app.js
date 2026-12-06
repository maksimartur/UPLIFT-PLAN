(()=>{
'use strict';
/* ---------- helpers ---------- */
const $=s=>document.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const RM=matchMedia('(prefers-reduced-motion: reduce)');
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const use=(id,c)=>`<svg${c?` class="${c}"`:''} aria-hidden="true"><use href="#${id}"/></svg>`;
const MK=use('mark','mk');
const CK=`<span class="ck" aria-hidden="true">${use('check')}</span>`;
const money=n=>'$'+n.toLocaleString('en-US');
const moneyC=n=>'$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const D=' · ';

/* wall-clock times in New York, kept as UTC numbers so formatting never shifts them */
const DAY=864e5,HR=36e5,MIN=6e4;
function nyNow(){
  const p={};
  new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',hourCycle:'h23'})
    .formatToParts(new Date()).forEach(x=>{p[x.type]=x.value});
  return Date.UTC(+p.year,+p.month-1,+p.day,(+p.hour)%24,+p.minute);
}
const NOW=nyNow();
const TODAY=Math.floor(NOW/DAY)*DAY;
const F=o=>new Intl.DateTimeFormat('en-US',Object.assign({timeZone:'UTC'},o));
const fWd=F({weekday:'short'}),fWdL=F({weekday:'long'}),fDay=F({day:'numeric'}),fMD=F({month:'short',day:'numeric'});
const fShort=F({weekday:'short',month:'short',day:'numeric'}),fLong=F({weekday:'long',month:'long',day:'numeric'});
const fTime=F({hour:'numeric',minute:'2-digit'}),fMY=F({month:'2-digit',year:'2-digit'}),fFull=F({month:'short',day:'numeric',year:'numeric'});
const tm=t=>fTime.format(t);
const clock=t=>tm(t).replace(/\s?[AP]M$/,'');
const when=t=>`${fShort.format(t)} at ${tm(t)}`;
const my=t=>fMY.format(t);
const addY=(t,n)=>{const d=new Date(t);d.setUTCFullYear(d.getUTCFullYear()+n);return d.getTime();};
const midnight=t=>Math.floor(t/DAY)*DAY;

/* ---------- what the studio offers (from the homepage cards and the Racing plans) ---------- */
const TAT=[
  {id:'flash',nm:'Flash',pr:'From $199',sb:'Same day, walk in or book',tint:'butter',dep:100},
  {id:'fine',nm:'Fine line',pr:'From $299',sb:'Precise linework, one free touch-up',tint:'blush',dep:100},
  {id:'custom',nm:'Custom',pr:'$50 consultation',sb:'Counts toward your deposit',tint:'lilac',dep:50,consult:true}
];
const PIE=[
  {id:'lobe',nm:'Lobe',pr:'From $50',sb:'Earlobe',tint:'sky'},
  {id:'helix',nm:'Helix',pr:'From $50',sb:'Upper ear',tint:'mint'},
  {id:'conch',nm:'Conch',pr:'From $50',sb:'Inner ear',tint:'sage'},
  {id:'nostril',nm:'Nostril',pr:'From $50',sb:'Side of the nose',tint:'peach'},
  {id:'septum',nm:'Septum',pr:'From $50',sb:'Center of the nose',tint:'rose'}
];
const METALS={titanium:{nm:'Titanium',price:50},gold:{nm:'Gold',price:99}};
const RAC=[
  {id:'solo',nm:'Solo',price:100,off:'10%',drivers:1,perks:['10% off track time','1 driver',"Members' garage unlocked"]},
  {id:'buddies',nm:'Buddies',price:200,off:'15%',drivers:3,perks:['15% off track time','Up to 3 drivers','A driver card for each']},
  {id:'founders',nm:'Founders',price:1000,off:'25%',drivers:1,fd:true,perks:['25% off track time','Every car, founders drops too','First look at new cars']}
];
const PLACES=['Wrist','Forearm','Inner arm','Ankle','Behind the ear','Collarbone','Ribs','Finger'];
const SIZES=['Tiny','Small','Medium','Not sure'];
const TSLOT=[[11,0],[12,30],[14,0],[15,30],[17,0]];
const PSLOT=[];for(let h=11;h<19;h++){PSLOT.push([h,0],[h,30]);}
const FLOWS={
  tattoo:{nm:'Tattoo',steps:['pick','place','time','you','review','booked','follow'],lab:['Style','Placement','Time','Your details','Review','Booked','Follow-ups']},
  piercing:{nm:'Piercing',steps:['pick','time','you','review','booked','follow'],lab:['Piercing','Time','Your details','Review','Booked','Follow-ups']},
  racing:{nm:'Racing',steps:['plan','driver','review','booked','follow'],lab:['Plan','Driver','Review','Welcome','Follow-ups']}
};
const CH={sms:'Text',mail:'Email',wal:'Wallet',app:'UPLIFT app'};
const APP={sms:'Messages',mail:'Mail',wal:'Wallet',app:'UPLIFT'};
const icon=ch=>use('i-'+ch);

/* ---------- state ---------- */
const who={name:'Alex Rivera',email:'alex@example.com',phone:'(555) 010-0199'};
const fresh=f=>f==='tattoo'?{pick:null,place:null,size:null,idea:'',day:null,slot:null}
  :f==='piercing'?{pick:null,metal:'titanium',day:null,slot:null}
  :{pick:null,car:'911 GT3',num:'42',d2:'',d3:''};
const S={flow:'tattoo',at:{tattoo:0,piercing:0,racing:0},
  sel:{tattoo:fresh('tattoo'),piercing:fresh('piercing'),racing:fresh('racing')},
  paid:{tattoo:null,piercing:null,racing:null},fu:{tattoo:0,piercing:0,racing:0},seen:{}};
const cur=()=>S.sel[S.flow];
const stepId=(f=S.flow)=>FLOWS[f].steps[S.at[f]];
const pickObj=(f=S.flow)=>{const id=S.sel[f].pick;return (f==='tattoo'?TAT:f==='piercing'?PIE:RAC).find(x=>x.id===id)||null;};
function due(f=S.flow){const p=pickObj(f);if(!p)return 0;if(f==='tattoo')return p.dep;if(f==='piercing')return METALS[S.sel[f].metal].price;return p.price;}
function apptT(f=S.flow){const s=S.sel[f];if(s.day==null||s.slot==null)return null;const sl=(f==='tattoo'?TSLOT:PSLOT)[s.slot];return TODAY+s.day*DAY+sl[0]*HR+sl[1]*MIN;}
const emailOk=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const okWho=()=>who.name.trim().length>1&&emailOk(who.email)&&who.phone.replace(/\D/g,'').length>=7;
function ready(){
  const s=cur();
  switch(stepId()){
    case 'pick':case 'plan':return !!s.pick;
    case 'place':return !!(s.place&&s.size);
    case 'time':return s.day!=null&&s.slot!=null;
    case 'you':return okWho();
    case 'driver':return okWho()&&!!s.car.trim()&&!!s.num.trim();
    default:return true;
  }
}
const rnd=(set,n)=>{let o='';for(let i=0;i<n;i++)o+=set[Math.floor(Math.random()*set.length)];return o;};

/* ---------- bits of markup ---------- */
function top(){
  const f=S.flow,i=S.at[f],L=FLOWS[f],can=i>0&&L.steps[i]!=='booked';
  return `<div class="top"><button class="back glassy" type="button" data-go="back" aria-label="Back"${can?'':' disabled'}>${use('chl')}</button><small>${esc(L.nm)}${D}${i+1} of ${L.steps.length}${D}${esc(L.lab[i])}</small></div>`;
}
const card=(t,k,on)=>`<button type="button" class="pk p-${t.tint}" style="--k:${k}" data-pick="${t.id}" aria-pressed="${on}">${MK}${CK}<span class="nm">${esc(t.nm)}</span><span class="pr">${esc(t.pr)}</span><span class="sb">${esc(t.sb)}</span></button>`;
const chip=(g,v,l,sm)=>`<button type="button" class="chip" data-grp="${g}" data-val="${esc(v)}" aria-pressed="${cur()[g]===v}">${esc(l)}${sm?`<small>${esc(sm)}</small>`:''}</button>`;
const fld=(k,l,type,v,ph,extra)=>`<label class="fld"><span>${esc(l)}</span><input class="fi" data-f="${k}" type="${type}" value="${esc(v)}"${ph?` placeholder="${esc(ph)}"`:''} autocomplete="off" spellcheck="false"${extra||''}></label>`;
const rowsH=r=>r.map(([a,b])=>`<div><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('');
const btnH=b=>`<button class="btn ${b[2]||'glass'} xs" type="button" data-toast="${esc(b[1])}">${esc(b[0])}</button>`;

function days(){
  const s=cur();let h='';
  for(let i=0;i<12;i++){const t=TODAY+i*DAY;h+=`<button type="button" class="day" data-day="${i}" aria-pressed="${s.day===i}" aria-label="${esc(fLong.format(t))}"><span>${i?esc(fWd.format(t)):'Today'}</span><b>${esc(fDay.format(t))}</b></button>`;}
  return h;
}
function slots(){
  const f=S.flow,s=cur();
  if(s.day==null)return '<p class="note"><i></i>Pick a day to see open times.</p>';
  const L=f==='tattoo'?TSLOT:PSLOT,base=TODAY+s.day*DAY;
  return `<div class="slots" role="group" aria-label="Time">${L.map((sl,j)=>{
    const t=base+sl[0]*HR+sl[1]*MIN;
    const taken=t<NOW+HR||((s.day*7+j*3+(f==='piercing'?2:0))%5===0);
    return `<button type="button" class="slot" data-slot="${j}" aria-pressed="${s.slot===j}"${taken?' disabled aria-label="'+esc(tm(t))+', taken"':''}>${esc(tm(t))}</button>`;
  }).join('')}</div>`;
}
function memberCard(){
  const s=S.sel.racing,p=pickObj('racing'),pd=S.paid.racing,last=who.name.trim().split(/\s+/).pop()||'UPLIFT';
  return `<div class="mc${p.fd?' fd':''}"><span class="gh" aria-hidden="true">${esc(last)}</span><div class="tp">${MK}<span class="pill">${esc(p.nm)}</span></div><div class="mask"><b>${esc(who.name)}</b></div><div class="rl"></div><dl><div><dt>Car</dt><dd>${esc(s.car)}</dd></div><div><dt>Number</dt><dd>#${esc(s.num)}</dd></div><div><dt>Member no.</dt><dd>${esc(pd.member)}</dd></div><div><dt>Driver</dt><dd>1 of ${p.drivers}</dd></div><div><dt>Member since</dt><dd>${my(pd.at)}</dd></div><div><dt>Valid thru</dt><dd>${my(addY(pd.at,1))}</dd></div></dl></div>`;
}

/* ---------- the steps ---------- */
let FU=null;
const VIEWS={
  pick(){
    const s=cur();
    if(S.flow==='tattoo')return top()+`<h1 class="h">Pick your style</h1><p class="lede">A $100 deposit holds your spot. Custom starts with a $50 consultation that counts toward your deposit.</p><div class="picks" role="group" aria-label="Styles">${TAT.map((t,k)=>card(t,k,s.pick===t.id)).join('')}</div>`;
    return top()+`<h1 class="h">Pick your piercing</h1><p class="lede">Titanium from $50, gold from $99. Every piece has a lifetime jewelry warranty.</p><div class="picks" role="group" aria-label="Piercings">${PIE.map((t,k)=>card(t,k,s.pick===t.id)).join('')}</div><div class="grp"><h3>Metal</h3><div class="chips" role="group" aria-label="Metal">${chip('metal','titanium','Titanium','from $50')}${chip('metal','gold','Gold','from $99')}</div></div>`;
  },
  place(){
    const s=cur(),p=pickObj();
    return top()+`<h1 class="h">Where and how big</h1><p class="lede">${esc(p.nm)}. Your artist goes over placement and size with you before you start.</p>
<div class="grp"><h3>Placement</h3><div class="chips" role="group" aria-label="Placement">${PLACES.map(x=>chip('place',x,x)).join('')}</div></div>
<div class="grp"><h3>Size</h3><div class="chips" role="group" aria-label="Size">${SIZES.map(x=>chip('size',x,x)).join('')}</div></div>
<div class="form"><label class="fld"><span>Your idea</span><textarea class="fi" data-f="idea" rows="3" placeholder="A few words, like a single line wave" spellcheck="false">${esc(s.idea)}</textarea></label></div>`;
  },
  time(){
    return top()+`<h1 class="h">Pick a time</h1><p class="lede">Open daily 11 AM to 7 PM in SoHo, New York.</p><div class="grp"><h3>Day</h3><div class="days" role="group" aria-label="Day">${days()}</div></div><div class="grp" id="slotsG"><h3>Time</h3>${slots()}</div>`;
  },
  you(){
    return top()+`<h1 class="h">Your details</h1><p class="lede">Your confirmation and reminders go here.</p><div class="form">${fld('name','Full name','text',who.name)}<div class="two">${fld('email','Email','email',who.email)}${fld('phone','Mobile','tel',who.phone)}</div></div><p class="note"><i></i>Bring photo ID. You must be 18 or over.</p>`;
  },
  plan(){
    const s=cur();
    return top()+`<h1 class="h">Pick your membership</h1><p class="lede">UPLIFT Racing, billed once a year, with money off every track session.</p><div class="rks" role="group" aria-label="Memberships">${RAC.map((r,k)=>`<button type="button" class="rk${r.fd?' fd':''}" style="--k:${k}" data-pick="${r.id}" aria-pressed="${s.pick===r.id}">${MK}${CK}<span class="lb">${esc(r.off)} off track time</span><span class="pl">${esc(r.nm)}</span><span class="pr">${money(r.price)}<small>/yr</small></span><ul>${r.perks.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></button>`).join('')}</div>`;
  },
  driver(){
    const s=cur(),p=pickObj(),many=p.drivers>1;
    return top()+`<h1 class="h">Driver details</h1><p class="lede">This goes on your ${esc(p.nm)} member card.</p><div class="form">${fld('name','Driver name','text',who.name)}<div class="two">${fld('car','Car','text',s.car,'Your car')}${fld('num','Race number','text',s.num,'00',' inputmode="numeric" maxlength="3"')}</div><div class="two">${fld('email','Email','email',who.email)}${fld('phone','Mobile','tel',who.phone)}</div>${many?`<div class="two">${fld('d2','Driver 2 of 3','text',s.d2,'Name')}${fld('d3','Driver 3 of 3','text',s.d3,'Name')}</div>`:''}</div>${many?'<p class="note"><i></i>Drivers 2 and 3 can be added later. Each one gets their own card.</p>':''}`;
  },
  review(){
    const f=S.flow,s=cur(),p=pickObj(),d=due();let rows,lt;
    if(f==='tattoo'){
      rows=[['Style',p.consult?'Custom consultation':p.nm],['Placement',`${s.place}, ${s.size.toLowerCase()}`],['When',when(apptT())],['Name',who.name]];
      if(s.idea.trim())rows.splice(2,0,['Idea',s.idea.trim()]);
      lt=p.consult?'Consultation. It counts toward your deposit.':'Deposit. It counts toward your tattoo, and your artist confirms the price before you start.';
    }else if(f==='piercing'){
      rows=[['Piercing',p.nm],['Metal',METALS[s.metal].nm],['When',when(apptT())],['Name',who.name]];
      lt='Starting price. Your piercer confirms the final price before you start.';
    }else{
      rows=[['Plan',p.nm+' membership'],['Driver',who.name],['Car',s.car],['Race number','#'+s.num]];
      if(p.drivers>1)rows.push(['Drivers',`${1+(s.d2.trim()?1:0)+(s.d3.trim()?1:0)} of 3 added`]);
      lt=`Then ${money(p.price)} a year. Renews ${fFull.format(addY(NOW,1))}.`;
    }
    return top()+`<h1 class="h">Review and pay</h1><p class="lede">Check the details, then pay on the next screen.</p><div class="sum">${rowsH(rows)}<div class="tot"><span>Due today</span><b>${money(d)}</b></div><div class="lt"><span>${esc(lt)}</span></div></div>`;
  },
  booked(){
    const f=S.flow,s=cur(),p=pickObj(),pd=S.paid[f];
    if(f==='racing')return top()+`<div class="done">${memberCard()}<h1 class="h">Welcome to UPLIFT Racing</h1><p class="lede">Your ${esc(p.nm)} membership is live. Your welcome email and member card are on the way.</p><div class="acts"><button class="btn glass xs" type="button" data-toast="This adds your member card to your phone's wallet on the live site.">Add to wallet</button><button class="btn lift xs arrow" type="button" data-go="next">See follow-ups</button></div></div>`;
    const t=apptT(),consult=f==='tattoo'&&p.consult,nm=consult?'Custom consult':p.nm;
    const rows=[['Date',fShort.format(t)],['Time',tm(t)],f==='tattoo'?['Placement',s.place]:['Metal',METALS[s.metal].nm],['Paid',money(pd.amt)+(f==='tattoo'?(consult?' consult':' deposit'):'')],['Booking',pd.code]];
    return top()+`<div class="done"><div class="tk p-${p.tint}">${MK}<span class="stamp">Booked</span><span class="nm">${esc(nm)}</span><dl>${rows.map(([a,b])=>`<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl></div><h1 class="h">${consult?'Consultation booked':"You're booked"}</h1><p class="lede">${esc(nm)} on ${esc(when(t))}. A text and an email are on their way.</p><div class="acts"><button class="btn glass xs" type="button" data-toast="This adds the booking to your calendar on the live site.">Add to calendar</button><button class="btn lift xs arrow" type="button" data-go="next">See follow-ups</button></div></div>`;
  },
  follow(){
    const f=S.flow,items=buildItems(f);FU={f,items};
    const first=who.name.trim().split(/\s+/)[0]||'your client';
    return top()+`<h1 class="h">Every follow-up</h1><p class="lede">What ${esc(first)} gets after booking, in order. Tap any one to open it.</p>
<div class="fu"><div class="ph" id="ph"><div class="phi"><div class="scr">
<div class="notch"></div>
<div class="stb"><span id="sbT"></span><span class="r"><span class="sg"><i style="height:4px"></i><i style="height:6px"></i><i style="height:8px"></i><i style="height:10px"></i></span><span class="bat"></span></span></div>
<div class="lock"><p class="ld" id="ldD"></p><p class="lt" id="ldT"></p><div class="nts" id="nts"></div></div>
<div class="msg" id="msg" aria-hidden="true"><div class="mh"><button type="button" id="msgX" aria-label="Back to lock screen">${use('chl')}</button><div><span id="msgFrom">UPLIFT</span><small id="msgSub"></small></div></div><div class="mb" id="mb"></div></div>
</div></div></div>
<div class="tl" role="group" aria-label="Follow-up timeline"><h3>Timeline</h3>${items.map((it,i)=>`<button type="button" class="ti" data-ti="${i}"><span class="dt"></span><span><b>${esc(it.tl)}</b><span>${esc(CH[it.ch])}${D}${esc(it.rel)}</span></span><em class="${it.ch}">${icon(it.ch)}</em></button>`).join('')}</div></div>`;
  }
};

/* ---------- every follow-up, timed from the booking ---------- */
function buildItems(f){
  const s=S.sel[f],p=pickObj(f),pd=S.paid[f],B=pd.at,L=[],end4=`card ending ${pd.last4}`;
  const add=o=>{o.nb=o.nb||(o.mail?o.mail.subj:'UPLIFT');o.pv=o.pv||(o.mail?(o.mail.ps||[o.mail.h])[0]:o.sms[0]);L.push(o);};
  const qCR=(what)=>[['C','Confirmed. See you tomorrow!'],['R','No problem. Pick a new time here.',['Pick a new time','This opens rescheduling on the live site.']]];
  if(f==='racing'){
    const R=addY(B,1),day0=midnight(B),sess=day0+9*DAY+10*HR,rc={rc:true,fd:!!p.fd};
    add({ch:'mail',t:B+MIN,rel:'Right away',tl:'Welcome email',mail:Object.assign({subj:'Welcome to UPLIFT Racing',h:"You're in",ps:[`Your ${p.nm} membership is live.`],ul:p.perks,rows:[['Plan',`${p.nm}, ${money(p.price)} a year`],['Paid',`${moneyC(p.price)}, ${end4}`],['Member no.',pd.member],['Renews',fFull.format(R)]],btns:[["Open members' garage","This opens the members' garage on the live site.",'glass']],fine:'Keep this email as your receipt.'},rc)});
    add({ch:'wal',t:B+3*MIN,rel:'Right away',tl:'Member card',nb:'Your member card is ready',pv:'Add it to your wallet and keep it handy for track days.'});
    if(p.drivers>1)add({ch:'mail',t:B+10*MIN,rel:'Right away',tl:'Driver cards',mail:Object.assign({subj:'Send your driver cards',h:'Driver cards',ps:['Your plan covers up to 3 drivers. Each one gets their own card.'],rows:[['Driver 1 of 3',who.name],['Driver 2 of 3',s.d2.trim()||'Not added yet'],['Driver 3 of 3',s.d3.trim()||'Not added yet']],btns:[['Send driver cards','This sends the driver cards on the live site.','glass']]},rc)});
    add({ch:'app',t:day0+2*DAY+10*HR,rel:'Day 2',tl:'Book your first session',nb:'Book your first track session',pv:`Your ${p.off} member discount applies at checkout.`,mail:Object.assign({subj:'Book your first track session',h:'First session',ps:[`Pick a track day. Your ${p.off} member discount applies at checkout.`],btns:[['Book track time','This opens track booking on the live site.','go']]},rc)});
    add({ch:'sms',t:sess-DAY+8*HR,rel:'Day before a session',tl:'Session reminder',sms:[`Your track session is tomorrow at ${tm(sess)}. Your ${p.off} member discount is applied.`,'Reply C to confirm or R to reschedule.'],qr:qCR()});
    add({ch:'mail',t:day0+21*DAY+10*HR,rel:'Week 3',tl:p.fd?'First look at new cars':"Members' garage",mail:Object.assign(p.fd?{subj:'First look: new cars',h:'First look',ps:['As a Founder, you see new cars before anyone else, founders drops included.'],btns:[['Take a look','This opens the garage on the live site.','glass']]}:{subj:"New in the members' garage",h:'New in the garage',ps:["New cars just landed in the members' garage."],btns:[['Take a look','This opens the garage on the live site.','glass']]},rc)});
    add({ch:'mail',t:midnight(R)-30*DAY+10*HR,rel:'30 days before renewal',tl:'Renewal reminder',mail:Object.assign({subj:'Your membership renews in 30 days',h:'Renewing soon',ps:[`Your ${p.nm} membership renews on ${fFull.format(R)}.`],rows:[['Plan',p.nm],['Amount',moneyC(p.price)],['Card',`Ending ${pd.last4}`],['Renews',fFull.format(R)]],btns:[['Manage membership','This opens your membership on the live site.','glass']]},rc)});
    add({ch:'mail',t:midnight(R)+9*HR,rel:'Renewal day',tl:'Renewal receipt',mail:Object.assign({subj:'Renewed for another year',h:'Renewed',ps:['Thanks for another year of UPLIFT Racing.'],rows:[['Paid',`${moneyC(p.price)}, ${end4}`],['Plan',p.nm],['Valid thru',my(addY(R,1))]],btns:[["Open members' garage","This opens the members' garage on the live site.",'glass']],fine:'Keep this email as your receipt.'},rc)});
    return L.sort((a,b)=>a.t-b.t);
  }
  const A=apptT(f),dA=midnight(A),at=(d,h,m)=>dA+d*DAY+h*HR+(m||0)*MIN;
  const isT=f==='tattoo',consult=isT&&!!p.consult,fine=isT&&p.id==='fine';
  const what=isT?(consult?'custom consultation':`${p.nm.toLowerCase()} tattoo`):`${p.nm.toLowerCase()} piercing`;
  const pro=isT?'artist':'piercer',metal=f==='piercing'?METALS[s.metal].nm:'';
  const tint=p.tint,doc="Spreading redness, heat or a fever mean it's time to see a doctor.";
  const cal=['Add to calendar','This adds the booking to your calendar on the live site.','glass'];
  const book=['Book again','This opens booking on the live site.','lift'];

  add({ch:'sms',t:B+MIN,rel:'Right away',tl:'Booking text',
    sms:[consult?`Your custom consultation at UPLIFT is booked for ${when(A)}. Your $50 counts toward your deposit.`
      :isT?`You're booked at UPLIFT for your ${what} on ${when(A)}. Your ${money(pd.amt)} deposit is in.`
      :`You're booked at UPLIFT for your ${what} on ${when(A)}. See you in SoHo.`],
    qr:[['Thanks!',"You're welcome. We'll text you the day before."]]});
  add({ch:'mail',t:B+2*MIN,rel:'Right away',tl:'Confirmation and receipt',mail:{tint,
    subj:consult?'Your consultation is booked':`You're booked for ${fShort.format(A)}`,h:consult?'Consultation booked':"You're booked",
    ps:[`Here's everything for your ${what}.`],
    rows:isT?[['Date',fLong.format(A)],['Time',tm(A)],['Placement',`${s.place}, ${s.size.toLowerCase()}`],[consult?'Consultation':'Deposit paid',`${moneyC(pd.amt)}, ${end4}`],[consult?'Counts toward':'Balance',consult?'Your deposit':'Confirmed by your artist'],['Booking',pd.code]]
      :[['Date',fLong.format(A)],['Time',tm(A)],['Piercing',`${p.nm}, ${metal.toLowerCase()}`],['Paid',`${moneyC(pd.amt)}, ${end4}`],['Final price','Confirmed by your piercer'],['Booking',pd.code]],
    ps2:isT?[]:['Every piece of jewelry comes with a lifetime warranty.'],
    btns:[['Manage booking','This opens your booking on the live site.','lift'],cal],
    fine:'Bring photo ID. You must be 18 or over.'}});
  if(isT)add({ch:'mail',t:at(-3,10),rel:'3 days before',tl:consult?'Bring your ideas':'Getting ready',mail:consult
    ?{tint,subj:'Bring your ideas',h:'Bring your ideas',ps:['A little prep makes your consultation count.'],ul:['Save reference photos on your phone','Think about size and placement','Note anything you want to avoid','Bring photo ID']}
    :{tint,subj:`Getting ready for ${fWdL.format(A)}`,h:'Getting ready',ps:['A few small things make a big difference.'],ul:['Get a good night of sleep','Eat a real meal before you come in','Drink plenty of water the day before','Skip alcohol the night before','Wear clothes that keep the spot easy to reach','Bring photo ID'],ps2:['Changed your idea? Reply to this email and your artist will see it.']}});
  add({ch:'sms',t:at(-1,18),rel:'Day before, 6 PM',tl:'Reminder',sms:[`See you tomorrow at ${tm(A)} for your ${what}. Reply C to confirm or R to reschedule.`],qr:qCR()});
  add({ch:'sms',t:A-90*MIN,rel:'Day of',tl:'On your way',sms:[`Today's the day. Your ${what} is at ${tm(A)}.`,'Eat something before you come in, and bring photo ID. Running late? Just reply here.'],
    btns:[['Directions','This opens directions to the studio on the live site.','glass']],qr:[['Running late',`Thanks for the heads-up. We'll let your ${pro} know.`]]});
  if(consult){
    add({ch:'mail',t:A+3*HR,rel:'After your consultation',tl:'Next steps for your design',mail:{tint,subj:'Next steps for your design',h:'Next steps',ps:['Thanks for coming in. Your artist is working on your sketch now.'],rows:[['Your idea',s.idea.trim()||'From your consultation'],['Placement',`${s.place}, ${s.size.toLowerCase()}`],['Paid so far',`${moneyC(50)}, toward your deposit`]],ps2:["We'll email you the moment your sketch is ready."]}});
    add({ch:'mail',t:at(7,10),rel:'Week 1',tl:'Your sketch is ready',mail:{tint,subj:'Your sketch is ready',h:'Your sketch is ready',ps:['Take a look, ask for changes, and book your session when it feels right.','Your $50 consultation counts toward your deposit.'],btns:[['See your sketch','This opens your sketch on the live site.','lift'],['Book your session','This opens booking on the live site.','go']]}});
  }else if(isT){
    add({ch:'mail',t:A+3*HR,rel:'After your session',tl:'Aftercare',mail:{tint,subj:'Taking care of your new tattoo',h:'Aftercare',ps:["Your artist's instructions come first. Here's the short version to keep handy."],ul:['Keep the wrap on as long as your artist said','Wash gently with lukewarm water and unscented soap','Pat dry with a clean paper towel','Put on a thin layer of the aftercare your artist recommended','No pools, baths or ocean while it heals','Keep it out of direct sun',"Let it itch. Don't pick or scratch"],ps2:[doc],btns:[['Reply with a photo','This opens a reply on the live site.','glass']]}});
    add({ch:'sms',t:at(3,11),rel:'Day 3',tl:'Healing check-in',sms:[`How's your ${p.nm.toLowerCase()} healing? Some redness and itching is normal this week.`,'Reply with a photo if anything looks off.'],qr:[['All good','Love to hear it. Keep up the aftercare.'],['Send a photo','Send it over and your artist will take a look.']]});
    add({ch:'mail',t:at(28,10),rel:'Week 4',tl:'Healed photo and review',mail:{tint,subj:'How did it heal?',h:'Show us how it healed',ps:["Four weeks in, it should be fully settled. We'd love to see it."],btns:[['Share a healed photo','This opens photo upload on the live site.','lift'],['Leave a review','This opens reviews on the live site.','glass']]}});
    if(fine)add({ch:'mail',t:at(42,10),rel:'Week 6',tl:'Free touch-up',mail:{tint,subj:'Your free touch-up',h:'One free touch-up',ps:['Fine line comes with one free touch-up. If any line healed light, book a quick session and your artist will tidy it up.'],btns:[['Book touch-up','This opens booking on the live site.','go']]}});
    add({ch:'mail',t:at(90,10),rel:'Month 3',tl:'Next piece',mail:{tint:'butter',subj:'Ready for the next one?',h:'Next piece?',ps:['Flash from $199, fine line from $299, or start a custom design with a $50 consultation.','Bringing friends? Matching tattoos work for groups of 2 to 10.'],btns:[book]}});
  }else{
    add({ch:'mail',t:A+2*HR,rel:'After your piercing',tl:'Aftercare',mail:{tint,subj:'Taking care of your new piercing',h:'Aftercare',ps:["Your piercer's instructions come first. Here's the short version to keep handy."],ul:['Clean with sterile saline twice a day',"Don't twist or turn the jewelry",'Only touch it with freshly washed hands','No pools, hot tubs or lakes while it heals','Sleep on the other side',"Keep your starter jewelry in until your piercer says it's ready"],ps2:[doc],btns:[['Reply with a photo','This opens a reply on the live site.','glass']]}});
    add({ch:'sms',t:at(7,11),rel:'Week 1',tl:'Check-in',sms:[`One week in. How's your ${p.nm.toLowerCase()} feeling? A little tenderness is normal.`],qr:[['All good','Great. Keep up the saline.'],["It's sore","Reply with a photo and your piercer will take a look. If it's hot, spreading or you feel unwell, see a doctor."]]});
    add({ch:'mail',t:at(42,10),rel:'Week 6',tl:'Downsize check',mail:{tint,subj:'Time to check the fit',h:'Downsize check',ps:['Swelling has usually settled by now. Your piercer can swap in a shorter post so it sits flush.'],btns:[['Book a check','This opens booking on the live site.','lift']]}});
    add({ch:'mail',t:at(56,10),rel:'Week 8',tl:'Review',mail:{tint,subj:"How's it healing?",h:"How's it healing?",ps:["We'd love to hear how your piercing is doing."],btns:[['Leave a review','This opens reviews on the live site.','lift']]}});
    add({ch:'mail',t:at(120,10),rel:'Month 4',tl:s.metal==='gold'?'Another piercing':'Gold upgrade',mail:s.metal==='gold'
      ?{tint:'butter',subj:'Ready for another?',h:'Next piercing?',ps:['Add another piercing. Titanium from $50, gold from $99.'],btns:[book]}
      :{tint:'butter',subj:'Ready for gold?',h:'Go gold',ps:['Upgrade to gold jewelry from $99.','Every piece has a lifetime jewelry warranty.'],btns:[['See gold jewelry','This opens jewelry on the live site.','lift']]}});
  }
  return L.filter(x=>x.t>=B).sort((a,b)=>a.t-b.t);
}

/* ---------- render ---------- */
const V=$('#view'),STAGE=$('#stage'),ACT=$('#act');
let playT=null,booted=false;
function render(keepScroll){
  stopPlay();
  const f=S.flow,id=stepId(),focusLost=!document.activeElement||document.activeElement===document.body||V.contains(document.activeElement);
  if(id!=='follow')FU=null;
  V.className='view';
  V.innerHTML=VIEWS[id]();
  V.setAttribute('aria-labelledby','tab-'+f);
  void V.offsetWidth;V.classList.add('in');
  if(!keepScroll)STAGE.scrollTop=0;
  prog();tabs();island();cap();
  if(id==='follow')fuInit();
  if(focusLost&&booted){const b=V.querySelector('.back:not(:disabled)');(b||V).focus({preventScroll:true});}
  booted=true;
}
function prog(){const f=S.flow,i=S.at[f];$('#prog').innerHTML=FLOWS[f].steps.map((_,k)=>`<i class="${k<i?'d':k===i?'n':''}"></i>`).join('');}
function tabs(){$$('[role=tab]').forEach(b=>{const on=b.dataset.flow===S.flow;b.setAttribute('aria-selected',on);b.tabIndex=on?0:-1;});}
function go(d){const f=S.flow,n=FLOWS[f].steps.length;S.at[f]=Math.max(0,Math.min(n-1,S.at[f]+d));render();say(`${FLOWS[f].lab[S.at[f]]}, step ${S.at[f]+1} of ${n}`);}
function back(){if(stepId()==='follow')closeMsg();go(-1);}
function cap(){
  const mins=(NOW-TODAY)/MIN,open=mins>=11*60&&mins<19*60;
  $('#capDot').className=(open||S.flow==='racing')?'on':'';
  $('#capt').textContent=S.flow==='racing'?'UPLIFT Racing, billed once a year':open?'Open now until 7 PM in SoHo':'Open daily 11 AM to 7 PM in SoHo';
}

/* ---------- the island ---------- */
function island(){
  const f=S.flow,id=stepId(),i=S.at[f],L=FLOWS[f],p=pickObj(),s=cur(),pd=S.paid[f];
  let T='',N=`Step ${i+1} of ${L.steps.length}${D}${L.lab[i]}`,A='Continue',cls='lift';
  switch(id){
    case 'pick':case 'plan':
      T=p?(f==='racing'?`${p.nm}, ${money(p.price)} a year`:f==='piercing'?`${p.nm}, ${METALS[s.metal].nm.toLowerCase()} from ${money(METALS[s.metal].price)}`:`${p.nm}, ${p.pr.charAt(0).toLowerCase()+p.pr.slice(1)}`)
        :(f==='racing'?'Pick a membership':f==='tattoo'?'Pick a style':'Pick a piercing');break;
    case 'place':T=s.place?`${p.nm}${D}${s.place}${s.size?', '+s.size.toLowerCase():''}`:'Pick a placement and size';break;
    case 'time':T=apptT()?when(apptT()):'Pick a day and time';break;
    case 'you':case 'driver':T=okWho()?who.name:'Add your details';break;
    case 'review':T=`Due today ${money(due())}`;A=`Pay ${money(due())}`;cls='go';break;
    case 'booked':T=f==='racing'?`${p.nm} member`:`Booked ${fShort.format(apptT())}`;N=`Paid ${money(pd.amt)}${D}card ending ${pd.last4}`;A='Follow-ups';break;
    case 'follow':{
      if(FU){const k=S.fu[f],it=FU.items[k];T=`${k+1} of ${FU.items.length}${D}${it.tl}`;N=`${CH[it.ch]}${D}${it.rel}`;
        const end=k>=FU.items.length-1;A=playT?'Pause':end?'Replay':RM.matches?'Next':'Play';}
      break;}
  }
  const bt=$('#bt');
  if($('#boxT').textContent!==T||$('#boxN').textContent!==N){$('#boxT').textContent=T;$('#boxN').textContent=N;bt.classList.remove('swap');void bt.offsetWidth;bt.classList.add('swap');}
  ACT.textContent=A;ACT.className='btn xs '+cls;
  const off=!ready();
  if(off)ACT.setAttribute('aria-disabled','true');else ACT.removeAttribute('aria-disabled');
  /* the coral bubble: what's due today */
  $('#cbT').textContent=pd?`Paid, card ending ${pd.last4}`:'Due today';
  $('#cbP').textContent=money(pd?pd.amt:due());
  const cA=$('#cbA');cA.textContent=A==='Pause'||A==='Play'||A==='Next'||A==='Replay'?'Timeline':A;
  cA.className='btn xs '+cls;
  $$('.tile').forEach(t=>{const [tf,tp]=TILES[+t.dataset.tile];t.setAttribute('aria-current',tf===f&&tp===s.pick&&!pd?'true':'false');});
}
function nudge(){
  const s=cur(),id=stepId();let m='';
  if(id==='pick')m=S.flow==='tattoo'?'Pick a style first.':'Pick a piercing first.';
  else if(id==='plan')m='Pick a membership first.';
  else if(id==='place')m=!s.place?'Pick a placement first.':'Pick a size first.';
  else if(id==='time')m=s.day==null?'Pick a day first.':'Pick a time first.';
  else{
    const bad=[];
    if(who.name.trim().length<2)bad.push('name');
    if(!emailOk(who.email))bad.push('email');
    if(who.phone.replace(/\D/g,'').length<7)bad.push('phone');
    if(id==='driver'){if(!s.car.trim())bad.push('car');if(!s.num.trim())bad.push('num');}
    bad.forEach(k=>{const el=V.querySelector(`[data-f="${k}"]`);if(el)el.classList.add('bad');});
    const el=V.querySelector(`[data-f="${bad[0]}"]`);if(el)el.focus();
    m='Check the highlighted details.';
  }
  toast(m);
}
ACT.addEventListener('click',()=>{const id=stepId();if(id==='review')return openCo();if(id==='follow')return fuAct();if(ready())go(1);else nudge();});

/* launcher: each tile brings its own card up front */
const TILES=[['tattoo','flash','Flash','butter'],['tattoo','fine','Fine line','blush'],['tattoo','custom','Custom','lilac'],['piercing','helix','Helix','mint'],['piercing','lobe','Lobe','sky'],['piercing','nostril','Nostril','peach'],['racing','solo','Solo',''],['racing','buddies','Buddies',''],['racing','founders','Founders','']];
const LA=$('#launcher'),CELL=$('#cell'),VEIL=$('#veil');
LA.innerHTML=TILES.map((t,k)=>`<button class="tile" type="button" data-tile="${k}" aria-current="false"><span class="mt ${t[3]?'p-'+t[3]:'rc'}">${use('mark')}</span><span>${esc(t[2])}</span></button>`).join('');
function setVeil(){VEIL.classList.toggle('on',LA.classList.contains('open')||CELL.classList.contains('open'));}
function launcher(on){LA.classList.toggle('open',on);$('#apps').setAttribute('aria-expanded',on);if(on)cell(false);setVeil();}
function cell(on){CELL.classList.toggle('open',on);$('#bub').setAttribute('aria-expanded',on);if(on)launcher(false);setVeil();}
$('#apps').addEventListener('click',()=>launcher(!LA.classList.contains('open')));
$('#bub').addEventListener('click',()=>cell(!CELL.classList.contains('open')));
VEIL.addEventListener('click',()=>{launcher(false);cell(false);});
LA.addEventListener('click',e=>{
  const b=e.target.closest('.tile');if(!b)return;
  const [f,id]=TILES[+b.dataset.tile];
  S.flow=f;
  if(S.paid[f]){S.sel[f]=fresh(f);S.paid[f]=null;S.fu[f]=0;S.seen[f]=false;}
  S.sel[f].pick=id;S.at[f]=0;
  launcher(false);render();
  const c=V.querySelector(`[data-pick="${id}"]`);if(c)setTimeout(()=>c.scrollIntoView({block:'nearest',behavior:RM.matches?'auto':'smooth'}),60);
});
$('#cbA').addEventListener('click',()=>{cell(false);const id=stepId();if(id==='follow'){const t=V.querySelector('.tl');if(t)t.scrollIntoView({block:'start',behavior:RM.matches?'auto':'smooth'});return;}ACT.click();});
$('#cbB').addEventListener('click',()=>{const f=S.flow;S.sel[f]=fresh(f);S.paid[f]=null;S.at[f]=0;S.fu[f]=0;S.seen[f]=false;cell(false);render();toast(`${FLOWS[f].nm} started over.`);});

/* flow tabs */
$('#flows').addEventListener('click',e=>{const b=e.target.closest('[role=tab]');if(!b||b.dataset.flow===S.flow)return;S.flow=b.dataset.flow;render();});
$('#flows').addEventListener('keydown',e=>{
  if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
  const k=Object.keys(FLOWS),i=k.indexOf(S.flow),n=k[(i+(e.key==='ArrowRight'?1:-1)+k.length)%k.length];
  e.preventDefault();S.flow=n;render();$('#tab-'+n).focus();
});

/* ---------- the step itself ---------- */
V.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||!V.contains(b)||b.disabled)return;
  const d=b.dataset,s=cur();
  if(d.go==='back')return back();
  if(d.go==='next')return go(1);
  if(d.toast)return toast(d.toast);
  if(d.pick){s.pick=d.pick;$$('[data-pick]',V).forEach(x=>x.setAttribute('aria-pressed',x===b));island();return;}
  if(d.grp){s[d.grp]=d.val;$$(`[data-grp="${d.grp}"]`,V).forEach(x=>x.setAttribute('aria-pressed',x===b));island();return;}
  if(d.day!=null){s.day=+d.day;s.slot=null;$$('[data-day]',V).forEach(x=>x.setAttribute('aria-pressed',x===b));$('#slotsG').innerHTML='<h3>Time</h3>'+slots();island();return;}
  if(d.slot!=null){s.slot=+d.slot;$$('[data-slot]',V).forEach(x=>x.setAttribute('aria-pressed',x===b));island();return;}
  if(d.ti!=null){openMsg(+d.ti,true);return;}
  if(d.ni!=null){openMsg(+d.ni,false);return;}
  if(d.qr!=null){quick(b);return;}
  if(b.id==='msgX'){closeMsg();return;}
});
V.addEventListener('input',e=>{
  const el=e.target,k=el.dataset&&el.dataset.f;if(!k)return;
  if(k==='num')el.value=el.value.replace(/\D/g,'').slice(0,3);
  if(k in who)who[k]=el.value;else cur()[k]=el.value;
  el.classList.remove('bad');island();
});
V.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input.fi')){e.preventDefault();ACT.click();}});

/* ---------- follow-ups on the phone ---------- */
function fit(){const ph=$('#ph');if(!ph)return;const ps=Math.max(.56,Math.min(1,(STAGE.clientHeight-132-28)/624,(innerWidth-36)/300));ph.style.setProperty('--ps',ps.toFixed(3));}
function fuInit(){
  const f=FU.f;fit();$('#msg').inert=true;
  if(!S.seen[f]){S.seen[f]=true;S.fu[f]=0;fuShow(0);if(!RM.matches)setTimeout(()=>{if(FU&&FU.f===f&&stepId(f)==='follow'&&S.flow===f)startPlay();},900);}
  else fuShow(Math.min(S.fu[f],FU.items.length-1));
}
function notif(it,k,isNew){
  return `<button type="button" class="nt ${isNew?'new':'old'}" data-ni="${k}" aria-label="${esc(APP[it.ch])}: ${esc(it.nb)}"><span class="ico ${it.ch}">${icon(it.ch)}</span><span><span class="hd"><span>${esc(APP[it.ch])}</span><span>${isNew?'now':esc(fMD.format(it.t))}</span></span><b>${esc(it.nb)}</b><span class="pv">${esc(it.pv)}</span></span></button>`;
}
function fuShow(i){
  if(!FU)return;
  const it=FU.items[i];S.fu[FU.f]=i;
  $('#ldD').textContent=fLong.format(it.t);
  const lt=$('#ldT');lt.textContent=clock(it.t);lt.classList.remove('tick');void lt.offsetWidth;lt.classList.add('tick');
  $('#sbT').textContent=clock(it.t);
  let h='';for(let k=i,j=0;k>=0&&j<3;k--,j++)h+=notif(FU.items[k],k,j===0);
  if(i>2)h+=`<p class="more">${i-2} earlier</p>`;
  $('#nts').innerHTML=h;
  $$('.ti',V).forEach((x,k)=>{x.classList.toggle('seen',k<=i);if(k===i)x.setAttribute('aria-current','true');else x.removeAttribute('aria-current');});
  island();
}
function startPlay(){
  if(!FU)return;stopPlay();
  if(S.fu[FU.f]>=FU.items.length-1)fuShow(0);
  playT=setInterval(()=>{
    if(!FU){stopPlay();return;}
    const n=S.fu[FU.f]+1;
    if(n>=FU.items.length){stopPlay();island();return;}
    if(n>=FU.items.length-1)stopPlay();
    fuShow(n);
  },2600);
  island();
}
function stopPlay(){if(playT){clearInterval(playT);playT=null;}}
function fuAct(){
  if(!FU)return;closeMsg();
  const end=S.fu[FU.f]>=FU.items.length-1;
  if(RM.matches){fuShow(end?0:S.fu[FU.f]+1);return;}
  if(playT){stopPlay();island();return;}
  if(end)fuShow(0);
  startPlay();
}
function mailH(it){
  const m=it.mail,cls=m.rc?'rc'+(m.fd?' fd':''):'p-'+(m.tint||'sand');
  return `<div class="em"><div class="ef"><span class="av">${use('mark')}</span><span><b>${it.ch==='app'?'UPLIFT app':'UPLIFT'}</b>${it.ch==='app'?'':'<span class="to">to me</span>'}</span><small>${esc(fMD.format(it.t))}</small></div><p class="es">${esc(m.subj)}</p><div class="eb ${cls}">${MK}<h5>${esc(m.h)}</h5>${(m.ps||[]).map(x=>`<p>${esc(x)}</p>`).join('')}${m.ul?`<ul>${m.ul.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}${m.rows?`<div class="rows">${rowsH(m.rows)}</div>`:''}${(m.ps2||[]).map(x=>`<p>${esc(x)}</p>`).join('')}${m.btns?`<div class="ea">${m.btns.map(btnH).join('')}</div>`:''}</div>${m.fine?`<p class="efine">${esc(m.fine)}</p>`:''}</div>`;
}
function passH(it){
  const s=S.sel.racing,p=pickObj('racing'),pd=S.paid.racing;
  return `<p class="ts">${esc(fShort.format(it.t))}, ${esc(tm(it.t))}</p><div class="pass${p.fd?' fd':''}"><div class="tp">${MK}<span class="pill">${esc(p.nm)}</span></div><b>${esc(who.name)}</b><dl><div><dt>Car</dt><dd>${esc(s.car)}</dd></div><div><dt>Number</dt><dd>#${esc(s.num)}</dd></div><div><dt>Member no.</dt><dd>${esc(pd.member)}</dd></div><div><dt>Valid thru</dt><dd>${my(addY(pd.at,1))}</dd></div></dl><div class="code" aria-hidden="true"></div></div><div class="bi">Your ${esc(p.nm)} member card is ready. Keep it handy for track days.</div><button class="btn lift xs" type="button" data-toast="This adds your member card to your phone's wallet on the live site.">Add to wallet</button>`;
}
function msgBody(it){
  if(it.ch==='sms')return `<p class="ts">${esc(fShort.format(it.t))}, ${esc(tm(it.t))}</p>${it.sms.map(x=>`<div class="bi">${esc(x)}</div>`).join('')}${(it.btns||[]).map(btnH).join('')}${it.qr?`<div class="qr">${it.qr.map((q,j)=>`<button type="button" data-qr="${j}">${esc(q[0])}</button>`).join('')}</div>`:''}`;
  if(it.ch==='wal')return passH(it);
  return mailH(it);
}
function openMsg(i,fromList){
  if(!FU)return;stopPlay();fuShow(i);
  const it=FU.items[i],m=$('#msg'),mb=$('#mb');
  $('#msgFrom').textContent=it.ch==='wal'?'Wallet':'UPLIFT';
  $('#msgSub').textContent=`${CH[it.ch]}${D}${fShort.format(it.t)}, ${tm(it.t)}`;
  mb.innerHTML=msgBody(it);mb.scrollTop=0;
  m.inert=false;m.setAttribute('aria-hidden','false');m.classList.add('open');
  if(fromList&&innerWidth<=800)$('#ph').scrollIntoView({block:'nearest',behavior:RM.matches?'auto':'smooth'});
  $('#msgX').focus({preventScroll:true});
}
function closeMsg(){const m=$('#msg');if(!m||!m.classList.contains('open'))return;m.classList.remove('open');m.setAttribute('aria-hidden','true');m.inert=true;const c=V.querySelector('.ti[aria-current=true]');if(c)c.focus({preventScroll:true});}
function quick(b){
  const it=FU.items[S.fu[FU.f]],q=it.qr[+b.dataset.qr],mb=$('#mb');
  b.parentNode.remove();
  mb.insertAdjacentHTML('beforeend',`<div class="bo">${esc(q[0])}</div>`);mb.scrollTop=mb.scrollHeight;
  setTimeout(()=>{mb.insertAdjacentHTML('beforeend',`<div class="bi">${esc(q[1])}</div>${q[2]?btnH([q[2][0],q[2][1],'glass']):''}`);mb.scrollTop=mb.scrollHeight;},RM.matches?0:700);
}

/* ---------- the checkout: a mock, test cards only, nothing leaves the page ---------- */
const CO=$('#co'),NUM=$('#coNum'),EXP=$('#coExp'),CVC=$('#coCvc'),PAY=$('#coPay');
const OK_CARDS=['4242424242424242','5555555555554444'],DECLINE='4000000000000002';
let coBusy=false,coLast=null;
$('#coH').tabIndex=-1;
function payLabel(){PAY.className='cpb';PAY.removeAttribute('aria-busy');PAY.innerHTML=`${use('lock')}<span>Pay ${moneyC(due())}</span>`;}
function openCo(){
  const f=S.flow,p=pickObj(),s=cur(),d=due();
  $('#coAmt').textContent=moneyC(d);
  let item,per;
  if(f==='tattoo'){const t=apptT();item=[p.tint,p.consult?'Custom consultation':`${p.nm} tattoo deposit`,`${s.place}, ${s.size.toLowerCase()}${D}${fShort.format(t)}, ${tm(t)}`];per=p.consult?'Counts toward your deposit.':'Deposit. It counts toward your tattoo.';}
  else if(f==='piercing'){const t=apptT();item=[p.tint,`${p.nm} piercing`,`${METALS[s.metal].nm} starting price${D}${fShort.format(t)}, ${tm(t)}`];per='Your piercer confirms the final price.';}
  else{item=['',`${p.nm} membership`,'UPLIFT Racing, billed yearly'];per='per year';}
  $('#coPer').textContent=per;
  $('#coItems').innerHTML=`<div class="cit"><i class="${item[0]?'p-'+item[0]:'rc'}">${use('mark')}</i><span><b>${esc(item[1])}</b><span>${esc(item[2])}</span></span><em>${moneyC(d)}</em></div>`;
  $('#coTot').innerHTML=`<div><span>Subtotal</span><span>${moneyC(d)}</span></div>${f==='racing'?`<div><span>Renews</span><span>${esc(fFull.format(addY(NOW,1)))}</span></div>`:''}<div class="tt"><span>Total due today</span><span>${moneyC(d)}</span></div>`;
  $('#coEm').value=who.email;$('#coName').value='';NUM.value='';EXP.value='';CVC.value='';$('#coZip').value='';
  $('#brands').classList.remove('on');clearErr();payLabel();
  coLast=document.activeElement;
  launcher(false);cell(false);
  $('#app').inert=true;$('#island').inert=true;
  CO.hidden=false;CO.scrollTop=0;
  requestAnimationFrame(()=>requestAnimationFrame(()=>CO.classList.add('in')));
  setTimeout(()=>$('#coH').focus({preventScroll:true}),RM.matches?0:120);
}
function closeCo(){
  CO.classList.remove('in');
  $('#app').inert=false;$('#island').inert=false;
  setTimeout(()=>{CO.hidden=true;NUM.value='';EXP.value='';CVC.value='';},RM.matches?0:360);
  if(coLast&&document.contains(coLast))coLast.focus({preventScroll:true});
}
function clearErr(){$$('.cin.bad',CO).forEach(x=>x.classList.remove('bad'));$('#coErr').textContent='';$('#coDecl').textContent='';}
function expOk(e){if(e.length<4)return false;const m=+e.slice(0,2),y=2000+ +e.slice(2);if(m<1||m>12)return false;const now=new Date(NOW);return y>now.getUTCFullYear()||(y===now.getUTCFullYear()&&m>=now.getUTCMonth()+1);}
NUM.addEventListener('input',()=>{const d=NUM.value.replace(/\D/g,'').slice(0,16);NUM.value=d.replace(/(\d{4})(?=\d)/g,'$1 ');$('#brands').classList.toggle('on',d.length>0);clearErr();});
EXP.addEventListener('input',()=>{let d=EXP.value.replace(/\D/g,'').slice(0,4);if(d.length===1&&+d>1)d='0'+d;EXP.value=d.length>2?d.slice(0,2)+' / '+d.slice(2):d;clearErr();});
CVC.addEventListener('input',()=>{CVC.value=CVC.value.replace(/\D/g,'').slice(0,4);clearErr();});
['coEm','coName','coZip'].forEach(id=>$('#'+id).addEventListener('input',clearErr));
$('.ctest').addEventListener('click',e=>{
  const b=e.target.closest('[data-tc]');if(!b||coBusy)return;
  const n=b.dataset.tc,y=String((new Date(NOW).getUTCFullYear()+3)%100).padStart(2,'0');
  NUM.value=n.replace(/(\d{4})(?=\d)/g,'$1 ');EXP.value='12 / '+y;CVC.value='123';$('#coZip').value='12345';
  if(!$('#coName').value.trim())$('#coName').value=who.name;
  if(!emailOk($('#coEm').value))$('#coEm').value=who.email;
  $('#brands').classList.add('on');clearErr();
});
PAY.addEventListener('click',()=>{
  if(coBusy)return;clearErr();
  const em=$('#coEm').value,n=NUM.value.replace(/\D/g,''),e=EXP.value.replace(/\D/g,''),c=CVC.value.replace(/\D/g,''),nm=$('#coName').value.trim(),z=$('#coZip').value.trim();
  let first=null;const mark=(el,msg)=>{el.classList.add('bad');if(!first)first={el,msg};};
  if(!emailOk(em))mark($('#coEm'),'Enter an email for your receipt.');
  if(n.length<16)mark(NUM,'Your card number is incomplete.');
  else if(!OK_CARDS.includes(n)&&n!==DECLINE)mark(NUM,'Use a test card: 4242 4242 4242 4242.');
  if(!expOk(e))mark(EXP,e.length<4?"Your card's expiry date is incomplete.":"Your card's expiry date isn't valid.");
  if(c.length<3)mark(CVC,"Your card's security code is incomplete.");
  if(!nm)mark($('#coName'),'Enter the name on the card.');
  if(!z)mark($('#coZip'),'Enter your ZIP code.');
  if(first){$('#coErr').textContent=first.msg;first.el.focus();return;}
  coBusy=true;PAY.setAttribute('aria-busy','true');PAY.innerHTML='<span class="spin" aria-hidden="true"></span><span>Processing…</span>';
  setTimeout(()=>{
    if(n===DECLINE){coBusy=false;payLabel();NUM.classList.add('bad');$('#coDecl').textContent='Your card was declined. That test card always declines. Try 4242 4242 4242 4242.';return;}
    PAY.classList.add('ok');PAY.innerHTML=`${use('check')}<span>Paid</span>`;
    const f=S.flow;
    S.paid[f]={amt:due(f),last4:n.slice(-4),at:nyNow(),code:'UP-'+rnd('ABCDEFGHJKMNPQRSTUVWXYZ23456789',4),member:'0001-'+rnd('0123456789',4)};
    S.seen[f]=false;S.fu[f]=0;
    setTimeout(()=>{closeCo();coBusy=false;S.at[f]=FLOWS[f].steps.indexOf('booked');render();say(f==='racing'?'Paid. Welcome to UPLIFT Racing.':"Paid. You're booked.");},RM.matches?300:950);
  },RM.matches?400:1500);
});
$('#coBack').addEventListener('click',()=>{if(!coBusy)closeCo();});
CO.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!coBusy){e.preventDefault();closeCo();return;}
  if(e.key!=='Tab')return;
  const f=$$('button:not([disabled]),input,select',CO).filter(x=>x.offsetParent!==null);
  if(!f.length)return;
  const a=f[0],z=f[f.length-1];
  if(e.shiftKey&&(document.activeElement===a||document.activeElement===$('#coH'))){e.preventDefault();z.focus();}
  else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus();}
});

/* ---------- small things ---------- */
let tT=0;
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(tT);tT=setTimeout(()=>t.classList.remove('show'),2600);}
function say(m){const l=$('#live');l.textContent='';setTimeout(()=>{l.textContent=m;},40);}
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||!CO.hidden)return;
  if(LA.classList.contains('open')){launcher(false);$('#apps').focus();}
  else if(CELL.classList.contains('open')){cell(false);$('#bub').focus();}
  else closeMsg();
});
addEventListener('resize',()=>fit());
const fromHash=()=>{const h=location.hash.slice(1).toLowerCase();return FLOWS[h]?h:null;};
addEventListener('hashchange',()=>{const h=fromHash();if(h&&h!==S.flow){S.flow=h;render();}});
S.flow=fromHash()||'tattoo';
render();
})();
