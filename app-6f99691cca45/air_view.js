import {ground} from './grounds.js';

const {atan2,hypot,cos,sin,tan,atan,exp,PI,min,max}=Math;
const clamp=(v,a,b)=>max(a,min(b,v));
const lenses=[1,2,5,10],cycle=1.45;
const pad=n=>String(n).padStart(2,'0');

// A ground point stays in the middle of the screen as the virtual camera
// orbits. The lens changes magnification without moving that point.
export class AirView{
  constructor(sound){
    this.sound=sound;
    this.reset();
  }
  reset(){
    this.active=false;this.finished=false;this.clearInput();
    this.x=this.y=this.lens=this.time=this.next=0;
    this.magnification=1;this.blasts=[];this.shot=null;
    this.burst=-100;this.hit=-100;this.wheelAt=-1000;
    this.playing?.forEach(src=>src.stop());
    this.playing=new Set();
  }
  clearInput(){
    this.held=false;this.pinched=0;
  }
  enter(){
    this.clearInput();this.active=true;
  }
  leave(){
    this.clearInput();this.active=false;
  }
  change(delta=0){
    this.lens=delta?clamp(this.lens+delta,0,lenses.length-1):(this.lens+1)%lenses.length;
  }
  wheel(delta,at){
    if(at-this.wheelAt<125||!delta)return;
    this.change(-Math.sign(delta));this.wheelAt=at;
  }
  pinch(d){
    this.pinched-=d;
    if(Math.abs(this.pinched)>38){
      this.change(Math.sign(this.pinched));this.pinched=0;
    }
  }
  camera(clock){
    const a=this.time*.096-.55;
    // Move along a fixed ellipse outside the playable area. Panning should
    // pivot the view without moving the observer or flipping at the zenith.
    const eye=[5820*cos(a),5180*sin(a),8650+94*sin(a*2)];
    const dx=this.x-eye[0],dy=this.y-eye[1],dz=ground(this.x,this.y)-eye[2];
    const yaw=atan2(dx,dy),pitch=atan2(dz,hypot(dx,dy));
    const kick=clock-this.hit,fire=clock-this.burst;
    // Brief lens recoil and a small, damped bump. The chosen map point
    // never changes as a result of camera shake.
    const bump=.004*exp(-11*max(0,fire))+.007*exp(-8*max(0,kick));
    const fov=360/PI*atan(.254/this.magnification);
    return {eye,yaw:yaw+sin(59*clock)*bump/this.magnification,
      pitch:pitch+cos(47*clock)*bump/this.magnification,fov,thermal:true,focusHeight:eye[2]+dz};
  }
  pan(cam,dx,dy){
    if(!cam?.thermal)return;
    const c=cos(cam.yaw),s=sin(cam.yaw);
    const distance=hypot(this.x-cam.eye[0],this.y-cam.eye[1],ground(this.x,this.y)-cam.eye[2]);
    const units=2*tan(cam.fov*PI/360)*distance/Math.max(1,innerHeight);
    const along=dy/max(.48,-sin(cam.pitch));
    this.x=clamp(this.x+units*(c*dx-s*along),-4050,4050);
    this.y=clamp(this.y-units*(s*dx+c*along),-3450,3450);
  }
  fire(clock){
    if(!this.active||this.finished||clock<this.next||this.shot)return;
    this.next=clock+cycle;this.burst=clock;
    this.shot={x:this.x,y:this.y,at:clock+.24};
    this.cue(false);
  }
  advance(dt,clock,cam,right,forward,fast,sim,s){
    if(this.active){
      this.time+=dt;
      const pace=dt*innerHeight*(fast?1.2:.51);
      this.pan(cam,right*pace,-forward*pace);
      this.magnification+=(lenses[this.lens]-this.magnification)*(1-exp(-dt*14));
      if(this.held&&s[2]===1)this.fire(clock);
    }
    if(this.shot&&clock>=this.shot.at){
      const {x,y}=this.shot;
      this.shot=null;
      if(s[2]===1){
        sim.shock(x,y);
        this.hit=clock;
        this.blasts.push({x,y,z:ground(x,y),born:clock});
        this.cue(true);
      }
    }
    while(this.blasts.length>8||this.blasts.length&&clock-this.blasts[0].born>14)this.blasts.shift();
  }
  finish(clock){
    // Hold on the last impact while the bodies land, then roll the victory shot.
    this.finished=true;this.clearInput();this.shot=null;
    return this.active&&clock-this.hit<1.85;
  }
  cue(impact){
    const c=this.sound?.ctx;
    if(!c||this.sound.paused)return;
    // Original layered game foley, through the existing Impacts mixer bus.
    const key=impact?'boom':'crack';
    if(!this[key]){
      const b=c.createBuffer(1,Math.ceil(c.sampleRate*(impact?2.4:.58)),c.sampleRate);
      const out=b.getChannelData(0);
      let bass=0,mid=0,seed=153;
      for(let i=0;i<out.length;i++){
        const t=i/c.sampleRate;
        seed=(Math.imul(1664525,seed)+1013904223)>>>0;
        const noise=seed/2147483648-1;
        mid+=.23*(noise-mid);bass+=.017*(mid-bass);
        const snap=(noise*.27+mid*.71)*exp(-48*t);
        const body=impact?
          (sin(247*t+15*(1-exp(-28*t)))*.42+1.85*bass)*exp(-4.2*t)
          +(.57*mid+1.5*bass)*exp(-1.92*t)*(.79+.19*sin(33*t))
          +mid*.26*exp(-11*Math.abs(t-.21)):
          (.38*sin(521*t+12*(1-exp(-56*t)))+.52*mid)*exp(-12*t);
        out[i]=Math.tanh(1.3*(snap+body))*(1-exp(-1450*t));
      }
      this[key]=b;
    }
    const src=c.createBufferSource(),volume=c.createGain();
    src.buffer=this[key];src.playbackRate.value=.958+Math.random()*.084;
    volume.gain.value=impact?.88:.59;
    src.connect(volume).connect(this.sound.channels.combat);
    const playing=this.playing;
    playing.add(src);src.onended=()=>playing.delete(src);src.start();
  }
}

