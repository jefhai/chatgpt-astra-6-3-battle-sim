import {ground,cameraObstructed} from './grounds.js';
// One shared timeline for the visible ranks and the audible ones.
// Creating this plan is O(survivors). Playback needs at most sixteen sources.
const takes=12;
export const callBank=[
  ...Array.from({length:takes},(_,i)=>'victor'+i),
  ...Array.from({length:4},(_,i)=>'ranks'+i)
];
const sat=x=>Math.max(0,Math.min(1,x));
const smooth=x=>sat(x)**2*(3-2*sat(x));
const fade=(n,a,b)=>smooth(Math.log(n/a)/Math.log(b/a));
function random(i){
  let x=Math.imul(i+763,0x45d9f3b);
  x=Math.imul(x^(x>>>16),0x45d9f3b);
  return ((x^(x>>>16))>>>0)/4294967296;
}
export const callAt=.50;
export const callPeriod=3;
const startTime=(group,v)=>callAt+.24*(group/15-.5)+.026*(v-.5);
const beat=(age,start)=>((age-start+.18)%callPeriod)-.18;
export function beginVictory(s,cam,context){
  const team=s[2]-2;
  const first=team?s[15]:0,end=team?s[0]:s[15];
  const [x,y,z]=cam.eye;
  let cx=0,cy=0,cz=0,n=0;
  const closest=[],members=new Array(s[0]);
  for(let i=first;i<end;i++){
    const k=16+32*i;
    if(s[k+4]<=0||s[k+16]!==team)continue;
    const px=s[k],py=s[k+1],pz=s[k+2]+118+ground(px,py);
    cx+=px;cy+=py;cz+=pz;n++;
    const distance=i===s[6]?0:Math.hypot(px-x,py-y,pz-z);
    const v=random(3*i+101*team),lag=random(3*i+1);
    // Sixteen stable timing groups also let the distant ranks share poses.
    const group=Math.floor(lag*16);
    const member=members[i]={i,px,py,pz,distance,group,variant:v,
      heading:s[k+3],base:ground(px,py),start:startTime(group,v),time:0};
    if(closest.length===takes&&closest[takes-1].distance<=distance)continue;
    let j=closest.length;
    while(j&&closest[j-1].distance>distance)j--;
    closest.splice(j,0,member);
    if(closest.length>takes)closest.pop();
  }
  const now=context?.currentTime||0;
  const plan={team,n,members,age:0,at:now,last:now,voices:[],movie:true,player:s[6]};
  plan.groups=Array.from({length:16},(_,g)=>{
    const variant=(g*.61803399)%1;
    return {variant,start:startTime(g,variant),time:0};
  });
  if(!n)return plan;
  const center={px:cx/n,py:cy/n,pz:cz/n,i:-1};
  // Crossfade in power. Twelve men can still be heard distinctly, while
  // thousands share independent, increasingly diffuse stereo recordings.
  const layers=[fade(n,7,32),fade(n,20,116),fade(n,74,450),fade(n,255,2400)];
  const crowd=layers[0]*.49+layers[1]*.24+layers[2]*.14+layers[3]*.09;
  const power=layers.reduce((a,b)=>a+b,0);
  const volume=.68+.27*fade(n,1,42)+.22*fade(n,42,4000);
  const focus=closest.map((m,i)=>(i===0?1.12:1)/(1+m.distance/2060));
  const norm=Math.hypot(...focus);
  // A permutation gives each nearby soldier a distinct take, even for a pair.
  const offset=(closest[0].i+team*5+Math.floor(s[1]*10))%takes;
  for(let j=0;j<closest.length;j++){
    const member=closest[j],rate=.972+.056*random(41+member.i*31);
    const gain=volume*Math.sqrt(1-crowd)*focus[j]/norm;
    plan.voices.push({key:'victor'+((offset+5*j)%takes),gain,member,
      rate,start:member.start,spread:1,group:false});
  }
  for(let j=0;j<layers.length;j++)if(layers[j]>0){
    // The beds include distance scatter. Align the first catch of breath
    // with the close voices, then let the rear ranks arrive a little later.
    plan.voices.push({key:'ranks'+j,member:center,start:callAt-.102+j*.032,
      gain:volume*Math.sqrt(crowd*layers[j]/power),rate:[1.017,.982,1.008,.966][j],
      spread:.55-.085*j,group:true});
  }
  return plan;
}
export function advanceVictory(plan,dt,context){
  if(!plan)return;
  // The audio clock stops on pause. It remains authoritative even when a
  // crowded battlefield renders slowly or the last hit was in slow motion.
  const now=context?.currentTime;
  const elapsed=now-plan.last;
  plan.age+=context?.state==='running'&&elapsed>=0?elapsed:dt;
  plan.last=now;
}
function sampleGesture(plan,m){
  if(!m)return null;
  m.time=beat(plan.age,m.start);
  return m.time<-.18||m.time>=2.67?null:m;
}
export function salute(plan,i){return sampleGesture(plan,plan?.members[i]);}
export function groupSalute(plan,g){return sampleGesture(plan,plan?.groups[g]);}
export function placeVoice(v,cam,self){
  const m=v.member,local=self>=0&&m.i===self;
  const x=m.px-cam.eye[0],y=m.py-cam.eye[1],z=m.pz-cam.eye[2];
  const d=local?0:Math.hypot(x,y,z);
  const side=(x*Math.cos(cam.yaw)-y*Math.sin(cam.yaw))/Math.max(72,d);
  return {pan:local?0:side*.86*v.spread,
    gain:v.gain*(.59+.41/Math.sqrt(1+(d/1500)**2)),
    cutoff:Math.max(2500,(v.group?8300:13800)/(1+d/2850))};
}

