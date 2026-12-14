// Mock data layer. DEMO ONLY: localStorage is not secure storage.
const Store={key:'billz-demo-v1',
 seed(){const names=['Alpha Court','Baraka Gardens','Cedar Close','Delta Heights','Eden Park','Fern Valley','Grace Estate','Haven Court','Iris Lane','Jade Gardens','Kifaru Court','Lotus Close'];
  const courts=names.map((n,i)=>({id:'c'+i,name:n,address:'Demo Road '+(i+1)+', Nairobi (fictional)',contribution:i==0?24000:[18000,20000,24000,30000][i%4],bankOpening:i==0?150000:80000+i*5000,bank:'Demo Bank A/C ref '+(1000+i),year:2026,active:i!=11,cats:['Bank charges','Repairs and maintenance','Water bill','Septic exhaustion']}));
  const first=['Amina','Brian','Carol','David','Esther','Felix','Grace','Hassan','Irene','James'],last=['Mwangi','Otieno','Wanjiru','Kamau','Njeri','Odhiambo','Achieng','Kiptoo'];
  let res=[],k=0;courts.forEach((c,ci)=>{const cnt=ci==0?10:4;for(let u=1;u<=cnt;u++){k++;res.push({id:'r'+k,court:c.id,unit:(ci==0?'A':'H')+u,name:first[(k*3)%10]+' '+last[(k*5)%8],phone:'0700'+String(100000+k*37).slice(0,6),type:u%4==0?'tenant':'homeowner',opening:ci==0?[0,-24000,12000,0,6000,0,-6000,0,0,24000][u-1]:(u%3==0?6000:0),active:true})}});
  const T=[];let t=0;const tx=(c,d,desc,debit,credit,ref,o={})=>T.push(Object.assign({id:'t'+(++t),court:c,date:d,desc,debit,credit,ref,status:'pending',resident:null,cat:null},o));
  const ap=(u,d,amt,ref)=>{const r=res.find(x=>x.court=='c0'&&x.unit==u);tx('c0',d,'TRF FROM '+r.name.toUpperCase()+' SEC FEE '+u,0,amt,ref,{status:'approved',resident:r.id})};
  ap('A1','2026-01-10',24000,'FT26010001');ap('A3','2026-01-15',12000,'FT26010002');ap('A3','2026-03-02',12000,'FT26030003');ap('A4','2026-02-05',24000,'FT26020004');ap('A5','2026-02-20',6000,'FT26020005');ap('A7','2026-03-01',24000,'FT26030006');ap('A8','2026-03-10',10000,'FT26030007');ap('A9','2026-02-11',24000,'FT26020008');
  tx('c0','2026-01-31','MONTHLY ACCOUNT CHARGES',500,0,'CHG0126',{status:'approved',cat:'Bank charges'});
  tx('c0','2026-02-12','GATE REPAIR - FUNDI',18000,0,'CHQ0212',{status:'approved',cat:'Repairs and maintenance'});
  tx('c0','2026-03-05','WATER BILL',7200,0,'WB0305',{status:'approved',cat:'Water bill'});
  tx('c0','2026-03-12','TRF FROM A2 RESIDENT',0,24000,'FT26030009',{status:'pending'});
  tx('c0','2026-03-14','MPESA DEPOSIT 0700100000',0,15000,'FT26030010',{status:'pending'});
  tx('c0','2026-03-15','INTEREST CREDIT',0,120,'INT0315',{status:'pending'});
  return{courts,res,txns:T,imports:[],audit:[{ts:new Date().toISOString(),who:'system',act:'Demo data seeded'}],rules:[{court:'c0',note:'Standard annual assessment',start:'2026-01-01',end:'2026-12-31'}],settings:{org:'BILLZ CHECK (DEMO)',contact:'info@example.invalid',cutoff:'2026-03-31',notice:'Placeholder policy text for demonstration only. Not legal advice. Balances are subject to reconciliation.'}}},
 load(){try{const d=JSON.parse(localStorage.getItem(this.key));if(d)return d}catch(e){}const d=this.seed();this.save(d);return d},
 save(d){localStorage.setItem(this.key,JSON.stringify(d))},reset(){localStorage.removeItem(this.key);return this.load()}};