// Project new distress calls over the actual caller and recipient. The
// simulation, not the HUD, decides which nearby allies heard the message.
function signals(g,s,cam,w,h){
  const {eye,yaw,pitch,fov}=cam,c=cos(yaw),u=sin(yaw),a=cos(pitch),b=sin(pitch);
  const f=h*.5/tan(fov*PI/360);
  function point(i){
    const k=16+i*32,x=s[k]-eye[0],y=s[k+1]-eye[1],z=ground(s[k],s[k+1])+s[k+2]+138-eye[2];
    const r=x*u+y*c,depth=r*a+z*b;
    return [w*.5+f*(x*c-y*u)/depth,h*.5-f*(z*a-r*b)/depth];
  }
  g.lineWidth=1.15;
  let shown=0;
  for(let i=0,k=16;i<s[0]&&shown<60;i++,k+=32){
    const age=s[k+25],sender=s[k+27];
    if(s[k+26]!==9||age>=.78||sender<0||s[k+4]<=0)continue;
    const [x,y]=point(i);
    if(x<0||x>w||y<0||y>h)continue;
    const [l,t]=point(sender),p=min(1,age*3.1);
    g.strokeStyle=g.fillStyle=s[k+16]?'#ffdf8b':'#ff8f72';
    g.globalAlpha=(1-age/.78)*.9;
    g.beginPath();g.moveTo(l,t);g.lineTo(l+(x-l)*p,t+(y-t)*p);g.stroke();
    g.beginPath();g.arc(x,y,2+age*9,0,PI*2);g.stroke();
    shown++;
  }
  g.globalAlpha=1;
}

