import {loading} from './title.js';
import {loadGame} from './loader.js';
import {renderer} from './march_render.js';
import {grounds,ground,cameraObstructed,setGround} from './grounds.js';
import {AirView,airHUD} from './air_view.js';
import {mobileControls,touchDevice,fitMobile,mobileView} from './mobile.js';
import {mobileHUD} from './mobile_hud.js';
import {mobileMenu} from './mobile_menu.js';
import {mobileArmies} from './mobile_armies.js';
import {Muster,saved,save,total} from './muster.js';
import {interfaceFor} from './march_ui.js';
import {openField,sparse,newSeed,chooseFormation,overview,portrait} from './deployment.js';
import {SwingInput} from './swings.js';
import {gamePointer,interactive} from './cursor.js';
import {Wading} from './wading.js';
import {FieldSound} from './march_sound.js';
import {soundControls} from './audio_ui.js';
import {beginVictory,advanceVictory,victoryCamera} from './victory.js';

const canvas=document.querySelector('#world'), overlay=document.querySelector('#hud');
const pointer=gamePointer(canvas);
const ui=interfaceFor(overlay),sound=new FieldSound(),swing=new SwingInput(),keys=new Set();
const game={screen:'main',map:0,choice:0,roster:saved(),edit:null,sparse:false,formationHover:-1,links:false,hud:true,notice:0,message:''};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), C=Math.cos,S=Math.sin;
const air=game.air=new AirView(sound);
let shock,recruit=null;
let shallows;
let blocked=false,sim,s,draw,info,worlds,clock=0,ready=false,hadLock=false;
let pos=[0,-3060,1760],yaw=0,pitch=-.51,zoom=221,fp=false,guard=false,slow=1;
let seed=893,selected=-1,ignoreLoss=false;
let cam={eye:pos,yaw,pitch,fov:59};
function resize(){
  if(touchDevice)return fitMobile(canvas,overlay);
  const d=Math.min(devicePixelRatio,2048/innerWidth,1350/innerHeight);
  for(const c of [canvas,overlay]){
    c.width=Math.max(1,Math.round(innerWidth*d));c.height=Math.max(1,Math.round(innerHeight*d));
  }
}
let lastNotice='';
function notice(msg){lastNotice=msg;loading(overlay,msg);}
function fail(e){
  if(blocked)return;
  blocked=true;pointer.release();
  if(touch){touch.show('');menus(game,s,false);armies(null);}
  console.error(e);notice(e.message||String(e));
}
resize();notice('Gathering the armies…');
addEventListener('resize',()=>{resize();if(!ready||blocked)notice(lastNotice);});
function resetInput(){air.clearInput();keys.clear();swing.reset();guard=false;touch?.reset();jump=false;}
function release(){
  if(pointer.active)ignoreLoss=true;
  pointer.release();
  canvas.style.cursor='default';resetInput();
}
const audio=soundControls(sound,'field',()=>{game.edit?.up();release();});
let jump=false;
const touch=touchDevice?mobileControls({swing,
  look(dx,dy){
    if(air.active){
      const unit=Math.min(640,innerWidth,innerHeight)/3.1;
      air.pan(cam,dx*unit,dy*unit/.82);return;
    }
    yaw+=dx;pitch=clamp(pitch-dy,-1.535,1.22);},
  zoom(delta){
    if(air.active){air.pinch(delta);return;}
    if(s[6]<0||game.victory){
      pos[2]=clamp(pos[2]+delta*3,Math.max(game.map===1?21:-100,ground(pos[0],pos[1])+34),4720);
    }else if(!fp)zoom=clamp(zoom+delta,100,430);
  },
  action(name){
    if(game.screen!=='play'||audio.open)return;
    if(name==='pause')return pause();
    if(name==='fire'){air.fire(clock);return;}
    if(name==='zoom'){air.change();return;}
    if(name==='exit'){free();return;}
    if(name==='jump'){jump=true;return;}
    const key={view:'KeyV',links:'KeyL',slow:'KeyT',follow:'KeyG'}[name];
    if(key){playKey(key);keys.delete(key);}
  }
}):null;
const menus=touch&&mobileMenu({local:null,
  choose(i){game.choice=i;activate();},
  formation(mixed){chooseFormation(game,mixed,prepare);}
});
const armies=touch&&mobileArmies(editResult);
const statusHUD=touch&&mobileHUD(overlay,touch);
function selectGround(i){
  game.map=i;
  info.world=worlds[i];
  setGround(info.world);
}
function prepare(){
  air.reset();
  const mixed=sparse(game)&&game.screen!=='main'&&game.screen!=='grounds';
  game.formationHover=-1;recruit=null;
  const [iron,ash]=game.roster;
  if(!sim.configure(...iron,...ash,mixed?newSeed():seed))throw Error('Invalid army formation. Check each class count.');
  if(game.map===1)sim.water(1);
  for(const a of info.world.obstacles)sim.obstacle(...a);
  if(mixed&&!sim.scatter())throw Error('Unable to place the selected armies.');
  s=new Float32Array(sim.memory.buffer,sim.state(),16+32*(total(iron)+total(ash)));
  shock=new Float32Array(sim.memory.buffer,sim.shockState(),8*s[0]);
  shallows=game.map===1?new Wading(s,info.rigs):null;
  sound.stopSalute();game.victory=null;
  game.notice=0;game.links=false;game.hud=true;
  selected=-1;zoom=221;fp=false;slow=1;clock=0;
  yaw=0;pitch=-.51;pos=[0,-3060,1760];
  if(mixed){const view=overview(s);pos=view.eye;yaw=view.yaw;pitch=view.pitch;}
}
function pause(){
  if(game.screen!=='play')return;
  game.screen='pause';game.choice=0;release();sound.pause(true);
}
function play(event){
  game.screen='play';game.choice=0;resetInput();sound.unlock();sound.pause(false);
  if(event)pointer.capture(event);
}
function main(){
  release();sound.pause(true);
  game.screen='main';game.choice=game.map;prepare();
}
function editResult(result){
  if(!result)return;
  if(result==='apply'){
    game.roster=game.edit.teams;
    save(game.roster);
    prepare();
  }
  game.edit=null;
  game.screen='deploy';
  game.choice=result==='apply'?0:3;
  canvas.style.cursor='default';
}
const teamStart=team=>team?s[15]:0;
const teamEnd=team=>team?s[0]:s[15];
const kits=()=>game.roster[game.faction].flatMap((n,i)=>n?[i]:[]);
function tell(t){game.message=t;game.notice=2.7;}
function possess(i,transfer=false){
  if(i<0)return;
  const k=16+32*i;
  if(s[k+4]<=0)return;
  air.leave();sim.join(i);selected=i;resetInput();
  yaw=s[k+3];pitch=fp?-.04:-.19;
  tell(transfer?'Now fighting as a surviving ally':touch?'Swipe the sword  ·  Hold the shield':'Drag left click to attack    ·    Hold right click to guard');
}
function pick(team){
  if(s[2]!==1||!s[4+team])return;
  let score=-Infinity,id=-1;
  const [ex,ey,ez]=cam.eye;
  for(let i=teamStart(team);i<teamEnd(team);i++){
    const k=16+32*i;
    if(s[k+4]<=0)continue;
    const x=s[k]-ex,y=s[k+1]-ey,z=s[k+2]+ground(s[k],s[k+1])+96-ez;
    const range=Math.hypot(x,y,z);
    const dot=((x*S(cam.yaw)+y*C(cam.yaw))*C(cam.pitch)+z*S(cam.pitch))/range;
    const merit=dot-(shock[8*i]?5:0)-.000024*range+.00041*s[k+4]+(s[k+20]>=0?.011:0);
    if(merit>score){score=merit;id=i;}
  }
  possess(id);
}
function switchMovie(movie){
  if(!game.victory)return;
  if(!movie&&game.victory.movie){
    pos=cam.eye.slice();yaw=cam.yaw;pitch=cam.pitch;
  }
  game.victory.movie=movie;
  resetInput();
}
function orbit(){
  if(s[2]!==1||air.active)return;
  sim.join(-1);selected=-1;fp=false;game.hud=true;game.notice=0;
  resetInput();air.enter();
}
function free(){
  if(air.active){
    // Continue looking at the same patch of ground from free-camera height.
    const a=cam.yaw;
    pos=[clamp(air.x-1120*S(a),-4050,4050),clamp(air.y-1120*C(a),-3470,3470),1850];
    yaw=a;pitch=-1.03;air.leave();resetInput();return;
  }
  if(game.victory){switchMovie(false);return;}
  if(s[6]<0)return;
  sim.join(-1);selected=-1;fp=false;resetInput();
  pos=cam.eye.slice();pos[2]+=122;pitch=-.29;
}
function front(team,kind){
  for(let i=teamStart(team);i<teamEnd(team);i++)if(s[33+32*i]===kind)return i;
  return teamStart(team);
}
function begin(role,event,kind=0){
  // Preserve the previewed soldier and all nearby groups until a restart.
  if(!sparse(game)||s[2]!==0)prepare();
  sim.start();
  if(role===-3)orbit();
  else if(role>=0)possess(front(role,kind));
  play(event);
}
function restart(event){
  const team=(air.active||game.victory?.orbital)?-3:s[6]<0?-1:s[32+s[6]*32];
  const kind=team<0?0:s[33+s[6]*32];
  seed=(seed+653)>>>0;
  begin(team,event,kind);
}
function activate(event){
 const c=game.choice;
 if(game.screen==='main'){
   if(c===grounds.length){location.assign('arena.html');return;}
   if(c<0||c>=grounds.length)return;
   selectGround(c);
   game.screen='deploy';game.choice=0;prepare();
 }else if(game.screen==='deploy'){
   if(c===4)begin(-3,event);
   else if(c===5)main();
   else if(c===3){game.edit=new Muster(game.roster);game.screen='custom';}
   else if(c===0)begin(-1,event);
   else{game.screen='kit';game.faction=c-1;game.choice=0;}
 }else if(game.screen==='kit'){
   const list=kits();
   if(c>=list.length){game.screen='deploy';game.choice=game.faction+1;}
   else begin(game.faction,event,list[c]);
 }else if(game.screen==='pause'){
   if(game.victory){
     if(c===3){main();return;}
     if(c===2){restart(event);return;}
     if(c===1)switchMovie(!game.victory.movie);
     play(event);return;
   }
   if(c===6){main();return;}
   if(c===5){restart(event);return;}
   if(c===4)orbit();
   if(c===1)free();
   if(c===2||c===3)pick(c-2);
   play(event);
 }
}
function cycle(key){
 game.formationHover=-1;
 const n=game.screen==='main'?grounds.length+1:game.screen==='kit'?kits().length+1:game.screen==='pause'?(game.victory?4:7):6;
 if(key==='ArrowDown'||key==='KeyS')game.choice=(game.choice+1)%n;
 if(key==='ArrowUp'||key==='KeyW')game.choice=(game.choice+n-1)%n;
 if(game.screen==='deploy'&&(key==='ArrowLeft'||key==='ArrowRight')){
   if(openField(game))chooseFormation(game,key==='ArrowRight',prepare);
   else{game.choice=3;activate(false);}
   return;
 }
 if(key==='Enter'||key==='Space')activate();
}
addEventListener('keydown',e=>{
 if(!ready||e.altKey||e.metaKey||e.ctrlKey)return;
 if(game.edit){
   if(e.key==='Tab'||e.key===' '||e.key==='Backspace'||e.key.startsWith('Arrow'))e.preventDefault();
   if(!e.repeat||e.key.startsWith('Arrow')||e.key==='Backspace')editResult(game.edit.key(e));
   return;
 }
 if(e.repeat)return;
 const key=e.code;
 if(key==='Tab'||key==='Space'||key.startsWith('Arrow'))e.preventDefault();
 if(key==='Escape'||key==='KeyP'){
   if(game.screen==='play')pause();
   else if(game.screen==='pause')play(false);
   else if(game.screen==='deploy')main();
   else if(game.screen==='kit'){game.screen='deploy';game.choice=game.faction+1;}
   return;
 }
 if(key==='KeyF'&&interactive(e)){
   (document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>{});return;
 }
 if(game.screen!=='play'){if(key==='KeyB'&&game.screen==='pause')main();else cycle(key);return;}
 playKey(key);
});
function playKey(key){
 if(game.victory){
   if(key==='KeyB'){main();return;}
   if(key==='KeyR'){restart();return;}
   if(key==='KeyH'){game.hud=!game.hud;return;}
   if(key==='KeyV'||key==='Tab'){switchMovie(!game.victory.movie);return;}
   if(key==='Digit0'){switchMovie(false);return;}
   if(!game.victory.movie)keys.add(key);
   return;
 }
 if(key==='KeyX'){if(air.active)free();else orbit();return;}
 if(air.active){
   if(key==='KeyV'||key==='Tab'||key==='KeyZ'){air.change();return;}
   if(key==='Space'||key==='KeyJ')air.fire(clock);
   if(key==='Equal'||key==='NumpadAdd'){air.change(1);return;}
   if(key==='Minus'||key==='NumpadSubtract'){air.change(-1);return;}
 }
 keys.add(key);
 if(key==='Digit1'||key==='Digit2')pick(key==='Digit1'?0:1);
 if(key==='Digit0')free();
 if(key==='KeyL')game.links=!game.links;
 if(key==='KeyH')game.hud=!game.hud;
 if(key==='KeyT'&&s[2]===1)slow=slow===1?.32:1;
 if(key==='Tab'||key==='KeyV'){
   if(s[6]>=0){fp=!fp;pitch=fp?-.038:-.19;}
   else{yaw=0;pitch=-1.21;pos=[0,-1400,3520];}
 }
}
addEventListener('keyup',e=>keys.delete(e.code));
addEventListener('blur',()=>{game.edit?.up();pause();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
document.addEventListener('pointerlockchange',()=>{
  const locked=pointer.active;
  if(!locked&&hadLock&&!ignoreLoss)pause();
  hadLock=locked;ignoreLoss=false;
});
addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('mousedown',e=>{
 if(!ready||blocked||e.sourceCapabilities?.firesTouchEvents)return;
 e.preventDefault();
 if(game.screen!=='play'){
   if(e.button!==0)return;
   if(game.edit){
     editResult(game.edit.down(e.clientX,e.clientY,e.shiftKey));
     return;
   }
   const choice=ui.at(e.clientX,e.clientY,game.screen);
   if(game.screen==='deploy'&&choice>=6)chooseFormation(game,choice===7,prepare);
   else if(choice>=0){game.choice=choice;activate(e);}
   return;
 }
 if(game.victory)return;
 if(air.active){
   if(e.button===2)air.change();
   if(e.button===0){
     if(!pointer.active)pointer.capture(e);
     air.held=true;air.fire(clock);
   }
   return;
 }
 if(!pointer.active&&pointer.capture(e))return;
 if(e.button===2)guard=true;
 if(e.button===0&&s[6]>=0)swing.press(e.timeStamp);
});
addEventListener('mouseup',e=>{
 if(e.button===0){air.held=false;game.edit?.up();}
 if(e.button===2)guard=false;
 if(e.button===0)swing.release();
});
addEventListener('mousemove',e=>{
 if(!ready||e.sourceCapabilities?.firesTouchEvents||(touch&&game.screen!=='play'))return;
 if(game.screen!=='play'){
    if(game.edit){canvas.style.cursor=game.edit.move(e.clientX,e.clientY);return;}
    const choice=ui.at(e.clientX,e.clientY,game.screen);
    canvas.style.cursor=choice<0?'default':'pointer';
    game.formationHover=game.screen==='deploy'&&choice>=6?choice:-1;
    if(choice>=0&&game.formationHover<0)game.choice=choice;
    return;
 }
 if(air.active){
    if(!audio.open&&e.target===canvas)air.pan(cam,e.movementX*.78,e.movementY*.78);
    return;
 }
 if(game.victory?.movie||(!document.pointerLockElement&&!e.buttons))return;
 const scale=s[6]>=0&&!game.victory?swing.move(e.movementX,e.movementY,e.timeStamp):1;
 yaw+=e.movementX*scale*.00221;pitch=clamp(pitch-e.movementY*scale*.00214,-1.535,1.22);
});
canvas.addEventListener('wheel',e=>{
 if(game.edit){
    const p=game.edit.hit(e.clientX,e.clientY);
    if(p&&p.id<12)game.edit.change(p.id,-Math.sign(e.deltaY)*(e.shiftKey?10:1));
    return;
 }
 if(!ready||game.screen!=='play')return;
 if(game.victory?.movie)return;
 if(air.active){air.wheel(e.deltaY,e.timeStamp);return;}
 if(s[6]<0||game.victory)pos[2]+=Math.sign(e.deltaY)*86;
 else {zoom=clamp(zoom+Math.sign(e.deltaY)*28,100,430);fp=false;}
},{passive:true});
const down=(...names)=>+names.some(n=>keys.has(n));
function step(dt){
  const right=clamp(down('KeyD')-down('KeyA')+(touch?.right||0),-1,1);
  const forward=clamp(down('KeyW')-down('KeyS')+(touch?.forward||0),-1,1);
  const fast=down('ShiftLeft','ShiftRight')||!!touch?.sprint;
  if(air.active||air.shot||air.blasts.length){
    if(air.active&&(down('Space','KeyJ')||touch?.fire)&&s[2]===1)air.fire(clock);
    air.advance(dt*slow,clock,cam,right+down('ArrowRight')-down('ArrowLeft'),forward+down('ArrowUp')-down('ArrowDown'),fast,sim,s);
  }
  if(!air.active){
    yaw+=dt*1.7*(down('ArrowRight')-down('ArrowLeft'));
    yaw=Math.atan2(S(yaw),C(yaw));
    pitch=clamp(pitch+dt*1.2*(down('ArrowUp')-down('ArrowDown')),-1.535,1.22);
    if((s[6]<0||game.victory)&&!game.victory?.movie){
      const k=dt*(fast?2400:670);
      pos[0]=clamp(pos[0]+k*(forward*S(yaw)*C(pitch)+right*C(yaw)),-4050,4050);
      pos[1]=clamp(pos[1]+k*(forward*C(yaw)*C(pitch)-right*S(yaw)),-3470,3470);
      pos[2]=clamp(pos[2]+k*(forward*S(pitch)+down('KeyE','Space')-down('KeyQ','KeyC')+(touch?.height||0)),Math.max(game.map===1?21:-100,ground(pos[0],pos[1])+34),4720);
    }
  }
  const buttons=swing.buttons()|down('KeyJ')|(fast<<1)|((jump||down('Space','KeyE'))<<2)|((guard||touch?.guard||down('KeyK'))<<4);
  jump=false;
  sim.step(dt*slow,forward,right,yaw,buttons);
  if(s[2]>=2){
    slow=1;
    if(!game.victory){
      if(air.finish(clock))return;
      const orbital=air.active;
      if(orbital)free();
      resetInput();game.hud=true;
      game.victory=beginVictory(s,cam,sound.ctx);
      game.victory.orbital=orbital;
      if(!game.victory.n)game.victory.movie=false;
    }
    else advanceVictory(game.victory,dt,sound.ctx);
  }
  if(s[6]!==selected&&s[6]>=0)possess(s[6],true);
  game.notice-=dt;
}
function camera(){
  if(air.active)return air.camera(clock);
  if(game.screen==='kit'){
    const list=kits();
    const i=front(game.faction,list[game.choice%list.length]),k=16+32*i;
    const x=s[k],y=s[k+1],z=ground(x,y);
    const a=s[k+3]-.16+S(clock*.27)*.16;
    const balance=Math.atan(.38*Math.min(2,innerWidth/innerHeight)*Math.tan(.415));
    if(sparse(game)){
      if(recruit?.focus!==i)recruit=portrait(s,i);
      return {...recruit,yaw:recruit.yaw-balance};
    }
    return {eye:[x+S(a)*229,y+C(a)*229,z+93],yaw:a+Math.PI-balance,pitch:-.084,fov:47,menu:true};
  }
  if(game.screen==='deploy'&&sparse(game))return {eye:pos,yaw:yaw-.18,pitch,fov:62,menu:true};
  if(game.screen==='custom')return {eye:[0,-3480,2310],yaw:0,pitch:-.541,fov:64,menu:true};
  if(game.screen==='main'||game.screen==='deploy'){
    const drift=S(clock*.115);
    if(game.screen==='main'&&game.choice<grounds.length&&game.choice!==game.map){
      selectGround(game.choice);prepare();
    }
    if(game.map===1)return {eye:[1180+drift*175,-2870,496+75*C(clock*.16)],yaw:-.526-.04*drift,pitch:-.058,fov:58,menu:true};
    return {eye:[1030+drift*116,-3240,530+22*C(clock*.15)],yaw:-.445-.016*drift,pitch:.018,fov:55,menu:true};
  }
  if(game.victory?.movie){
    const view=victoryCamera(game.victory,1);
    if(view)return view;
  }
  if(s[6]<0||game.victory)return {eye:pos.slice(),yaw,pitch,fov:62};
  const k=16+32*s[6],fallen=s[k+4]<=0;
  const x=s[k],y=s[k+1],z=s[k+2]+ground(x,y);
  if(fp&&!fallen)return {eye:[x+S(yaw)*13,y+C(yaw)*13,z+120],yaw,pitch,fov:72,hide:s[6],fp:true};
  const tilt=clamp(pitch,-1.33,.59),elev=fallen?75:119;
  const distance=zoom,back=distance*C(tilt),side=clamp(zoom*.17,20,56);
  const dx=side*C(yaw)-back*S(yaw),dy=-side*S(yaw)-back*C(yaw);
  const dz=-distance*S(tilt)+16;
  let f=1;
  for(let j=1;j<=30;j++){
    const u=j/30,xx=x+dx*u,yy=y+dy*u,zz=z+elev+u*dz;
    if(cameraObstructed(xx,yy,zz)){f=Math.max(0,u-1/30);break;}
  }
  if(f*distance<54&&!fallen)return {eye:[x,y,z+118],yaw,pitch:tilt,fov:70,hide:s[6],fp:true};
  return {eye:[x+dx*f,y+dy*f,z+elev+f*dz],yaw:yaw-Math.atan2(side*f,back*f+137),pitch:tilt-.098,fov:64,player:{z:z+94,distance:f*distance,offset:-side*f*137/(back*f+137)}};
}
async function start(){
 const [scene,geometry,images,code,wasm]=await loadGame('field',notice,touchDevice);
 info=scene;worlds=[scene.world,...scene.otherWorlds];selectGround(0);sim=wasm.instance.exports;
 draw=await renderer(canvas,info,geometry,images,code,fail);
 images.forEach(b=>b.close?.());images.length=0;prepare();
 let last=performance.now();
 function frame(now){
    if(blocked)return;
    try{
      const dt=clamp((now-last)*.001,.0001,.108);last=now;
      // Keep spectator audio live while protecting a player who is mixing.
      const mixing=audio.open&&game.screen==='play'&&s[6]>=0&&s[2]===1;
      if(game.screen!=='pause'&&!mixing)clock+=dt*(game.screen==='play'?slow:1);
      if(game.screen==='play'&&!mixing){
        step(dt);cam=mobileView(camera());
        shallows?.update(s);
        // Begin the victory music and cheers with the movie after any last impact.
        if(s[2]<2||game.victory)sound.tick(s,dt,cam,game.victory,game.map,shallows);
      }else if(game.screen!=='pause'&&!mixing){
        cam=mobileView(camera());
      }
      game.edit?.update();
      cam.blasts=air.blasts;
      draw(s,cam,clock,game.victory,shallows,shock);
      if(touch){
        menus(game,s,true);armies(game.edit);
        ui.mobile(game,s,cam,slow,statusHUD);
      }else ui.draw(game,s,cam);
      if(game.screen==='play'&&air.active)airHUD(overlay,game,s,cam,clock,touch,slow);
      ready=true;
      requestAnimationFrame(frame);
    }catch(e){fail(e);}
 }
 requestAnimationFrame(frame);
}
start().catch(fail);
