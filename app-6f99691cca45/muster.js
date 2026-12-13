// The editor owns a draft until Apply. Class order is the simulation's kind index.
export const classes=['Sword & shield','Greatsword','Spear','Axe','Mace & shield'];
export const factions=['Iron Host','Ash Shrine'];
export const budget=10000;
export const limit=budget-1;
const tabOrder=[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,22,21];
export const total=a=>a.reduce((n,v)=>n+v,0);
export const preset=n=>[Array(5).fill(n/5),Array(5).fill(n/5)];
const clamp=(v,lo=0,hi=limit)=>Math.max(lo,Math.min(hi,v));
const storageKey='chatgpt-astra-6-3-battle-sim.armies.v1';
export function valid(teams){
  return Array.isArray(teams)&&teams.length===2&&Array.from(teams).every(a=>Array.isArray(a)&&a.length===5&&
    Array.from(a).every(n=>Number.isInteger(n)&&n>=0&&n<=limit)&&total(a)>0&&total(a)<=limit)&&total(teams.map(total))<=budget;
}
export function saved(){
  try{
    const roster=JSON.parse(localStorage.getItem(storageKey));
    if(valid(roster))return roster;
  }catch{}
  return preset(300);
}
export function save(teams){
  if(valid(teams))try{localStorage.setItem(storageKey,JSON.stringify(teams));}catch{}
}

// Largest remainders preserve the exact head count even for tiny armies.
export function distribute(weights,n){
  const sum=total(weights);
  const exact=weights.map(v=>sum?v*n/sum:n/weights.length);
  const counts=exact.map(Math.floor);
  const remainder=i=>sum?(weights[i]*n)%sum:0;
  const order=counts.map((v,i)=>i).sort((a,b)=>remainder(b)-remainder(a));
  for(let j=0,left=n-total(counts);j<left;j++)counts[order[j]]++;
  return counts;
}
export function rowValue(a,row){return row===0?total(a):a[row-1];}
export function assign(a,row,value,lock=false,history=[]){
  value=clamp(Math.round(value));
  if(row===0)return distribute(a,value);
  const index=row-1,out=a.slice();
  if(!lock){out[index]=value;return out;}
  // Redistribute the remaining seats, preserving previously edited counts
  // whenever possible. Release the oldest edit first if all rows are set.
  const n=total(a);
  out[index]=Math.min(n,value);
  const keep=history.filter(k=>k!==index);
  const remaining=n-out[index];
  while(keep.length&&(keep.length>=4 || total(keep.map(i=>a[i]))>remaining))keep.shift();
  const rest=[0,1,2,3,4].filter(i=>i!==index&&!keep.includes(i));
  const share=distribute(rest.map(i=>a[i]),remaining-total(keep.map(i=>a[i])));
  rest.forEach((i,j)=>out[i]=share[j]);
  return out;
}

