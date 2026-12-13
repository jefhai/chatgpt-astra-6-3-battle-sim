import {crest,logotype} from './title.js';
import {ground,grounds} from './grounds.js';
import {classes as gear,factions as teams,total} from './muster.js';
import {drawMuster} from './muster_ui.js';
import {formationControl,formationLabel} from './deployment.js';
const orders=['','Enemy sighted','Help requested','Flank together','Regroup'];
orders[9]='Scatter!';
const light='#ffedc5',gold='#d3a96a',dim='#bcaa8c',ivory='#fff2d4';
const colors=['#dd6c4a','#f9d88a'];
const clamp=x=>Math.min(1,Math.max(0,x));

export function interfaceFor(canvas){
 const g=canvas.getContext('2d');
 let W,H,k,screen,hot=[];
 function text(t,x,y,size,color=light,spacing=0,align='center',font='Georgia'){
   g.textAlign=align;g.textBaseline='middle';g.fillStyle=color;
   g.font=size+'px '+font;g.letterSpacing=spacing+'px';g.fillText(t,x,y);
 }
 function line(x,y,u,v,color,width=1){
   g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
 }
 function gem(x,y,r,color,fill=true){
   g.beginPath();g.moveTo(x,y-r);g.lineTo(x+r,y);g.lineTo(x,y+r);g.lineTo(x-r,y);g.closePath();
   if(fill){g.fillStyle=color;g.fill();}else{g.strokeStyle=color;g.lineWidth=1;g.stroke();}
 }
 function wash(x,y,u,v,stops){
   const fill=g.createLinearGradient(x,y,u,v);
   for(const [p,c]of stops)fill.addColorStop(p,c);
   g.fillStyle=fill;g.fillRect(0,0,W,H);
 }
 function sigil(x,y,scale){crest(g,x,y,scale);}
 function rule(x,y,r){
   for(const d of [-1,1]){line(x+d*10,y,x+d*r,y,'#ad8956');gem(x+d*(r+5),y,2.9,gold);}
   gem(x,y,5,gold,false);
 }
 function choice(game,i,x,y,label,caption='',special=false){
    const active=game.choice===i;
    const width=392;
    hot.push([x-width*.5,y-26,width,caption?72:49,i]);
    if(active){
      const glow=g.createLinearGradient(x-width*.5,0,x+width*.5,0);
      glow.addColorStop(0,'#c1822d00');glow.addColorStop(.5,'#dda55329');glow.addColorStop(1,'#c1822d00');
      g.fillStyle=glow;g.fillRect(x-width*.5,y-22,width,caption?61:44);
    }
    const sz=special?21:28;
    text(label,x,y,sz,active?'#fff2ce':'#dcc7a2',special?1.2:1.65);
    const half=g.measureText(label).width*.5+19;
    if(active){
      for(const d of game.screen==='kit'&&!special?[-1]:[-1,1]){
        gem(x+d*half,y,4.2,gold);
        line(x+d*(half+9),y,x+d*(half+34),y,'#c59f62');
      }
    }
    if(caption)text(caption,x,y+28,13.2,active?'#eac792':'#bcaa93',1.55);
 }
 function menu(game){
   const x=Math.min(345,W*.25);
   wash(0,0,W,0,[[0,'#0b0908ed'],[.18,'#0c0909d0'],[.335,'#100b0a9f'],[.56,'#100c0a1f'],[1,'#160f0d0a']]);
   wash(0,0,0,H,[[0,'#0b08082f'],[.65,'#0000'],[1,'#0b0809be']]);
   g.shadowColor='#0a0503';g.shadowBlur=11;
   if(game.screen==='main'){
     sigil(x,H*.113,.91);
     logotype(g,x,H*.278);
     rule(x,H*.426,167);
     for(const [i,area] of grounds.entries()){
       choice(game,i,x,H*(.51+i*.123),area.name,area.tag);
     }
     choice(game,grounds.length,x,H*.777,'Arena Duel','ONE ON ONE');
     if(W/H>1.43){
       const u=W*.716;
       wash(0,H*.765,0,H,[[0,'#0c070600'],[1,'#08050491']]);
       g.shadowBlur=5;
       rule(u,H*.86,78);
       text(grounds[game.choice]?.detail??'Step into the arena and challenge the champion.',u,H*.91,17.5,ivory,.28);
     }
     text('↑   ↓    SELECT       ·       ENTER    CONFIRM',x,H*.922,13.4,'#d2bda0',1.02);
   }else if(game.screen==='kit'){
     sigil(x,H*.137,.83);
     text(teams[game.faction].toUpperCase(),x,H*.245,43,ivory,4.2);
     text('CHOOSE YOUR SOLDIER',x,H*.306,14,gold,2.35);
     rule(x,H*.363,158);
     const kits=gear.map((name,i)=>[name,game.roster[game.faction][i]]).filter(([,n])=>n>0);
     for(const [i,[name,n]] of kits.entries()){
        choice(game,i,x,H*(.445+i*.085),name);
        text('× '+n,x+202,H*(.445+i*.085),16,dim,.3,'right');
     }
     choice(game,kits.length,x,H*Math.min(.90,.48+kits.length*.085),'Back','',true);
   }else{
     sigil(x,H*.069,.58);
     text('BATTLEFIELD',x,H*.141,35,ivory,3.7);
     text(grounds[game.map].name.toUpperCase(),x,H*.195,15,gold,2.9);
     formationControl(game,x,H,{g,text,line,gem,hot,colors});
     choice(game,0,x,H*.402,'Free camera','WATCH THE BATTLE');
     choice(game,1,x,H*.503,'Join Iron Host','REPAIRED IRON   ·   CRIMSON');
     choice(game,2,x,H*.604,'Join Ash Shrine','FOSSIL SHELL   ·   SAFFRON');
     choice(game,3,x,H*.705,'Customize armies',game.roster.map(total).join('   vs   ')+'   SOLDIERS');
     choice(game,4,x,H*.806,'AC-130 Cannon View','THERMAL   ·   UNLIMITED AMMO');
     choice(game,5,x,H*.919,'Main menu','',true);
   }
   g.shadowBlur=0;
 }
 function pause(game){
   g.fillStyle='#09070abc';g.fillRect(0,0,W,H);
   const x=W/2;
   sigil(x,H*.163,.75);
   text('PAUSED',x,H*.255,42,ivory,6);text(grounds[game.map].name.toUpperCase()+formationLabel(game),x,H*.32,15,gold,2.55);
   if(game.victory){
      const options=['Resume',game.victory.movie?'Free camera':'Victory camera','Restart battle','Main menu'];
      for(const [i,label] of options.entries())choice(game,i,x,H*.425+64*i,label,'',i>0);
      g.shadowBlur=0;
      return;
   }
   const opts=['Resume','Free camera','Join Iron Host','Join Ash Shrine','AC-130 Cannon View','Restart battle','Main menu'];
   for(const [i,label] of opts.entries()){
      choice(game,i,x,H*.397+56*i,label,'',i>0);
   }
   text('1    IRON HOST     /     2    ASH SHRINE     /     0    CAMERA     /     L    SIGNALS',x,H*.917,13,dim,1.22);
 }
 function bar(x,y,w,p,color,fromRight=false){
   g.fillStyle='#100c09de';g.fillRect(x-1,y-1,w+2,8);
   const f=clamp(p)*w;
   g.fillStyle=color;g.fillRect(x+(fromRight?w-f:0),y,f,6);
   g.fillStyle='#ffc88c67';g.fillRect(x+(fromRight?w-f:0),y,f,1);
   g.strokeStyle='#b19261';g.lineWidth=.83;g.strokeRect(x-2,y-2,w+4,10);
 }
 function network(s,cam){
   const cx=Math.cos(cam.yaw),sx=Math.sin(cam.yaw),cy=Math.cos(cam.pitch),sy=Math.sin(cam.pitch);
   const focal=H*.5/Math.tan(cam.fov*Math.PI/360);
   function top(i){
      const k=16+32*i,x=s[k]-cam.eye[0],y=s[k+1]-cam.eye[1],z=ground(s[k],s[k+1])+s[k+2]+162-cam.eye[2];
      const v=x*sx+y*cx,d=v*cy+z*sy;
      if(d<92)return null;
      return [W*.5+(x*cx-y*sx)*focal/d,H*.5-(z*cy-v*sy)*focal/d];
   }
   g.save();
   for(let i=0,k=16;i<s[0];i++,k+=32){
     if(s[k+4]<=0)continue;
     const a=top(i); if(!a)continue;
     const team=s[k+16],mate=s[k+21],from=s[k+27],age=s[k+25];
     if(mate>i){
       const b=top(mate);
       if(b)line(...a,...b,colors[team]+'79',1.2);
     }
     if(age<.93&&from>=0){
       const b=top(from);if(!b)continue;
       g.globalAlpha=clamp(1-age);line(...b,...a,colors[team],2.15);
       const t=clamp(age*2.4);gem(b[0]*(1-t)+a[0]*t,b[1]*(1-t)+a[1]*t,3.5,ivory);g.globalAlpha=1;
     }
   }
   g.restore();
 }
 function hud(game,s,cam){
    const x=W*.5,y=H*.5,i=s[6],k=16+i*32,free=i<0;
    if(game.links&&s[2]===1)network(s,cam);
    wash(0,0,0,H,[[0,'#060503bd'],[.131,'#06040400'],[.79,'#08060400'],[1,'#0807079a']]);
    g.shadowColor='#0c0605';g.shadowBlur=5;
    if(s[2]>=2){
       // Leave the middle of the frame open for the salute.
       const age=game.victory?.age??4;
       const alpha=clamp(age/.34),side=s[2]-2;
       const n=s[4+side],title=!s[4]&&!s[5]?'Draw  ·  No survivors':teams[side]+' victorious';
       g.save();
       g.globalAlpha=alpha;
       if(cam.cinematic){
         g.fillStyle='#080605ed';
         g.fillRect(0,0,W,78);g.fillRect(0,H-51,W,51);
         text(title.toUpperCase(),x,30,23,ivory,3);
         text(n.toLocaleString('en-US')+(n===1?' SURVIVOR':' SURVIVORS'),x,58,12.6,gold,2.1);
         for(const d of [-1,1]){
           gem(x+78*d,57,3,gold);
           line(x+87*d,57,x+134*d,57,'#b78855ac');
         }
       }else{
       wash(0,0,0,172,[[0,'#090606b0'],[.58,'#0906066b'],[1,'#09060600']]);
       text(title,x,56,39,ivory,1.8);
       rule(x,92,190);
       text(n.toLocaleString('en-US')+(n===1?' SURVIVOR':' SURVIVORS'),x,119,14,light,2.1);
       }
       g.globalAlpha=clamp((age-.48)/.52);
       const view=cam.cinematic?'Free camera':'Victory camera';
       text('V   '+view+'       ·       H   Hide HUD       ·       R   Replay       ·       B   Main menu',x,H-26,15.2,light,.86);
       g.restore();g.shadowBlur=0;
       return;
    }
    for(let t=0;t<2;t++){
       const d=t?1:-1;
       text(teams[t].toUpperCase(),x+d*146,31,14,light,2);
       text(String(s[4+t]),x+d*58,30,22,ivory,.6);
       bar(x+(t?21:-214),50,193,s[4+t]/(t?s[0]-s[15]:s[15]),colors[t],!t);
    }
    sigil(x,39,.284);
    text('X   AC-130 Cannon View',42,36,15.4,light,.67,'left');
    if(game.links)text('LOCAL SIGNALS   ·   '+Math.round(s[12])+' CALLS',x,82,13.3,light,1.4);
    if(free){
       text('FREE CAMERA',42,H-73,17,light,2.6,'left');
       text('WASD  Fly    ·    Q / E  Height    ·    Shift  Fast    ·    L  Signals',42,H-39,15.3,ivory,.34,'left');
       text('1   Iron Host      2   Ash Shrine',W-42,H-57,17,ivory,.7,'right');
       text('Esc   Pause',W-42,H-29,14,light,.8,'right');
    }else{
       if(s[k+4]<=0){
           text('Fallen',x,y-30,37,ivory,2);
           text('Taking command of an ally in '+Math.ceil(s[9]),x,y+10,18,light,.6);
       }else{
           const guard=s[k+18]>.32;
           gem(x,y,3.5,guard?'#acf0ee':light,false);
           if(s[k+8]>0&&s[k+8]<.47){
              text(['Chop','Slash','Thrust'][s[k+9]],x,y+35,17,ivory,1.);
              bar(x-41,y+51,82,s[k+13],gold);
           }
           if(s[k+19]<.26)text('Blocked',x,y-52,17,'#9defee',1.5);
           if(s[k+10]<.27){
              const a=g.createRadialGradient(x,y,y*.43,x,y,W*.6);
              a.addColorStop(0,'#820c0600');a.addColorStop(1,'#af150caa');g.globalAlpha=1-s[k+10]/.27;
              g.fillStyle=a;g.fillRect(0,0,W,H);g.globalAlpha=1;
           }
       }
       text(teams[s[k+16]].toUpperCase()+'    /    '+gear[s[k+17]],40,H-86,17,ivory,.9,'left');
       bar(42,H-62,215,s[k+4]/100,'#c45339');bar(42,H-45,215,s[k+5]/100,'#439c91');
       if(s[k+25]<1.66)text('Ally   ·   '+orders[s[k+26]],x,H-91,16,light,.4);
       if(game.notice>0)text(game.message,x,H-129,20,ivory,.9);
       text(s[7]+' kills     '+s[8]+' deaths',W-40,H-63,17,ivory,.6,'right');
       text('0   Free camera      Esc   Pause',W-40,H-35,14,light,.4,'right');
    }
    g.shadowBlur=0;
 }
 return {
    at(x,y,current){if(screen!==current)return -1;const p=hot.find(([a,b,w,h])=>x*canvas.width/innerWidth/k>=a&&x*canvas.width/innerWidth/k<=a+w&&y*canvas.height/innerHeight/k>=b&&y*canvas.height/innerHeight/k<=b+h);return p?p[4]:-1;},
    mobile(game,s,cam,slow,statusHUD){
      k=Math.min(canvas.height/820,canvas.width/1050);W=canvas.width/k;H=canvas.height/k;
      g.setTransform(k,0,0,k,0,0);g.clearRect(0,0,W,H);
      if(game.screen==='play'&&!game.air?.active&&game.hud&&game.links&&s[2]===1)network(s,cam);
      statusHUD.field(game,s,slow,teams,orders);
    },
    draw(game,s,cam){
      k=Math.min(canvas.height/820,canvas.width/1050); W=canvas.width/k; H=canvas.height/k;
      g.setTransform(k,0,0,k,0,0);g.clearRect(0,0,W,H);
      hot=[];screen=game.screen;
      if(game.screen==='custom')drawMuster(game.edit,{g,W,H,k,canvas,text,line,gem,sigil,rule,colors});
      else if(game.screen==='main'||game.screen==='deploy'||game.screen==='kit')menu(game);
      else if(game.screen==='pause')pause(game);
      else if(game.hud&&!game.air?.active)hud(game,s,cam);
    }
 };
}
