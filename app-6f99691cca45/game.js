import {loading} from './title.js';
import {loadGame} from './loader.js';
import {renderer} from './renderer.js';
import {touchDevice,fitMobile,mobileView,mobileControls} from './mobile.js';
import {mobileHUD,duelMenu} from './mobile_hud.js';
import {makeHUD} from './hud.js';
import {Sound} from './sound.js';
import {soundControls} from './audio_ui.js';
import {SwingInput} from './swings.js';
import {gamePointer,interactive} from './cursor.js';

const canvas=document.querySelector('#world'), overlay=document.querySelector('#hud');
const pointer=gamePointer(canvas);
const keys=new Set(), sound=new Sound(), swing=new SwingInput();
const game={paused:false, active:false, intro:0, fights:0};
let failed=false, ready=false, first=false, yaw=0, pitch=-.11, zoom=230, run=false;
let infoFires=[],roomProps=[];
let guarding=false, pauseOnUnlock=false, pressed=0;
const audio=soundControls(sound,'arena',()=>{
  pauseOnUnlock=false;pointer.release();
  keys.clear();guarding=false;swing.reset();pressed=0;touch?.reset();
});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const touch=touchDevice?mobileControls({swing,
  look(dx,dy){yaw+=dx;pitch=clamp(pitch-dy,first?-1.29:-.93,first?1.25:.53);},
  zoom(delta){if(!first)zoom=clamp(zoom+delta,118,277);},
  action(name){
    if(!game.active||game.paused||audio.open)return;
    if(name==='pause')pause(true);
    if(name==='view')view(!first);
    if(name==='jump')pressed|=4;
  }
}):null;
const statusHUD=touch&&mobileHUD(overlay,touch);
const menu=touch&&duelMenu(action=>{
  if(action==='home'){location.replace('./');return;}
  takeControl();
  if(action==='restart')pressed|=8;
});
function resize() {
  if(touchDevice)return fitMobile(canvas,overlay);
  const d=Math.min(devicePixelRatio, 2250/innerWidth, 1500/innerHeight);
  for(const c of [canvas,overlay]) {
    c.width=Math.max(1,Math.round(innerWidth*d));c.height=Math.max(1,Math.round(innerHeight*d));
  }
}
let lastNotice='';
function notice(msg){lastNotice=msg;loading(overlay,msg);}
function error(e) {
  if(failed)return;
  failed=true;
  pointer.release();
  if(touch){touch.show('');document.getElementById('duel-dialog').hidden=true;}
  console.error(e);
  notice('Unable to enter Arena Duel\n'+(e.message||String(e)));
}
resize();
notice('Entering Arena Duel…');
addEventListener('resize',()=>{resize();if(!ready||failed)notice(lastNotice);});
function pause(value) {
  if(!game.active)return;
  game.paused=value;
  if(value){ pointer.release(); keys.clear(); guarding=false; swing.reset(); pressed=0; touch?.reset(); }
  sound.pause(value);
}
function takeControl(event) {
  if(!ready||failed)return;
  if(!game.active)game.intro=3;
  game.active=true;
  sound.unlock();
  pause(false);
  if(event)return pointer.capture(event);
}
function view(fp) {
  first=fp; pitch=fp?-.055:-.11;
}
addEventListener('blur',()=>pause(true));
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause(true)});
document.addEventListener('pointerlockchange',()=>{
  if(pointer.active){pauseOnUnlock=true; pause(false);}
  else if(pauseOnUnlock){pauseOnUnlock=false;pause(true);}
});
addEventListener('keydown',e=>{
  const key=e.code;
  if(!ready || e.metaKey || e.altKey || e.ctrlKey)return;
  if((key==='KeyB'&&(game.paused||!game.active))||(key==='Escape'&&!game.active)){
    e.preventDefault();pointer.release();location.replace('./');return;
  }
  if(!['KeyA','KeyD','KeyW','KeyS','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','KeyE',
       'ShiftLeft','ShiftRight','KeyF','KeyP','KeyV','KeyR','Enter','Tab','CapsLock','KeyJ','KeyK','Escape'].includes(key))return;
  e.preventDefault();
  if(e.repeat)return;
  if(key==='Escape'||key==='KeyP'){
    pause(!game.paused);
    return;
  }
  takeControl();
  keys.add(key);
  if(key==='KeyF'&&interactive(e)) {
    const op=document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    op.catch(()=>{});
  }
  if(key==='Tab'||key==='KeyV')view(!first);
  if(key==='CapsLock')run=!run;
  if(key==='KeyJ')pressed|=1;
  pressed|=key==='KeyE'||key==='Space'?4:(key==='Enter'||key==='KeyR'?8:0);
});
addEventListener('keyup',e=>keys.delete(e.code));
canvas.addEventListener('mousedown',e=>{
  if(!ready||e.sourceCapabilities?.firesTouchEvents)return;
  e.preventDefault();
  const controlling=game.active&&!game.paused;
  if(takeControl(e))return;
  if(e.button===2)guarding=true;
  if(controlling&&e.button===0)swing.press(e.timeStamp);
});
addEventListener('mouseup',e=>{
  if(e.button===0)swing.release();
  if(e.button===2)guarding=false;
});
addEventListener('contextmenu',e=>e.preventDefault());
addEventListener('mousemove',e=>{
  if(!game.active || game.paused || e.sourceCapabilities?.firesTouchEvents)return;
  const turn=swing.move(e.movementX,e.movementY,e.timeStamp);
  if(!document.pointerLockElement && !(e.buttons&6))return;
  yaw+=turn*e.movementX*.0022;
  pitch=clamp(pitch-turn*e.movementY*.0021,first?-1.29:-.93,first?1.25:.53);
});
canvas.addEventListener('wheel',e=>{
  if(!ready || game.paused)return;
  if(first && e.deltaY>0) {view(false); zoom=158;}
  else if(!first){
    zoom=clamp(zoom+Math.sign(e.deltaY)*28,118,277);
    if(zoom<=118)view(true);
  }
},{passive:true});

