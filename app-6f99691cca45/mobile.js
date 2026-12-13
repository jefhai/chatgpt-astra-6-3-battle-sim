// Touch and keyboard feed the same simulation. Keep precision-pointer laptops
// on the desktop layout unless touch is their primary input.
export const touchDevice=!!(globalThis.matchMedia?.('(pointer: coarse)').matches||
  (globalThis.navigator?.maxTouchPoints>0&&!globalThis.matchMedia?.('(pointer: fine)').matches));

export function fitMobile(world,hud){
  world.dataset.mobile='1';
  const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight);
  // The targeting view is expensive. Keep text at a separate, sharper scale.
  for(const layer of [world,hud]){
    const d=Math.min(devicePixelRatio||1,Math.sqrt((layer===world?1048576:2073600)/(w*h)),2048/Math.max(w,h));
    layer.width=Math.max(1,Math.round(w*d));
    layer.height=Math.max(1,Math.round(h*d));
  }
}
export function mobileView(cam){
  if(!touchDevice||innerWidth>=innerHeight)return cam;
  // Recover horizontal vision when playing vertically without a fisheye lens.
  const factor=Math.min(1.7,Math.pow(innerHeight/innerWidth,.6));
  return {...cam,fov:Math.min(96,360/Math.PI*Math.atan(factor*Math.tan(cam.fov*Math.PI/360)))};
}

