import {classes,factions,total,limit,budget} from './muster.js';

const ivory='#ffedc9', gold='#deb274', dim='#c1ad91', ruleColor='#ac815348';
const markings=[
 'M0 -14 L11 -10 L10 2 Q9 8 0 14 Q-9 8 -10 2 L-11 -10 Z M0 -10 L0 10 M-7 -7 L7 -7',
 'M0 -15 L3 -10 L2 6 L-2 6 L-3 -10 Z M-8 5 L0 7 L8 5 M0 7 L0 13 M-2 14 L2 14',
 'M0 -15 L5 -4 L0 0 L-5 -4 Z M0 -10 V15 M-3 2 H3 M-2 5 H2',
 'M-3 -12 H3 L8 12 L5 14 Z M2 -9 Q7 -8 10 -13 Q15 -6 12 0 Q8 -4 4 -4 M-2 -9 Q-7 -8 -10 -13 Q-13 -6 -10 1 Q-7 -3 -1 -4',
 'M-7 -10 L0 -15 L7 -10 L5 -3 L0 0 L-5 -3 Z M-2 -12 V-3 M2 -12 V-3 M0 0 V13 M-2 14 H2 M-3 3 H3'
].map(path=>new Path2D(path));

function banner(g,x,y,side){
  g.save();g.translate(x,y);
  const grad=g.createLinearGradient(-20,0,22,0);
  grad.addColorStop(0,side?'#805720':'#692922');
  grad.addColorStop(.42,side?'#bd8438':'#a2402f');
  grad.addColorStop(1,side?'#634018':'#491a17');
  g.fillStyle=grad;g.lineWidth=1.2;g.strokeStyle='#bb9053';
  g.beginPath();g.moveTo(-19,-26);g.lineTo(19,-26);g.lineTo(18,15);
  g.lineTo(0,28);g.lineTo(-18,16);g.closePath();g.fill();g.stroke();
  g.lineWidth=2;g.strokeStyle='#f3d49a';
  const symbol=side?'M0 16 Q-6 4 -12 1 Q-11 -10 0 -19 Q11 -10 12 1 Q6 4 0 16 M0 -19 L0 11 M-8 -6 L0 -1 L8 -6 M-11 0 L0 6 L11 0':
    'M0 -16 L12 -11 L10 5 L0 14 L-10 5 L-12 -11 Z M-6 -8 L0 -4 L6 -8 M-6 -2 L0 2 L6 -2 M0 2 L0 10';
  g.stroke(new Path2D(symbol));
  g.restore();
}