// The winning formation stops moving. Bin it once so scouting a camera path
// never requires a per-frame search through thousands of characters.
const cellSize=340;
const tile=(x,y)=>Math.floor(x/cellSize)+64*Math.floor(y/cellSize);
function cast(plan){
  const players=plan.members.filter(Boolean),tiles=new Map();
  for(const m of players){
    const cell=tile(m.px,m.py);
    if(!tiles.has(cell))tiles.set(cell,[]);
    tiles.get(cell).push(m);
  }
  const groups=[...tiles.values()].sort((a,b)=>b.length-a.length);
  return {players,tiles,groups,previous:-1,lastHeading:null};
}

// Three-second shots cut as the hands come down. Change the arc direction
// each lap so even a single survivor gets different coverage.
function frame(shot,t){
  const {hero,angle,arc,from,to,low,high,look,fov,occluded}=shot;
  const u=.64*t+.36*smooth(t);
  const r=from+(to-from)*u, a=angle+arc*(u-.5);
  const h=low+(high-low)*u;
  const eye=[hero.px+Math.sin(a)*r,hero.py+Math.cos(a)*r,hero.base+h];
  return {eye,yaw:a+Math.PI,pitch:Math.atan2(look-h,r),fov,cinematic:true,focus:hero.i,occluded};
}

function compose(hero,kind,angle,direction,size){
  const spread=.46+.54*fade(size,1,80);
  const shots=[
    // Front three-quarter push, lateral sweep, portrait, rising wide shot.
    [.67,471,372,126,87,127,47],
    [-.85,886*spread,765*spread,238*spread,106,113,53],
    [.55,252,292,77,121,137,43],
    [-.66,660*spread,1500*spread,341*spread,956*spread,96,50]
  ];
  const [arc,from,to,low,high,look,fov]=shots[kind];
  return {hero,angle,arc:arc*direction,from,to,low,high,look,fov,occluded:new Set()};
}