// Artwork is drawn at device resolution. Each icon has a separate hit area.
const symbols={
  fire:['Fire cannon','M12 1v6m0 10v6M1 12h6m10 0h6M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0'],
  zoom:['Cycle zoom','M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6m-11-14v6M7 10h6'],
  exit:['Exit cannon view','M3 12h17M10 5l-7 7 7 7M20 5v14'],
  pause:['Pause','M8 6v12M16 6v12',3.6],
  view:['Change camera','M1.8 12Q12 -3.5 22.2 12Q12 27.5 1.8 12ZM15.5 12a3.5 3.5 0 1 1-7 0a3.5 3.5 0 0 1 7 0Z'],
  slow:['Slow motion','M3 12a9 9 0 1 0 9-9M12 6v6l4 2M7 4H3v4M3 4l5 5'],
  follow:['Follow the action','M2 9V3h6M16 3h6v6M22 15v6h-6M8 21H2v-6M10 8l6 4-6 4Z'],
  links:['Show allied signals','M6 15l5-8m2 0 5 8M5 15a2.5 2.5 0 1 0 .1 0M19 15a2.5 2.5 0 1 0 .1 0M12 2a2.5 2.5 0 1 0 .1 0'],
  attack:['Attack • hold to charge, swipe to aim','M7.5 13.5 17 4l4-1-1 4-9.5 9.5M5 11l8 8M9 15l-5 5M2.5 18.5l3 3M10 14l8-8',1.45],
  guard:['Hold to guard','M12 2.5Q16 5 20 5v6q0 6-8 10.5Q4 17 4 11V5q4 0 8-2.5ZM12 6v12M8 8v3q0 3 4 6'],
  jump:['Jump','M12 17V3M5 10l7-7 7 7M4 21h16'],
  rise:['Fly up','M5 12l7-7 7 7M5 19l7-7 7 7'],
  drop:['Fly down','M5 5l7 7 7-7M5 12l7 7 7-7'],
  map:['Toggle map','M2 5l6-2 8 2 6-2v16l-6 2-8-2-6 2ZM8 3v16M16 5v16'],
  use:['Interact','M9 12V4a1.5 1.5 0 0 1 3 0v7-3a1.5 1.5 0 0 1 3 0v4-3a1.5 1.5 0 0 1 3 0v4-2a1.5 1.5 0 0 1 3 0v4l-3 6H9l-6-8q0-3 3-1l3 3Z'],
  heal:['Drink potion','M9 3h6M10 3v5a7 7 0 1 0 4 0V3M9 15h6M12 12v6'],
  shove:['Shove','M2 8h8V5l7 7-7 7v-3H2M21 5v14'],
  heavy:['Heavy attack','M4 10l9-7 6 7-9 7ZM12 14l7 8M9 6l6 7M3 17H1M5 20H2']
};
const styles=`
#touch-pad{
  --gap:clamp(9px,1.6vw,20px);
  --size:clamp(44px,12.4vmin,58px);
  --step:calc(var(--size) + 7px);
  --edge:clamp(8px,3vmin,20px);
  --foot:clamp(13px,5.8vmin,42px);
  --stick:clamp(96px,28vmin,142px);
  position:fixed;z-index:2;pointer-events:none;color:#ffebbc;
  inset:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  -webkit-touch-callout:none;user-select:none;-webkit-user-select:none;
}
#touch-pad[hidden],#touch-pad [hidden]{display:none}
#touch-pad button,#move-stick{
  position:absolute;display:grid;place-items:center;pointer-events:auto;touch-action:none;
  cursor:pointer;padding:0;-webkit-tap-highlight-color:transparent;
  appearance:none;color:inherit;box-sizing:border-box;border-radius:50%;
  width:var(--size);height:var(--size);border:1px solid #dfbc7aad;
  background:radial-gradient(ellipse at 48% 0%,#463322c7,#100b08a6 74%);
  box-shadow:0 2px 7px #05020252,inset 0 0 0 3px #160f0e82,inset 0 0 0 4px #bd8c4b59
}
#touch-pad button.held,#touch-pad button[aria-pressed=true]{color:#fff6d8;background:#825322eb;border-color:#ffe097;box-shadow:inset 0 0 0 3px #38221294,0 0 12px #e8a85688}
#touch-pad svg{width:52%;height:52%;pointer-events:none;filter:drop-shadow(0 1px 2px #140704c9)}
#touch-pad .small{width:44px;height:44px;opacity:.91}
#pad-pause{left:var(--gap);top:var(--gap)}
#pad-map{left:calc(var(--gap) + 50px);top:var(--gap)}
#pad-view{right:var(--gap);top:calc(var(--gap) + 51px)}
#pad-slow{left:var(--gap);top:calc(var(--gap) + 51px)}
#pad-links{left:calc(var(--gap) + 50px);top:calc(var(--gap) + 51px)}
#pad-follow{right:calc(var(--gap) + 50px);top:calc(var(--gap) + 51px)}
#move-stick{left:calc(1.7 * var(--edge));bottom:var(--foot);width:var(--stick);height:var(--stick);background:radial-gradient(#11090455,#190f0840 59%,#180c0680);border:1px solid #eac79280}
#move-stick i{position:absolute;width:43%;height:43%;border-radius:50%;border:1px solid #f5d69ccf;background:radial-gradient(ellipse at 50% 20%,#d9ae72bf,#644128b8 67%,#170e06ad);box-shadow:0 2px 5px #0006,inset 0 0 0 3px #23140773;will-change:transform}
#move-stick.running i{border-color:#fff2b7;box-shadow:0 0 9px #f5cd81aa}
#move-stick:before,#move-stick:after{content:"";position:absolute;inset:7px;clip-path:polygon(44% 6%,50% 0,56% 6%,50% 4%,44% 6%,44% 94%,50% 96%,56% 94%,50% 100%,44% 94%);background:#ffdea0ca}
#move-stick:after{transform:rotate(90deg)}
#touch-pad #pad-attack{width:calc(1.39 * var(--size));height:calc(1.39 * var(--size));right:var(--edge);bottom:calc(var(--foot) + .42 * var(--step));border-color:#efc47edb;background-color:#64382154}
#touch-pad[data-mode=air]{--foot:clamp(14px,5vmin,32px);color:#ebf6f3}
#touch-pad[data-mode=air] button,#touch-pad[data-mode=air] #move-stick{border-color:#edf7f4a8;background-color:#101819b5;box-shadow:inset 0 0 0 3px #061112a6,inset 0 0 0 4px #f1fffe47}
#touch-pad[data-mode=air] button.held,#touch-pad[data-mode=air] button[aria-pressed=true]{background:#804421de;color:#ffe9b4}
#touch-pad #pad-fire{width:calc(1.48 * var(--size));height:calc(1.48 * var(--size));bottom:var(--foot);right:calc(var(--edge) + 5px)}
#pad-zoom{right:calc(var(--edge) + 5px + .24 * var(--size));bottom:calc(var(--foot) + var(--size) * 1.48 + 10px)}
#pad-exit{right:var(--gap);top:calc(var(--gap) + 51px)}
#pad-guard{right:calc(var(--edge) + 1.32 * var(--step));bottom:var(--foot)}
#pad-jump{right:calc(var(--edge) + 1.32 * var(--step));bottom:calc(var(--foot) + var(--step))}
#pad-rise,#pad-drop{right:calc(var(--edge) + .45 * var(--step));bottom:var(--foot)}
#pad-rise{bottom:calc(var(--foot) + var(--step))}
#pad-use,#pad-heal,#pad-shove,#pad-heavy{right:var(--edge);bottom:calc(var(--foot) + 2 * var(--step))}
#pad-heal{right:calc(var(--edge) + var(--step))}
#pad-shove,#pad-heavy{right:calc(var(--edge) + 2.32 * var(--step));bottom:calc(var(--foot) + .55 * var(--step))}
#pad-heavy{bottom:calc(var(--foot) + 1.55 * var(--step))}
@media(min-width:480px) and (max-height:480px){
  #touch-pad{--foot:clamp(10px,4vh,18px)}
  #pad-exit,#pad-view{right:calc(var(--gap) + 51px);top:var(--gap)}
  #pad-follow{right:calc(var(--gap) + 51px);top:calc(var(--gap) + 50px)}
  #pad-slow{left:calc(var(--gap) + 51px);top:var(--gap)}
  #pad-links{left:var(--gap)}
}
`;

