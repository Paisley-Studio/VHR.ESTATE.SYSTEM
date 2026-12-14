// Financial logic, no DOM. Sign: positive = owed by resident, negative = credit.
const Calc={
 months(cut){return Math.min(12,new Date(cut).getMonth()+1)},
 due(court,cut){return Math.round(court.contribution*this.months(cut)/12)},
 paid(d,rid,cut){return d.txns.filter(t=>t.resident==rid&&t.status=='approved'&&t.date<=cut).reduce((s,t)=>s+t.credit,0)},
 // closing owed = opening (net of prior periods) + assessments due - allocated payments
 closing(d,r,cut){const c=d.courts.find(x=>x.id==r.court);return r.opening+this.due(c,cut)-this.paid(d,r.id,cut)},
 bank(d,cid,cut){const c=d.courts.find(x=>x.id==cid),ok=d.txns.filter(t=>t.court==cid&&t.date<=cut&&['approved','excluded'].includes(t.status));
  const cr=ok.reduce((s,t)=>s+t.credit,0),db=ok.reduce((s,t)=>s+t.debit,0);
  const pend=d.txns.filter(t=>t.court==cid&&t.date<=cut&&t.status=='pending');
  return{opening:c.bankOpening,credits:cr,debits:db,closing:c.bankOpening+cr-db,unresolved:pend.length,unresolvedAmt:pend.reduce((s,t)=>s+t.credit-t.debit,0)}},
 suggest(d,t){if(!t.credit)return{status:'excluded',reason:'Debit, not a resident payment'};
  if(/INTEREST|CHARGE|REVERSAL/i.test(t.desc))return{status:'excluded',reason:'Non-contribution credit'};
  const rs=d.res.filter(r=>r.court==t.court&&r.active),txt=(t.desc+' '+t.ref).toUpperCase();
  const m=rs.filter(r=>txt.includes(r.name.toUpperCase())||txt.includes(r.phone)||new RegExp('\\b'+r.unit+'\\b').test(txt));
  if(m.length==1)return{status:'pending',resident:m[0].id,reason:'Matched name/phone/unit in description'};
  if(m.length>1)return{status:'pending',reason:'Ambiguous: '+m.length+' possible residents'};
  return{status:'pending',reason:'No match, manual review'}},
 key(t){return[t.court,t.date,t.desc,t.debit,t.credit,t.ref].join('|')},
 fmt(n){const s=Math.abs(n).toLocaleString('en-KE');return n<0?'('+s+')':s}};
