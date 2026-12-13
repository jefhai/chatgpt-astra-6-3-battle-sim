// Both menus share the same controls. The keep, siege and village have
// their own starting positions and never use the open-field scatter pass.
import {cameraObstructed,ground} from './grounds.js';

export const openField=game=>game.map===0||game.map===1;
export const sparse=game=>openField(game)&&game.sparse;
export const newSeed=()=>1+Math.floor(Math.random()*0xffffffff);
export const formationLabel=game=>openField(game)?(game.sparse?'   ·   SPARSE':'   ·   HEAD-ON'):'';

export function chooseFormation(game,mixed,prepare){
  if(game.screen!=='deploy'||!openField(game)||game.sparse===mixed)return;
  game.sparse=mixed;
  prepare();
}

// The two formation choices are independent of the role underneath.
// Clicking a choice or using left/right changes the preview in place.
const rank=[[-13,-9],[-4,-9],[5,-9],[14,-9]];
const formations=[
  [rank,rank.map(([x,y])=>[x,-y])],
  [[[-15,-10],[-8,-7],[5,8],[14,-4]],[[-13,9],[-3,3],[6,-12],[14,11]]]
];
export function formationControl(game,x,H,{g,text,line,gem,hot,colors}){
  const y=H*.268;
  g.save();
  for(const [i,name] of ['Head-on','Sparse'].entries()){
    const u=x+(i?94:-94),on=game.sparse===!!i,hover=game.formationHover===6+i;
    hot.push([u-91,y-26,182,52,6+i]);
    g.shadowBlur=0;
    const edge=on?'#e3b869':hover?'#c5a16e':'#8c714c88';
    const shade=g.createLinearGradient(0,y-25,0,y+25);
    shade.addColorStop(0,on?'#bc85432b':'#140f0dc0');
    shade.addColorStop(1,on?'#c4843361':hover?'#ac8c604c':'#140f0d70');
    g.fillStyle=shade;g.fillRect(u-89,y-24,178,48);
    for(const d of [-1,1]){
      line(u-89,y+24*d,u+89,y+24*d,edge,on?1.5:1);
      line(u+d*89,y-24,u+d*89,y+24,edge,.9);
    }
    if(on)gem(u,y+24,4.5,'#f7d48e');
    for(const [team,points] of formations[i].entries()){
      for(const [dx,dy] of points)gem(u-55+dx,y+dy,3.3,colors[team]);
    }
    g.shadowBlur=6;
    text(name,u+21,y,22,on?'#fff1c9':hover?'#fce8c4':'#cfbd9f',.73);
    text(i?'→':'←',x+(i?205:-205),y,20,'#ebc489');
  }
  text(game.sparse?'Mixed groups and lone soldiers':'Two armies in opposing ranks',x,y+52,16,'#f1d7ae',.52);
  g.restore();
}

const {sin,cos,atan2,hypot,min,max,PI}=Math;

// Frame the opening skirmish even when the customizer leaves one side
// with just one soldier, far from the middle of the map.
export function overview(s,aspect=(globalThis.innerWidth/globalThis.innerHeight)||1.5){
  const split=s[15],n=s[0],minor=split<=n-split?0:1;
  function closest(team,x,y){
    let best=Infinity,found;
    for(let i=team?split:0;i<(team?n:split);i++){
      const k=16+32*i,d=(s[k]-x)**2+(s[k+1]-y)**2;
      if(d<best){best=d;found=k;}
    }
    return found;
  }
  const a=closest(minor,0,0),b=closest(1-minor,s[a],s[a+1]);
  const x=(s[a]+s[b])*.5,y=(s[a+1]+s[b+1])*.5;
  const dx=s[a]-s[b],dy=s[a+1]-s[b+1];
  const span=hypot(dx,dy);
  const h=min(4700,max(820+min(980,n*3),span*.66/min(1,aspect/1.4)));
  const angle=atan2(dx,dy)+PI*.5;
  // Keep the spectator within the camera bounds. Pick the clearer of the
  // two flanks so neither a spire nor a gate fills the foreground.
  let best=Infinity,eye;
  for(const offset of [0,PI,.36,-.36,PI+.36,PI-.36,.72,-.72,PI+.72,PI-.72]){
    const u=x-h*.87*sin(angle+offset),v=y-h*.87*cos(angle+offset);
    const ex=max(-4000,min(4000,u)),ey=max(-3400,min(3400,v));
    let cost=hypot(ex-u,ey-v);
    // After a camera hits the map boundary, the closest pair can be
    // off-centre in perspective. Prefer a view containing both fighters.
    if(span>h*.72){
      const yaw=atan2(x-ex,y-ey),pitch=atan2(70-h,hypot(x-ex,y-ey));
      for(const k of [a,b]){
        const px=s[k]-ex,py=s[k+1]-ey,pz=ground(s[k],s[k+1])+70-h;
        const ahead=px*sin(yaw)+py*cos(yaw);
        const limit=(ahead*cos(pitch)+pz*sin(pitch))*Math.tan(31*PI/180);
        const across=Math.abs(px*cos(yaw)-py*sin(yaw));
        const up=Math.abs(pz*cos(pitch)-ahead*sin(pitch));
        cost+=30*max(0,across+90-limit*aspect,up+90-limit);
      }
    }
    for(let j=0;j<8;j++){
      const t=j/8;
      if(cameraObstructed(ex+(x-ex)*t,ey+(y-ey)*t,h*(1-t)))cost+=900;
    }
    if(cost<best){best=cost;eye=[ex,ey,h];}
    if(!cost)break;
  }
  const u=x-eye[0],v=y-eye[1];
  return {eye,yaw:atan2(u,v),pitch:atan2(70-h,hypot(u,v)),fov:62};
}

// A scattered recruit can face an obstacle or stand behind companions.
// Pick a clear portrait angle once for this recruit and hide only soldiers
// standing directly between the camera and the previewed character.
export function portrait(s,i){
  const k=16+32*i,x=s[k],y=s[k+1],z=ground(x,y),occluded=new Set();
  let a=s[k+3],range=229;
  for(const offset of [-.16,.32,-.64,.92,-1.24,1.56,-1.88,2.2,-2.52,2.84]){
    a=s[k+3]+offset;
    let free=true;
    for(let d=20;d<=240;d+=20){
      if(cameraObstructed(x+d*sin(a),y+d*cos(a),z+93)){free=false;break;}
    }
    if(free)break;
  }
  const sx=sin(a),cy=cos(a);
  for(let j=0;j<s[0];j++){
    if(i===j)continue;
    const dx=s[16+32*j]-x,dy=s[17+32*j]-y,forward=dx*sx+dy*cy;
    if(forward>8&&forward<range+54&&Math.abs(dx*cy-dy*sx)<56)occluded.add(j);
  }
  return {eye:[x+sx*range,y+cy*range,z+93],yaw:a+PI,pitch:-.084,fov:47,focus:i,occluded,menu:true};
}