export function mobileControls({swing,look,action,zoom}){
  const root=document.createElement('div'),style=document.createElement('style');
  style.textContent=styles;document.head.append(style);
  root.id='touch-pad';root.hidden=true;
  root.innerHTML='<div id="move-stick" role="group" aria-label="Move, push to edge to sprint"><i></i></div>';
  const stick=root.firstElementChild,knob=stick.firstElementChild,buttons={};
  for(const [id,[label,path,width=1.7]] of Object.entries(symbols)){
    const b=buttons[id]=document.createElement('button');
    b.type='button';b.id='pad-'+id;b.dataset.pad=id;b.setAttribute('aria-label',label);
    if(['view','pause','links','slow','map','follow','exit'].includes(id))b.className='small';
    b.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
    root.append(b);
  }
  document.body.append(root);
  const pointers=new Map(),held=new Set();
  let mode='',layout='',right=0,forward=0,sprint=false;
  function center(){
    right=forward=0;sprint=false;
    knob.style.transform='';stick.classList.remove('running');
  }
  function reset(){
    pointers.clear();held.clear();center();swing.reset();
    for(const b of Object.values(buttons))b.classList.remove('held');
  }
  function show(next,extra=false){
    const key=next+Number(!!extra);
    if(layout===key)return;
    reset();layout=key;mode=next;
    root.hidden=!mode;root.dataset.mode=mode;
    if(!mode)return;
    const ids=['pause'];
    if(mode==='campaign'||mode==='map')ids.push('map');
    else if(mode==='air')ids.push('zoom','fire','exit','slow','links');
    else ids.push('view');
    if(mode==='campaign'){
      ids.push('use','heal','shove');
      if(extra)ids.push('heavy');
    }
    if(['fight','duel','campaign'].includes(mode))ids.push('attack','guard','jump');
    if(['fly','roam'].includes(mode))ids.push('rise','drop');
    if(['fly','fight','watch'].includes(mode))ids.push('slow','links');
    if(extra&&['fly','watch'].includes(mode))ids.push('follow');
    stick.hidden=['movie','watch','map','fallen'].includes(mode);
    for(const [id,b] of Object.entries(buttons))b.hidden=!ids.includes(id);
  }
  function steer(p,x,y){
    const dx=x-p.cx,dy=y-p.cy,n=Math.hypot(dx,dy),t=n/p.r;
    const gain=Math.min(1,Math.max(0,(t-.13)/.69))/(n||1);
    right=dx*gain;forward=-dy*gain;
    sprint=t>=.98;stick.classList.toggle('running',sprint);
    const k=Math.min(1,p.r/(n||1));
    knob.style.transform=`translate(${dx*k}px,${dy*k}px)`;
  }
  function press(e){
    if(!mode||e.button!==0)return;
    const world=e.currentTarget.id==='world';
    if(world&&e.pointerType==='mouse')return;
    e.preventDefault();
    const x=e.clientX,y=e.clientY;
    let id=e.target.closest('[data-pad]')?.dataset.pad;
    let rect;
    if(!id&&!stick.hidden){
      rect=stick.getBoundingClientRect();
      if(x<=rect.right+18&&y>=rect.top-20)id='stick';
    }
    if(!id){
      if(stick.hidden)return;
      id=zoom&&held.has('look')?'pinch':'look';
    }
    if(held.has(id))return;
    const p={id,x,y};
    held.add(id);pointers.set(e.pointerId,p);
    buttons[id]?.classList.add('held');
    if(id==='stick'){
      p.cx=rect.left+rect.width/2;p.cy=rect.top+rect.height/2;p.r=rect.width*.35;
      steer(p,x,y);
    }else if(id==='attack')swing.press(e.timeStamp);
    else if(!['guard','rise','drop','look'].includes(id))action(id);
  }
  function move(e){
    const p=pointers.get(e.pointerId);
    if(!p)return;
    const dx=e.clientX-p.x,dy=e.clientY-p.y;
    p.x=e.clientX;p.y=e.clientY;
    if(p.id==='stick')steer(p,p.x,p.y);
    // A second finger in open space adjusts the camera distance. Neither
    // joystick nor combat contacts participate in the pinch.
    if((p.id==='look'||p.id==='pinch')&&held.has('pinch')){
      for(const other of pointers.values()){
        if(other===p||!['look','pinch'].includes(other.id))continue;
        const a=other.x-p.x,b=other.y-p.y;
        zoom(Math.hypot(a+dx,b+dy)-Math.hypot(a,b));
        return;
      }
    }
    // Once the swing is selected, the same thumb can track the opponent.
    const turn=p.id==='attack'?swing.move(dx,dy,e.timeStamp):
      ['look','pinch','guard'].includes(p.id)?1:0;
    if(turn&&(['look','pinch'].includes(p.id)||(!held.has('look')&&!held.has('pinch')))){
      const k=3.1*turn/Math.min(640,innerWidth,innerHeight);
      look(dx*k,dy*k*.82);
    }
  }
  function end(e){
    const p=pointers.get(e.pointerId);
    if(!p)return;
    if(e.type==='pointerup'&&p.id==='attack')move(e);
    pointers.delete(e.pointerId);held.delete(p.id);
    buttons[p.id]?.classList.remove('held');
    if(p.id==='stick')center();
    if(p.id==='attack')e.type==='pointercancel'?swing.reset():swing.release();
  }
  root.addEventListener('pointerdown',press);
  document.querySelector('#world').addEventListener('pointerdown',press);
  for(const event of ['mousedown','mousemove','mouseup','contextmenu'])root.addEventListener(event,e=>{e.preventDefault();e.stopPropagation();});
  addEventListener('pointermove',move);
  addEventListener('pointerup',end);
  addEventListener('pointercancel',end);
  for(const event of ['blur','resize','pagehide'])addEventListener(event,reset);
  document.addEventListener('visibilitychange',reset);
  return {show,reset,
    toggle(id,on){
      const b=buttons[id],v=String(!!on);
      if(b.getAttribute('aria-pressed')!==v)b.setAttribute('aria-pressed',v);
    },
    get right(){return right;},get forward(){return forward;},get sprint(){return sprint;},
    get height(){return Number(held.has('rise'))-Number(held.has('drop'));},
    get fire(){return held.has('fire');},get guard(){return held.has('guard');},get heavy(){return held.has('heavy');}
  };
}