function finishCamera(s) {
  // Frame both the survivor and the root motion of the original fall.
  const dead=s[0]===3 ? 8 : 24;
  const a=s[dead+3];
  const x=(s[8]+s[24])/2-51*Math.sin(a);
  const y=(s[9]+s[25])/2-51*Math.cos(a);
  const f=clamp(s[1]/1.35,0,1);
  const rot=s[11]+.81+.20*f;
  let best=-Infinity, eye;
  for(let i=-6;i<6;i++){
    const angle=rot+i*Math.PI/6;
    const ex=x+Math.cos(angle)*269, ey=y-Math.sin(angle)*269;
    const r=Math.hypot(ex/890,ey/728);
    const score= -Math.abs(i)-Math.max(0,r-.93)*100;
    if(score>best){
      best=score;eye=[ex,ey,192+104*f];
    }
  }
  return {eye,yaw:Math.atan2(x-eye[0],y-eye[1]),pitch:Math.atan2(55-eye[2],269),
          fp:false,showBody:true,fov:59};
}
function camera(s) {
  if(s[0]>=2)return finishCamera(s);
  const x=s[8],y=s[9],z=s[10], fp=first&&s[0]!==3;
  const hurt=Math.max(0,1-s[18]*3.8);
  const clang=Math.max(0,1-s[41]*5.2)*Math.sin(s[41]*43);
  const angle=yaw+.018*Math.sin(51*s[18])*hurt+.008*clang;
  const tilt=pitch+.047*hurt+.012*clang;
  if(fp){
    const bob=1.1*Math.sin(s[22]*.082)*Math.min(1,Math.hypot(s[14],s[15])/140);
    return {fp:true,eye:[x,y,z+121+bob],yaw:angle,pitch:tilt,fov:69};
  }
  const sx=Math.sin(angle),sy=Math.cos(angle);
  // Trace back from the shoulder so the camera never exits through a wall.
  const entering=s[0]===0;
  const range=Math.hypot(x-s[24],y-s[25]);
  // Swing around the right shoulder as the fighters close, keeping the foe
  // visible beyond the player's sword. Blend out as the camera meets a wall.
  const close=entering ? 0 : clamp((565-range)/365,0,1);
  const mix=close*close*(3-2*close);
  const combat=entering ? 0 : clamp(s[1]*1.7,0,1);
  const look=tilt-.21*mix;
  const shoulder=(37+combat*19+mix*85)*zoom/230;
  const back=zoom*(1-.22*mix);
  function cameraPoint(f) {
    return [x+f*(shoulder*sy-sx*back*Math.cos(look)),
            y-f*(shoulder*sx+sy*back*Math.cos(look)),
            z+97+f*(-back*Math.sin(look)+22+20*mix)];
  }
  const inside=(u,v,w)=>{
    if(w<14)return false;
    if(v>-756 || Math.abs(u)>245) {
      if(w<149)for (const f of infoFires) {
        if(f[2]<150 && (u-f[0])**2+(v-f[1])**2<33*33)return false;
      }
      if((u/923)**2+(v/759)**2<1)return true;
      return entering && Math.abs(u)<81 && v< -700 && w<199;
    }
    if(!entering)return Math.abs(u)<77 && v> -931 && w<198 && s[2]<.43;
    if(v>=-978)return Math.abs(u)<82 && w<199;
    if(v< -1845 || Math.abs(u)>155 || w>352)return false;
    for(const [cx,cy,r] of [[-146,-1201,31],[135,-987,43],[-135,-987,43],[117,-1066,26],[-117,-1066,26]]){
      if((u-cx)**2+(v-cy)**2<r*r && w<(r>35?270:176))return false;
    }
    for(const [cx,cy,r,height=65] of roomProps){
      if (w<height+6 && (u-cx)**2+(v-cy)**2<(r+5)**2)return false;
    }
    return true;
  };
  let dist=0;
  for(let i=1;i<=56;i++) {
    if(!inside(...cameraPoint(i/56)))break;
    dist=i/56;
  }
  const showBody=dist*zoom>64;
  if(!showBody) return {eye:[x,y,z+119],yaw:angle,pitch:tilt,fp:true,fov:69};
  const eye=cameraPoint(dist);
  const converge=Math.atan2(shoulder*dist,back*Math.cos(look)*dist+clamp(range,98,720));
  return {eye,yaw:angle-(entering ? .031 : converge),pitch:look,fp:false,showBody,fov:63};
}