export function airHUD(canvas,game,s,cam,clock,touch,slow){
  const air=game.air,g=canvas.getContext('2d');
  const w=innerWidth,h=innerHeight,cx=w/2,cy=h/2;
  const panel=touch&&document.getElementById('touch-pad');
  const left=panel?panel.offsetLeft:0,top=panel?panel.offsetTop:0;
  const right=panel?left+panel.offsetWidth:w,base=panel?top+panel.offsetHeight:h;
  const compact=touch||w<940||h<520;
  const inset=compact?17:36,edge=left+inset,end=right-inset,feet=base-inset;
  const white='#f5fcfa',dim='#d6e3df',amber='#ffcb7e';
  const reload=clamp((air.next-clock)/cycle,0,1);
  const status=air.finished?'CEASE FIRE':air.shot?'IN FLIGHT':reload>0?'CYCLING':'READY';
  const size=clamp(min(w,h)*.018,12,16);
  const label=(t,x,y,sz=size,color=white,align='left')=>{
    g.textAlign=align;g.font='600 '+sz+'px Consolas,monospace';g.fillStyle=color;
    g.fillText(t,x,y);
  };
  function line(x,y,u,v,alpha=1,weight=1,color=white){
    g.strokeStyle=color;g.globalAlpha=alpha;g.lineWidth=weight;
    g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();g.globalAlpha=1;
  }
  g.save();g.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
  g.textBaseline='middle';g.letterSpacing='.65px';g.globalAlpha=1;g.shadowBlur=0;
  if(game.links)signals(g,s,cam,w,h);
  const shade=g.createRadialGradient(cx,cy,min(cx,cy)*.45,cx,cy,hypot(cx,cy));
  shade.addColorStop(0,'#050a0e00');shade.addColorStop(.72,'#050a0e25');shade.addColorStop(1,'#050a0e94');
  g.fillStyle=shade;g.fillRect(0,0,w,h);
  const r=clamp(min(w,h)*.042,15,39);
  g.shadowColor='#020706';g.shadowBlur=3;g.shadowOffsetY=1;
  g.fillStyle=white;g.fillRect(cx-1.4,cy-1.4,2.8,2.8);
  for(let i=0;i<4;i++){
    g.save();g.translate(cx,cy);g.rotate(i*PI/2);
    const arm=r*(1+.36*exp(-9*max(0,clock-air.burst)));
    line(6,0,arm*.72,0,1,1.4);
    line(arm+5,0,r*2.1,0,.8);
    line(r*1.72,-3,r*1.72,3,.84);
    g.lineWidth=1.5;g.strokeStyle=white;
    g.beginPath();g.arc(0,0,arm,.19,PI*.5-.19);g.stroke();
    g.restore();
  }
  if(reload>0){
    g.lineWidth=2.6;g.strokeStyle=amber;g.beginPath();
    g.arc(cx,cy,r+4,-PI/2,PI*(1.5-2*reload));g.stroke();
  }
  if(!game.hud){g.restore();return;}
  const tick=top+(compact?25:inset+7);
  if(!compact){
    for(const x of [edge,end])for(const y of [tick+45,feet-55]){
      line(x,y,x+(x<cx?28:-28),y,.7,1.5);
      line(x,y,x,y+(y<cy?28:-28),.7,1.5);
    }
    const clockLabel=pad(Math.floor(s[1]/60))+'\u2236'+pad(Math.floor(s[1]%60));
    label('AC-130   /   CANNON VIEW',edge,tick,size+1);
    label('IR   WHITE HOT     '+clockLabel,edge,tick+23,size-1,dim);
    label('IRON HOST   '+s[4]+'     /     '+s[5]+'   ASH SHRINE',cx,tick,size,white,'center');
    label('AMMO   ∞',end,feet-24,size+2,white,'right');
    label(status,end,feet,size,reload?amber:white,'right');
    label('MOUSE / WASD  Aim     CLICK / SPACE  Fire     WHEEL  Zoom     0  Exit',cx,feet,size-1,dim,'center');
    label('Z   LENS',edge,feet-24,size-1,dim);
    for(let i=0;i<4;i++)label(lenses[i]+'×',edge+41*i,feet,size,air.lens===i?white:'#a6afad');
    line(edge+41*air.lens,feet+10,edge+41*air.lens+22,feet+10,.98,2);
    if(game.links||slow<1)label([game.links?'LOCAL SIGNALS':'',slow<1?'SLOW MOTION':''].filter(Boolean).join('  /  '),cx,tick+23,size-1,amber,'center');
  }else{
    label('AC-130  /  IR   '+lenses[air.lens]+'×',cx,tick,size+1,white,'center');
    label('IRON '+s[4]+'   ·   ASH '+s[5],cx,tick+19,size,white,'center');
    label(status+'   ∞',cx,feet-5,size+1,reload?amber:white,'center');
  }
  g.restore();
}
