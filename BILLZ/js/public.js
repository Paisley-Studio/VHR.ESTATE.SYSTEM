const D=Store.load(),flow=document.getElementById('flow');let found=null,tries=0;
const mask=(s,keep=1)=>s.split(' ').map(w=>w.slice(0,keep)+'*'.repeat(Math.max(w.length-keep,1))).join(' ');
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function step1(err){const ex=D.res[0],c=D.courts.find(x=>x.id==ex.court);
 flow.innerHTML=`<p><b>Step 1 of 3: Find your court</b></p>${err?'<div class="msg err" role="alert">'+err+'</div>':''}
 <form id="f1"><label for="c">Court name</label><input id="c" list="cl" required autocomplete="off"><datalist id="cl">${D.courts.filter(x=>x.active).map(x=>'<option value="'+esc(x.name)+'">').join('')}</datalist>
 <label for="n">Resident or homeowner name</label><input id="n" required><label for="p">Registered phone number</label><input id="p" inputmode="tel" required><br><br><button class="btn red">Continue</button></form>
 <div class="msg warn">Demo: ${esc(c.name)}, ${esc(ex.name)}, ${ex.phone}. Unit ${ex.unit}, code 123456.</div>`;
 f1.onsubmit=e=>{e.preventDefault();const r=D.res.find(r=>{const c=D.courts.find(x=>x.id==r.court);return r.active&&c.name.toLowerCase()==document.getElementById('c').value.trim().toLowerCase()&&r.name.toLowerCase()==n.value.trim().toLowerCase()&&r.phone==p.value.replace(/\s/g,'')});
  if(!r)return step1('We could not find a matching record. Please check your details and try again.');found=r;step2()}}
function step2(err){const c=D.courts.find(x=>x.id==found.court);
 flow.innerHTML=`<p><b>Step 2 of 3: Verify access</b></p><div class="msg ok"><i class="fa-solid fa-circle-check"></i> Possible match: ${esc(mask(found.name))}, unit ${esc(found.unit[0]+'*'.repeat(found.unit.length-1))}, ${esc(c.name)}.</div>${err?'<div class="msg err" role="alert">'+err+'</div>':''}
 <form id="f2"><label for="u">House or unit number</label><input id="u" required><label for="o">Verification code</label><input id="o" inputmode="numeric" required>
 <p class="msg warn">Demonstration only: a house number is not a secure password. Production uses a one-time SMS code, rate limiting and short-lived sessions. The demo code is 123456.</p><button class="btn red">Open my report</button> <button type="button" class="btn ghost" onclick="step1()">Back</button></form>`;
 f2.onsubmit=e=>{e.preventDefault();if(++tries>5)return step2('Too many attempts. Please try later.');
  if(u.value.trim().toLowerCase()!=found.unit.toLowerCase()||o.value!='123456')return step2('Verification failed.');report()}}
function report(){const c=D.courts.find(x=>x.id==found.court),cut=D.settings.cutoff,tx=D.txns.filter(t=>t.resident==found.id&&t.status=='approved'&&t.date<=cut).sort((a,b)=>a.date<b.date?-1:1);
 const paid=Calc.paid(D,found.id,cut),cl=Calc.closing(D,found,cut);
 flow.innerHTML=`<p class="noprint"><b>Step 3 of 3: Your report</b></p><span class="demo">DEMO DATA</span><h2>${esc(c.name)}</h2><p>${esc(found.name)}, unit ${esc(found.unit)}<br>Financial year ${c.year}, up to ${cut}</p>
 <table><tr><td>Opening balance</td><td class="n">${Calc.fmt(found.opening)}</td></tr><tr><td>Contribution due to date</td><td class="n">${Calc.fmt(Calc.due(c,cut))}</td></tr><tr><td>Payments recorded</td><td class="n">${Calc.fmt(paid)}</td></tr><tr class="tot"><td>${cl>0?'Outstanding':'Credit'}</td><td class="n ${cl>0?'neg':''}">${Calc.fmt(Math.abs(cl))}</td></tr></table>
 <h3 style="margin-top:20px">Payments</h3><div class="tw"><table><tr><th>Date</th><th>Bank description</th><th>Ref</th><th class="n" style="text-align:right">Amount</th><th>Status</th></tr>${tx.map(t=>`<tr><td>${t.date}</td><td>${esc(t.desc)}</td><td>${esc(t.ref.slice(0,4)+'****')}</td><td class="n">${Calc.fmt(t.credit)}</td><td>Reconciled</td></tr>`).join('')||'<tr><td colspan=5>No payments recorded.</td></tr>'}</table></div>
 <p><small>Last updated: ${new Date().toLocaleString()}. Positive = owed, brackets = credit.</small></p><button class="btn noprint" onclick="print()"><i class="fa-solid fa-print"></i>Print / save PDF</button> <button class="btn ghost noprint" onclick="found=null;step1()">Close</button>`}
step1();