function scout(shot,tiles){
  const {hero,occluded}=shot;
  let cost=0;
  // Check the sweep and the sightline to the soldier at regular intervals.
  // A small foreground exclusion stays fixed for the entire cut.
  for(let sample=0;sample<=8;sample++){
    const {eye}=frame(shot,sample/8);
    if(Math.abs(eye[0])>3990||Math.abs(eye[1])>3380)return Infinity;
    const dx=eye[0]-hero.px,dy=eye[1]-hero.py;
    const distance=Math.hypot(dx,dy);
    const steps=Math.ceil(distance/31);
    for(let k=1;k<=steps;k++){
      const t=k/steps,x=hero.px+dx*t,y=hero.py+dy*t,z=hero.base+98+(eye[2]-hero.base-98)*t;
      if(cameraObstructed(x,y,z))return Infinity;
    }
    const left=Math.floor((Math.min(eye[0],hero.px)-85)/cellSize);
    const right=Math.floor((Math.max(eye[0],hero.px)+85)/cellSize);
    const bottom=Math.floor((Math.min(eye[1],hero.py)-85)/cellSize);
    const top=Math.floor((Math.max(eye[1],hero.py)+85)/cellSize);
    for(let cy=bottom;cy<=top;cy++)for(let cx=left;cx<=right;cx++){
      const neighbors=tiles.get(cx+64*cy);
      if(!neighbors)continue;
      for(const m of neighbors){
        if(m===hero||occluded.has(m.i))continue;
        const x=m.px-hero.px,y=m.py-hero.py;
        const along=(x*dx+y*dy)/distance;
        if(along<29||along>distance+52)continue;
        const side=Math.abs(x*dy-y*dx)/distance;
        const near=along/distance;
        if(side>32+53*near)continue;
        const z=hero.base+110+near*(eye[2]-hero.base-110);
        if(z>m.base+224)continue;
        if(z<m.base+163&&side<31+36*near){
          occluded.add(m.i);
          cost+=1+near;
        }else cost+=.008;
      }
    }
  }
  return cost;
}

function nextShot(plan,index){
  const pool=plan.cast??=cast(plan);
  const {players,groups,tiles}=pool;
  const kind=index%4,direction=Math.floor(index/4)%2?-1:1;
  const offset=[-.20,.53,-.46,.70][kind]*direction;
  let result,score=Infinity;
  const candidates=new Set();
  if(kind===0&&plan.members[plan.player])candidates.add(plan.members[plan.player]);
  for(let j=0;j<12;j++){
    const group=groups[(index*3+j)%Math.min(12,groups.length)];
    candidates.add(group[Math.floor(random(index*137+j)*group.length)]);
    if(j%2===0)candidates.add(players[Math.floor(random(index*11+j+537)*players.length)]);
  }
  for(const m of candidates){
    const penalty=(m.i===pool.previous&&plan.n>1?2:0)+(m.i===plan.player&&kind===0?-.8:0);
    for(const yaw of [0,-.72,.81,-1.55,1.65,Math.PI]){
      const angle=m.heading+offset+yaw;
      const repeat=pool.lastHeading!==null&&Math.cos(angle-pool.lastHeading)>.9?.85:0;
      const base=penalty+Math.abs(yaw)*.49+repeat;
      if(base>=score)continue;
      const shot=compose(m,kind,angle,direction,plan.n);
      const cost=base+scout(shot,tiles);
      if(cost<score){score=cost;result=shot;}
    }
    if(score<=0)break;
  }
  // When a corner leaves no long track, take a steep, short orbit from
  // above. Try the inward angle first to stay inside the playable space.
  if(!result){
    for(const m of candidates){
      for(let j=0;j<12;j++){
        const shot=compose(m,kind,Math.atan2(-m.px,-m.py)+j*Math.PI/6,direction,plan.n);
        Object.assign(shot,{from:157,to:106,low:394,high:460,arc:.4,fov:51,look:82});
        if(Number.isFinite(scout(shot,tiles))){result=shot;break;}
      }
      if(result)break;
    }
  }
  if(!result){
    const hero=players[0];
    result={hero,arc:.56,from:12,to:7,low:432,high:487,angle:hero.heading,look:92,fov:52,occluded:new Set()};
  }
  pool.previous=result.hero.i;pool.lastHeading=result.angle;
  result.index=index;
  return result;
}

export function victoryCamera(plan,beats=1){
  if(!plan?.movie||!plan.n)return null;
  const period=callPeriod*beats;
  const index=Math.floor(plan.age/period);
  if(plan.shot?.index!==index)plan.shot=nextShot(plan,index);
  return frame(plan.shot,plan.age/period-index);
}