async function start() {
  const [info,geometry,images,shader,wasm]=await loadGame('arena',notice,touchDevice);
  infoFires=info.world.fires;
  roomProps=info.world.obstacles;
  const draw=await renderer(canvas,info,geometry,images,shader,error);
  images.forEach(b=>b.close?.());images.length=0;
  const hud=makeHUD(overlay);
  const sim=wasm.instance.exports;
  sim.init(...info.world.dimensions);
  for (const item of info.world.obstacles)sim.barrel(...item);
  const state=new Float32Array(sim.memory.buffer,sim.state(),44);
  ready=true;
  let last=performance.now();
  const down=(...key)=>Number(key.some(k=>keys.has(k)));
  function update(now) {
    if(failed)return;
    try {
      const dt=Math.max(.001,Math.min((now-last)*.001,.075));
      last=now;
      if(!game.paused&&!audio.open){
        if(game.active)game.intro-=dt;
        yaw+=dt*2.37*(down('ArrowRight')-down('ArrowLeft'));
        yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw));
        const phase=state[0];
        const buttons=swing.buttons() | down('KeyJ') | (Number(guarding||touch?.guard||keys.has('KeyK'))<<4) |
          (Number(touch?.sprint||!!down('ShiftLeft','ShiftRight')!==run)<<1) |
          (down('Space','KeyE')<<2) | (down('Enter','KeyR')<<3);
        const forward=clamp(down('KeyW','ArrowUp')-down('KeyS','ArrowDown')+(touch?.forward||0),-1,1);
        const right=clamp(down('KeyD')-down('KeyA')+(touch?.right||0),-1,1);
        sim.step(dt,forward,right,yaw,buttons|pressed);
        pressed=0;
        if(phase!==state[0]) {
          if(state[0]===1)game.fights++;
          if(state[0]===0) {yaw=0;view(first);game.intro=2.3;swing.reset();guarding=false;}
        }
        sound.tick(state,dt);
      }
      draw(state,mobileView(camera(state)));
      if(touch){statusHUD.arena(game,state);menu(game,state);}
      else hud(state,game);
      requestAnimationFrame(update);
    } catch(e){error(e);}
  }
  requestAnimationFrame(update);
}
start().catch(error);
