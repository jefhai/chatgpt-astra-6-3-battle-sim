// Small-screen combat readouts share the game's transparent HUD layer.
const cream='#ffedc7',gold='#e3b770',red='#e1694c',teal='#71c6b1';
const swings=['Chop','Slash','Thrust'];
export function mobileHUD(canvas,touch){
  const c=canvas.getContext('2d');
  let x,y,w,h,top,space;
  const pad=document.getElementById('touch-pad');
  function start(clear=true){
    w=innerWidth;h=innerHeight;x=w/2;y=h/2;
    c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    c.globalAlpha=1;c.letterSpacing='0px';
    if(clear)c.clearRect(0,0,w,h);
    if(pad.hidden)return;
    top=pad.offsetTop+Math.min(20,Math.max(9,w*.016));
    const safe=Math.max(pad.offsetLeft,w-pad.offsetLeft-pad.offsetWidth);
    space=Math.max(96,Math.min(350,w-2*(safe+(h<=480&&w>=480?113:60))));
    c.textAlign='center';c.textBaseline='middle';c.shadowColor='#0a0502';c.shadowBlur=4;
  }
  function text(t,u,v,size=14,ink=cream,max=w-24){
    c.font='bold '+size+'px Georgia,serif';
    c.fillStyle=ink;c.fillText(t,u,v,max);
  }
  function bar(l,t,width,n,color,height=4,reverse=false){
    const fill=Math.min(1,Math.max(0,n))*width;
    c.fillStyle='#110807d4';c.fillRect(l-1,t-1,width+2,height+2);
    c.fillStyle=color;c.fillRect(l+(reverse?width-fill:0),t,fill,height);
  }
  function ribbon(message,line=0){
    const v=top+(h<=480?79:114)+line*19;
    const width=Math.min(h<=480?w-130:w-32,352);
    c.font='14px Georgia,serif';
    const r=Math.min(width,c.measureText(message).width+20)/2;
    const g=c.createLinearGradient(x-r-15,v,x+r+15,v);
    g.addColorStop(0,'#10090500');g.addColorStop(.19,'#100905bd');g.addColorStop(.81,'#100905bd');g.addColorStop(1,'#10090500');
    c.fillStyle=g;c.fillRect(x-r-15,v-11,2*r+30,22);
    c.fillStyle=cream;c.fillText(message,x,v,width);
  }
  function meters(health,stamina,hit,guard,blocked,style,charge,broken=false){
    if(hit<.29||health<22){
      const haze=c.createRadialGradient(x,y,Math.min(x,y)*.5,x,y,Math.max(x,y));
      haze.addColorStop(0,'#85090000');haze.addColorStop(1,'#a92010');
      c.globalAlpha=hit<.29?.6*(1-hit/.29):.22;
      c.fillStyle=haze;c.fillRect(0,0,w,h);c.globalAlpha=1;
    }
    const half=Math.min(86,space*.48);
    bar(x-half,top+42,2*half,health/100,red,6);
    bar(x-half,top+51,2*half,stamina/100,teal,3);
    c.save();c.translate(x,y);c.rotate(Math.PI/4);
    c.lineWidth=1.5;c.strokeStyle=guard?'#aaffed':cream;
    c.strokeRect(-2.6,-2.6,5.2,5.2);c.restore();
    if(broken)text('Guard broken',x,y+25,14,red);
    else if(blocked)text('Blocked',x,y+25,14,'#aaffed');
    else if(style!=null){
      text(swings[style],x,y+25,14);bar(x-30,y+36,60,charge,gold,3);
    }
  }
  function field(game,s,slow,labels,orders){
    const victory=game.victory,siege=game.siege,i=s[6],k=16+32*i;
    const dead=i>=0&&s[k+4]<=0;
    if(game.screen==='play'&&game.air?.active){
      touch.show('air');touch.toggle('slow',slow<1);touch.toggle('links',game.links);
      return;
    }
    const mode=game.screen!=='play'?'':victory?(victory.movie?'movie':'roam'):
      game.director||siege?.follow?'watch':dead?'fallen':i<0?'fly':'fight';
    touch.show(mode,!!siege);
    touch.toggle('slow',slow<1);touch.toggle('links',game.links);touch.toggle('follow',siege?.follow);
    if(!mode||!game.hud)return;
    start(false);
    if(victory){
      const side=s[2]-2;
      text(!s[4]&&!s[5]?'Draw  ·  No survivors':labels[side]+' victorious',x,top+12,21,cream,space);
      text(s[4+side]+' standing',x,top+36,14,gold,space);
      return;
    }
    const half=space/2-7;
    for(let t=0;t<2;t++){
      const total=t?s[0]-s[15]:s[15],u=x+(t?1:-1)*(half/2+7);
      text(labels[t]+'  '+s[4+t],u,top+12,15,cream,half+1);
      bar(u-half/2,top+25,half,s[4+t]/total,t?'#f8d186':red,4,!t);
    }
    if(dead){text('Taking command in '+Math.max(1,Math.ceil(s[9])),x,y,17);return;}
    if(i<0){
      if(game.links)text(Math.round(s[12])+' local calls',x,top+44,13,gold,space);
      else if(s[1]<5&&!game.director&&!siege?.follow)text('Pause to join an army',x,top+44,14,cream,space);
      return;
    }
    const charge=s[k+8]>0&&s[k+8]<.47;
    meters(s[k+4],s[k+5],s[k+10],s[k+18]>.32,s[k+19]<.26,charge?s[k+9]:null,s[k+13]);
    if(game.notice>0)ribbon(game.message);
    else if(s[k+25]<1.66&&orders[s[k+26]])ribbon('Ally  ·  '+orders[s[k+26]]);
  }
  function arena(game,s){
    const finished=s[0]>=2;
    touch.show(!game.active||game.paused||finished?'':'duel');
    start();
    if(pad.hidden)return;
    if(s[0]===1){
      text('Champion',x,top+12,15,cream,space);
      bar(x-space*.35,top+25,space*.7,s[28]/100,gold,5);
    }else{
      text('Walk through the gate',x,top+19,15,cream,space);
    }
    const charging=s[16]>0&&s[16]<.7;
    meters(s[12],s[13],s[18],s[40]>.5,s[41]<.22,charging?s[17]:null,s[21],s[43]>0);
    if(!s[0]&&game.intro>0)ribbon('Drag the scene to look around');
  }
  return {arena,field};
}