export class Muster{
  constructor(rosters){
    this.teams=rosters.map(a=>a.slice());
    this.lock=[false,false];
    this.history=[[],[]];
    this.focus=0;
    this.hover='';
    this.boxes=[];
    this.typing=null;
    this.drag=null;
    this.repeat=null;
  }
  amount(id){return rowValue(this.teams[id%2],Math.floor(id/2));}
  remember(id){
    const t=id%2,k=Math.floor(id/2)-1;
    this.history[t]=k<0?[]:[...this.history[t].filter(j=>j!==k),k].slice(-4);
  }
  set(id,value,source){
    const t=id%2,row=Math.floor(id/2);
    this.teams[t]=assign(source||this.teams[t],row,value,this.lock[t],this.history[t]);
    if(row===0&&!total(this.teams[t]))this.lock[t]=false;
  }
  commit(cancel=false){
    if(!this.typing)return;
    const {id,base,lock,buffer}=this.typing;
    if(cancel||!buffer.length){
      this.teams[id%2]=base;this.lock[id%2]=lock;
    }else this.remember(id);
    this.typing=null;
  }
  change(id,amount){
    this.commit();this.focus=id;
    this.set(id,this.amount(id)+amount);
    this.remember(id);
  }
  reset(n){
    this.teams=preset(n);
    this.lock=[false,false];
    this.history=[[],[]];
    this.focus=0;
  }
  action(id){
    this.commit();
    if(id<12){this.focus=id;return;}
    if(id===18)return 'cancel';
    if(id===19||id===20||id===22){this.reset(id===19?300:id===20?450:5000);return;}
    if(id===21)return valid(this.teams)?'apply':undefined;
    const t=id%2,n=total(this.teams[t]);
    if(id<14){
      if(n&&n<=limit)this.lock[t]=!this.lock[t];
    }else if(id<16){
      this.teams[t]=distribute([1,1,1,1,1],clamp(n||300));
    }else{
      this.lock[t]=false;this.teams[t]=Array(5).fill(0);
    }
    this.focus=t;this.history[t]=[];
  }
  get issue(){
    for(let t=0;t<2;t++){
      const n=total(this.teams[t]);
      if(!n)return 'Add at least one soldier to the '+factions[t]+'.';

    }
    const excess=total(this.teams.map(total))-budget;
    if(excess>0)return 'Over the 10,000 limit by '+excess.toLocaleString('en-US')+'. Reduce a class count or an army size.';
    return '';
  }
  key(e){
    const {key,shiftKey}=e;
    if(key==='Escape'){
      if(this.typing){this.commit(true);return;}
      return 'cancel';
    }
    if(key==='Enter'||key===' '){
      if(this.typing){this.commit();return;}
      return this.action(this.focus>=12?this.focus:21);
    }
    const id=this.focus;
    if((/^[0-9]$/.test(key)||key==='Backspace'||key==='Delete')&&id<12){
      const t=id%2;
      const input=this.typing??={id,base:this.teams[t].slice(),lock:this.lock[t],buffer:''};
      if(key==='Backspace')input.buffer=input.buffer.slice(0,-1);
      else if(key==='Delete')input.buffer='';
      else if(input.buffer.length<4)input.buffer+=key;
      if(id>=2&&input.lock&&Number(input.buffer)>total(input.base))input.buffer=String(total(input.base));
      this.lock[t]=input.lock;
      this.set(id,Number(input.buffer),input.base);
      return;
    }
    if(key==='Tab'){
      this.commit();this.focus=tabOrder[(tabOrder.indexOf(id)+(shiftKey?22:1))%23];return;
    }
    if(key==='ArrowDown'||key==='ArrowUp'){
      this.commit();
      const d=key==='ArrowDown'?2:-2;
      this.focus=id<12?(id+12+d)%12:(id+23+d)%23;return;
    }
    if(key==='ArrowLeft'||key==='ArrowRight'||key==='-'||key==='+'){
      const sign=key==='-'||key==='ArrowLeft'?-1:1;
      if(id<12)this.change(id,sign*(shiftKey?10:1));
      else this.focus=tabOrder[12+(tabOrder.indexOf(id)-12+11+sign)%11];
    }
  }
  hit(x,y){
    x=x/this.scale-this.cx;y=y/this.scale-this.cy;
    return this.boxes.find(p=>Math.abs(x-p.x)<=p.w/2&&Math.abs(y-p.y)<=p.h/2);
  }
  slider(x){
    const {p,source,max}=this.drag;
    const t=clamp((x/this.scale-this.cx-p.x)/p.span+.5,0,1);
    this.lock[p.id%2]=this.drag.lock;
    this.set(p.id,Math.round(t*max),source);
  }
  move(x,y){
    const p=this.hit(x,y);
    this.hover=p?.key||'';
    if(this.drag)this.slider(x);
    return p?.type==='number'?'text':p||this.drag?'pointer':'default';
  }
  down(x,y,shift){
    const p=this.hit(x,y);
    this.commit();
    if(!p)return;
    const {id,type}=p;
    this.focus=id;
    if(type==='button')return this.action(id);
    if(type==='track'){
      const t=id%2,source=this.teams[t].slice();
      this.drag={p,source,lock:this.lock[t],max:id>=2&&this.lock[t]?total(source):limit};
      this.slider(x);
    }else if(type==='step'){
      const by=p.sign*(shift?10:1);
      this.change(id,by);
      this.repeat={id,by,since:performance.now(),next:performance.now()+350};
    }
  }
  up(){
    if(this.drag)this.remember(this.drag.p.id);
    this.drag=null;this.repeat=null;
  }
  update(){
    const r=this.repeat;
    if(r&&performance.now()>=r.next){
      this.change(r.id,r.by);
      r.next=performance.now()+(performance.now()-r.since>1100?39:85);
    }
  }
}