export function drawMuster(edit,{g,W,H,k,canvas,text,line,gem,colors}){
  edit.scale=k*innerWidth/canvas.width;
  edit.cx=W/2;edit.cy=H/2-395;
  const boxes=edit.boxes=[];
  function box(id,type,x,y,w,h,sign=0){
    const key=id+'-'+type+'-'+sign;
    boxes.push({id,type,x,y,w,h,key,sign,span:w-14});
    return key===edit.hover;
  }
  function rect(x,y,w,h,fill,stroke){
    g.fillStyle=fill;g.fillRect(x-w/2,y-h/2,w,h);
    if(stroke){g.lineWidth=1;g.strokeStyle=stroke;g.strokeRect(x-w/2,y-h/2,w,h);}
  }
  g.save();g.fillStyle='#100b0a66';g.fillRect(0,0,W,H);
  g.translate(edit.cx,edit.cy);
  const background=g.createLinearGradient(-470,0,474,755);
  background.addColorStop(0,'#231513ef');background.addColorStop(.52,'#100f10ed');background.addColorStop(1,'#251c11f2');
  g.shadowColor='#100c09cf';g.shadowBlur=42;
  rect(0,395,990,735,background,'#9e754a');g.shadowBlur=0;
  rect(0,395,978,723,'#0000','#a285504c');
  for(const x of [-488,488])for(const y of [34,756])gem(x,y,4.1,gold);
  text('ARMY CUSTOMIZER',0,83,34,ivory,4.1);
  for(const d of [-1,1]){line(230*d,82,425*d,82,'#af874b80');gem(222*d,82,3,gold);}
  const sums=edit.teams.map(total),combined=total(sums);
  text('vs',0,151,19,dim,2);
  gem(0,150,26,'#a57c47a1',false);
  function meter(t,row,y){
    const id=row*2+t,side=t?1:-1,x=side*207;
    const selected=edit.focus===id;
    const val=edit.amount(id),ink=colors[t],bad=!row&&(val===0||combined>budget);
    const max=row&&edit.lock[t]?sums[t]:limit;
    const cx=side*368;
    const onTrack=box(id,'track',cx,y,178,39);
    const v=Math.min(1,val/Math.max(1,max));
    const dx=cx-82+v*164;
    rect(cx,y,164,6,'#080705','#6e5441');
    rect(cx-82+v*82,y,164*v,4,bad?'#ff704d':ink);
    for(let j=1;j<4;j++)line(cx-82+41*j,y-4,cx-82+41*j,y+4,'#c5a16b60');
    gem(dx,y,onTrack?9:7,'#271811');
    gem(dx,y,onTrack?7.4:5.8,selected||onTrack?ivory:gold);
    const hover=box(id,'number',x,y,76,40);
    const editing=edit.typing?.id===id;
    rect(x,y,73,38,selected?'#8b532633':'#0606046b',bad?'#d5674a':selected||hover?gold:'#96724966');
    const label=editing?edit.typing.buffer:String(val);
    text(label,x,y+1,label.length>4?18:row?23:25,bad?'#ff9074':val||selected?ivory:'#a39988',.7);
    if(editing&&performance.now()%970<540){
      const at=x+g.measureText(label).width/2+3;line(at,y-12,at,y+12,gold,1.5);
    }
    for(const d of [-1,1]){
      const u=x+55*d,on=box(id,'step',u,y,33,41,d);
      if(on)rect(u,y,29,34,'#bc885839','#b1864d');
      const c=on?ivory:gold;
      line(u-7,y,u+7,y,c,1.8);
      if(d>0)line(u,y-7,u,y+7,c,1.8);
    }
  }
  function action(id,x,y,w,label,primary=false,disabled=false){
    const big=id>=18;
    const active=box(id,'button',x,y,w,big?50:32)||edit.focus===id;
    if(big||active){
      const bg=primary&&!disabled?(active?'#986334':'#794c25'):active?'#6c492c63':'#0c09094d';
      rect(x,y,w-4,big?46:30,bg,active?ivory:primary?gold:'#846446a0');
    }
    text(label,x,y+1,big?18:15,disabled?'#8c8174':active||primary?ivory:dim,big?.9:.38);
  }
  for(let t=0;t<2;t++){
    const x=t?293:-293;
    const glow=g.createLinearGradient(x-170,0,x+170,0);
    glow.addColorStop(0,'#0000');glow.addColorStop(.5,t?'#d0922c26':'#c83f282d');glow.addColorStop(1,'#0000');
    rect(x,150,340,66,glow);
    banner(g,x-106,150,t);
    text(factions[t].toUpperCase(),x+25,151,24,ivory,2.3);
    meter(t,0,219);
    action(12+t,x-107,265,118,edit.lock[t]?'Unlock total':'Lock total',edit.lock[t],sums[t]===0||sums[t]>limit);
    action(14+t,x+19,265,107,'Even split');
    action(16+t,x+127,265,82,'Clear');
    line(x-40,257,x-40,274,'#a0814e70');line(x+80,257,x+80,274,'#a0814e70');
  }
  text('Army size',0,215,22,ivory,.9);text(combined.toLocaleString('en-US')+' / 10,000 TOTAL',0,246,13,combined>budget?'#ff9678':gold,1.05);
  line(-451,296,451,296,'#af8959a8');gem(0,296,4,gold);
  for(let i=0;i<5;i++){
    const y=329+57*i;
    if(Math.floor(edit.focus/2)===i+1)rect(0,y,912,52,'#ffda8708');
    for(let t=0;t<2;t++)meter(t,i+1,y);
    g.save();g.translate(-91,y);g.lineJoin='round';g.lineWidth=1.35;g.strokeStyle=gold;g.stroke(markings[i]);g.restore();
    text(classes[i],-64,y+1,19.6,ivory,.2,'left');
    if(i<4)line(-452,y+28.5,452,y+28.5,ruleColor);
  }
  line(-451,592,451,592,'#af8959a8');gem(0,592,4,gold);
  const status=edit.issue;
  let note='Class counts add up to the army size. Editing the size scales the mix.';
  if(edit.lock[0]||edit.lock[1]){
    const who=edit.lock[0]&&edit.lock[1]?'Both totals are':factions[+edit.lock[1]]+' total is';
    note=who+' locked. Changing a class redistributes the remaining soldiers.';
  }
  text(status||note,0,620,17,status?'#ff9678':ivory,.46);
  text('Click a number to type   ·   Drag a slider   ·   Hold Shift for steps of 10',0,648,14.6,dim,.5);
  action(18,-390,701,134,'Cancel');
  action(19,-218,701,139,'300 vs 300');
  action(20,-68,701,139,'450 vs 450');
  action(22,99,701,173,'5,000 vs 5,000');
  action(21,336,701,221,'Apply armies',true,!!status);
  g.restore();
}