// Arena results wait for the same reset window as the simulation.
export function duelMenu(choose){
  const root=document.createElement('div'),style=document.createElement('style');
  style.textContent=`
  #duel-dialog{position:fixed;inset:0;display:grid;place-items:center;z-index:4;overflow:auto;overscroll-behavior:contain;
    background:linear-gradient(#110b0714,#12090773 25%,#110904b8 53%,#11080734);color:#ffe8ba;
    text-align:center;text-shadow:0 2px 6px #000;font:16px Georgia,serif;user-select:none}
  #duel-dialog[hidden]{display:none}
  #duel-dialog section{padding:calc(22px + env(safe-area-inset-top)) 16px calc(22px + env(safe-area-inset-bottom))}
  #duel-dialog small{color:#ebc589;letter-spacing:.2em;font-size:13px}
  #duel-dialog h1{font:normal clamp(30px,6vmin,48px) Georgia,serif;margin:8px 0;letter-spacing:.05em}
  #duel-dialog p{font-size:15px;line-height:1.5;margin:0 auto 20px;max-width:23em}
  #duel-dialog button{display:block;margin:8px auto 0;cursor:pointer;font:17px Georgia,serif;background:#130d09b0;min-width:220px;
    min-height:46px;border:1px solid #bc945a8c;box-shadow:inset 0 0 0 3px #120b0885;touch-action:manipulation;color:#ffeaca}
  #duel-dialog button:first-of-type{background:linear-gradient(115deg,#51311bea,#2c1b12f2);border-color:#e1b970}
  #duel-dialog button:active{background:#734427}`;
  document.head.append(style);
  root.id='duel-dialog';root.hidden=true;
  root.innerHTML='<section><small></small><h1></h1><p></p><button id="duel-play"></button><button id="duel-home">Main menu</button></section>';
  const [tag,title,note,play,home]=root.firstChild.children;
  document.body.append(root);
  let page;
  home.onclick=()=>choose('home');
  play.onclick=()=>choose(page==='Fight again'?'restart':'start');
  return (game,s)=>{
    const next=game.paused?'Resume':!game.active?'Enter arena':s[0]>=2&&s[1]>=1?'Fight again':'';
    if(page===next)return;
    page=next;root.hidden=!page;
    if(!page)return;
    tag.textContent=!game.active?'READY ROOM':'ARENA DUEL';
    title.textContent=game.paused?'Paused':!game.active?'Arena Duel':s[0]===2?'Victory':'Defeat';
    note.textContent=game.active&&!game.paused?'Return to the ready room.':'Swipe the sword to choose a swing. Hold the shield to block.';
    play.textContent=page;
  };
}
