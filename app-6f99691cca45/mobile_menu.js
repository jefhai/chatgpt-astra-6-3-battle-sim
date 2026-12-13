import {grounds} from './grounds.js';
import {classes,factions,total} from './muster.js';
import {openField,formationLabel} from './deployment.js';

// One route through the existing selection code for touch and keyboard.
// Rows use the same indices as the canvas menu, including filtered classes.
const maps=[
  ...grounds.map(({name,tag},i)=>[name,tag,i?'arch':'peak']),
  ['Arena Duel','ONE ON ONE','duel']
];
function page(game,local){
  const extra=local?.page(game);
  if(extra)return extra;
  const map=()=>local?local.name(game):grounds[game.map].name;
  switch(game.screen){
    case 'main':return {title:'Astra 6.3',over:'ChatGPT',subtitle:'Battle Sim',rows:maps};
    case 'deploy':{
      const roles=local?.roles(game)||['IRON  ·  CRIMSON','SHELL  ·  SAFFRON'];
      return {
        title:map(),over:'Battlefield',formation:openField(game),
        rows:[
          ['Free camera','WATCH THE BATTLE','eye'],
          ['Join '+factions[0],roles[0],'iron'],
          ['Join '+factions[1],roles[1],'ash'],
          ['Customize armies',game.roster.map(total).join('  vs  ')+'   SOLDIERS','flags'],
          ['AC-130 Cannon View','THERMAL  ·  UNLIMITED AMMO','lens'],
          [local?'Change battleground':'Main menu','','back']
        ]
      };
    }
    case 'kit':{
      const team=game.faction,roster=game.roster[team];
      const rows=classes.map((name,i)=>[name,'','kit'+i,roster[i]]).filter(row=>row[3]>0);
      rows.push(['Back','','back']);
      return {title:factions[team],over:'Choose your soldier',rows};
    }
    case 'pause':return {
      title:'Paused',subtitle:map()+formationLabel(game),rows:[
        ['Resume','','play'],
        ...(game.victory?[[game.victory.movie?'Free camera':'Victory camera','','eye']]:[
          ['Free camera','','eye'],['Join '+factions[0],'','iron'],['Join '+factions[1],'','ash'],['AC-130 Cannon View','','lens']
        ]),
        ['Restart battle','','restart'],['Main menu','','back']
      ]
    };
  }
}

// Engraved marks are kept at a constant stroke width in both orientations.
const marks={
  peak:'M1 19h22L15 9l-2 1-3-1zM7 13l3 1 2-2 2 2 3-1M12 7l-2-4m5 4 2-3M8 8 5 6',
  arch:'M2 17h4v-4Q6 8 12 4q6 4 6 9v4h4M3 16Q3 6 12 2q9 4 9 14M12 5v4l-1 1.5 1 1.5 1-1.5L12 9M2 20q2 1 5 0t5 0 5 0 5 0',
  duel:'M4 3l4 1 11 13-2 2L4 7ZM21 22l-3-4m-3 2 6-6M15 8l2-4 4-1-1 4-4 4M9 14l-4 4 2 2 4-4m-7 6 2-3m-3-5 7 7',
  lens:'M12 2v6m0 8v6M2 12h6m8 0h6M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M11 12h2',
  eye:'M1 12q11-15 22 0-11 15-22 0zM16 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0zM12 11v2',
  iron:'M4 4l8-2 8 2v7q0 6-8 11-8-5-8-11ZM7 8l5 3 5-3M7 12l5 3 5-3M12 11v7',
  ash:'M12 2Q3 5 4 12q7 2 8 10 1-8 8-10Q21 5 12 2ZM12 2v17M6 6l6 5 6-5M6 10l6 4 6-4',
  flags:'M5 22V2m1 1h10l-2 4 2 4H6M18 6h4l-2 4 2 4H10v-2M2 22h6',
  kit0:'M4 5l8-3 8 3v7q-1 6-8 10-7-4-8-10ZM12 5v13M7 9h10',
  kit1:'M12 1l2 4v10h-4V5ZM6 14l6 2 6-2M12 16v6m-2 0h4',
  kit2:'M12 1l4 8-4 3-4-3ZM12 6v17M9 14h6',
  kit3:'M11 3h2v19h-2zM11 6Q6 6 4 2q-4 6 0 11 1-4 7-4M13 6q5 0 7-4 4 6 0 11-1-4-7-4',
  kit4:'M12 1l6 4-2 5-4 3-4-3-2-5zM12 1v21M9 22h6m-6-7h6',
  back:'M10 5l-7 7 7 7M3 12h18',
  restart:'M4 9A9 9 0 1 1 4 16M4 3v6h6',
  play:'M7 4l12 8-12 8Z',
  moon:'M14 2A10 10 0 1 0 22 16 10 10 0 0 1 14 2ZM18 5v5m-2.5-2.5h5',
  compass:'M12 3a9 9 0 1 0 .1 0zM8 17l2-7 7-3-3 7Z',
  crown:'M4 16 2 6l6 5 4-8 4 8 6-5-2 10ZM5 19h14',
  plan:'M2 5l7-2 6 2 7-2v16l-7 2-6-2-7 2zM9 3v16m6-14v16',
  fort:'M3 21V3h3v3h3V3h2v6h2V3h2v3h3V3h3v18h-7v-5a2 2 0 0 0-4 0v5z'
};
function icon(key){
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><path d="'+marks[key]+'"/></svg>';
}
function emblem(local){
  if(local)return '<svg aria-hidden="true" viewBox="-40 -40 80 80" fill="currentColor"><circle cy="-9" r="5"/><path d="M-39-16Q-14-15-1 3Q14-15 39-16Q34-2 4 5L20 6Q11 10 10 21L1 7L0 14L-1 7L-10 21Q-11 10-20 6L-4 5Q-34-2-39-16"/></svg>';
  let rose='<circle r="22" stroke="currentColor" stroke-width="1.5" fill="none"/><circle r="26" stroke="#a88050" fill="none"/>';
  for(let i=0;i<8;i++){
    const r=i%2?19:i%4?32:38,h=i%2?2:4;
    rose+='<g transform="rotate('+45*i+')"><path fill="#ffebbe" d="M0 -'+r+'L-'+h+' -'+h+'L0 0Z"/><path fill="#c18541" d="M0 -'+r+'L'+h+' -'+h+'L0 0Z"/></g>';
  }
  return '<svg viewBox="-40 -40 80 80" aria-hidden="true">'+rose+'<circle r="3.6" fill="#fff0bd"/></svg>';
}
function ranks(mixed){
  const dots=mixed?[3,4,9,7,17,19,25,10,4,18,12,15,20,4,28,20]:[3,6,11,6,19,6,27,6,3,18,11,18,19,18,27,18];
  let body='';
  for(let i=0;i<dots.length;i+=2){
    body+='<path fill="'+(i<8?'#f17a56':'#ffe6a2')+'" d="M'+dots[i]+' '+dots[i+1]+'m0-3 3 3-3 3-3-3z"/>';
  }
  return '<svg aria-hidden="true" viewBox="0 0 31 24">'+body+'</svg>';
}

const style=`
#mobile-menu {
  position:fixed; inset:0; z-index:4; color:#fff1d2; font:17px Georgia,"Times New Roman",serif;
  --gold:#e6be7c; --line:#b184495e; --inset:clamp(14px,4.7vw,38px);
  background:linear-gradient(90deg,#0f0908ed,#120b09ac 36%,#0c070423 72%,transparent);
  user-select:none; -webkit-user-select:none; -webkit-tap-highlight-color:transparent;
  overflow:auto; overscroll-behavior:contain; touch-action:pan-y; scrollbar-width:thin;
}
#mobile-menu[hidden] {display:none}
#mobile-menu * {box-sizing:border-box}
#mobile-menu[data-screen=pause] {background:linear-gradient(90deg,#0e0907ea,#0e08082f),#0e090757}
#mobile-menu .stack {
  display:flex; flex-direction:column; justify-content:center;
  gap:clamp(8px,2.1vh,22px); width:clamp(268px,45vw,370px);
  min-height:100%; margin-left:calc(var(--inset) + env(safe-area-inset-left,0px));
  padding-block:calc(10px + env(safe-area-inset-top,0px)) calc(10px + env(safe-area-inset-bottom,0px));
}
#mobile-menu header {text-align:center; text-shadow:0 2px 7px #0a0605,0 0 18px #170e08; color:var(--gold)}
#mobile-menu header svg {width:clamp(49px,8vh,88px); height:auto; filter:drop-shadow(0 1px 5px #160e09)}
#mobile-menu h1 {margin:4px 0; font-size:clamp(22px,4vh,30px); font-weight:400; letter-spacing:.045em; color:#fff3d5}
#mobile-menu header small {display:block; font-size:12px; letter-spacing:.17em; line-height:1.5; text-transform:uppercase}
#mobile-menu[data-screen=main] header small:first-of-type {text-transform:none; letter-spacing:.22em; font-size:15px}
#mobile-menu[data-screen=main] h1 {text-transform:uppercase; letter-spacing:.09em; font-size:clamp(29px,6.1vh,47px)}
#mobile-menu .rule {display:block; width:87%; height:1px; margin:clamp(12px,2.6vh,24px) auto 3px;
  background:linear-gradient(90deg,transparent,var(--gold) 42%,transparent 48% 52%,var(--gold) 58%,transparent)}
#mobile-menu .rule::before {content:""; display:block; width:6px; height:6px; border:1px solid var(--gold);
  margin:auto; transform:translateY(-3px) rotate(45deg); box-shadow:0 0 6px #d49a5380}
#mobile-menu nav {display:grid; gap:5px}
#mobile-menu button {
  font:inherit; letter-spacing:.012em; color:inherit; cursor:pointer; appearance:none; text-align:left;
  display:flex; align-items:center; position:relative; gap:14px;
  min-height:clamp(48px,8vh,66px); padding:4px 14px;
  border:none; border-block:1px solid var(--line); background:linear-gradient(95deg,#21150edb,#2a1b12b5 60%,#1d120b76);
  text-shadow:0 2px 4px #100907; touch-action:manipulation;
}
#mobile-menu button > svg {color:var(--gold); flex:none; width:23px; height:23px}
#mobile-menu button > span {display:block}
#mobile-menu button small {display:block; font-size:10px; line-height:1.3; letter-spacing:.125em; color:#dfbc87; margin-top:3px}
#mobile-menu button .count {margin-left:auto; color:var(--gold); font-size:14px; white-space:nowrap}
#mobile-menu nav button::after {
  content:""; width:6px; height:6px; border:solid #dbb782bf; border-width:1px 1px 0 0;
  transform:rotate(45deg); margin-left:auto; flex:none;
}
#mobile-menu nav button[data-count]::after {margin-left:0}
#mobile-menu nav button[data-icon=iron] svg {color:#ff9669}
#mobile-menu nav button[data-icon=ash] svg {color:#ffdf81}
#mobile-menu nav button[data-icon=back] {justify-content:center; color:#e7cda4; background:transparent; border-color:transparent; min-height:44px; font-size:16px; gap:8px}
#mobile-menu nav button[data-icon=back] svg {width:18px}
#mobile-menu nav button[data-icon=back]::after {display:none}
#mobile-menu button.active,#mobile-menu button[aria-pressed=true] {
  background:linear-gradient(105deg,#94572791,#5b381ccc 60%,#41261699);
  border-color:#e7be7ac4; box-shadow:inset 2px 0 #edc280;
}
#mobile-menu button:focus-visible {outline:2px solid #ffe9b9; outline-offset:-3px}
#mobile-menu button:active {background:#9c672fcb}
#mobile-menu .formation {display:flex; gap:5px}
#mobile-menu .formation button {justify-content:center; flex:1; min-height:44px; padding:0 4px; gap:9px; font-size:16px; border:1px solid #b392578c}
#mobile-menu .formation button[aria-pressed=true] {border-color:#f5cb86}
#mobile-menu .formation button svg {width:25px}
#mobile-menu .caption {font-size:13px; color:#f7dca8; text-align:center; margin:7px 0 0; text-shadow:0 2px 4px #090505}
#mobile-menu .note {font-size:15px; line-height:1.4; margin:6px 0; color:#f7dca8; text-shadow:0 1px 4px #090505}
#mobile-menu button .chapter {color:var(--gold); width:23px; flex:none; font-size:14px; text-align:center}
#mobile-menu[data-screen=launch] nav button {min-height:46px}
#mobile-menu[data-screen=launch] .note {margin-top:12px; text-align:center; font-size:14px}
@media (orientation:portrait){
  #mobile-menu {
    background:linear-gradient(#0f0808b0,transparent 36%,#0e080654 55%,#0f0908fa);
  }
  #mobile-menu .stack {
    width:auto; max-width:395px; margin:auto; justify-content:flex-start;
    padding:calc(62px + env(safe-area-inset-top,0px)) var(--inset) calc(17px + env(safe-area-inset-bottom,0px));
  }
  #mobile-menu header {margin:0 auto auto}
  #mobile-menu nav button {background-color:#0f090869}
  #mobile-menu section {background:#140b0877}
  #mobile-menu[data-screen=main] header {margin-top:clamp(0px,9vh - 48px,65px)}
  #mobile-menu[data-screen=main] nav {margin-bottom:4vh}
  #mobile-menu[data-screen=main] nav button {min-height:clamp(53px,9.2vh,79px); font-size:20px}
  #mobile-menu[data-screen=main][data-many] nav button {min-height:clamp(46px,7.5vh,62px); font-size:17px}
  #mobile-menu[data-screen=main][data-many] nav {margin-bottom:0}
  #mobile-menu[data-screen=pause] header {margin-top:auto}
  #mobile-menu[data-screen=pause] nav {margin-bottom:auto}
}
@media (orientation:landscape) and (max-height:500px){
  #mobile-menu .stack {gap:7px; padding-block:calc(8px + env(safe-area-inset-top,0px)) calc(8px + env(safe-area-inset-bottom,0px))}
  #mobile-menu header small {font-size:10px}
  #mobile-menu h1 {font-size:21px; margin:0}
  #mobile-menu nav {gap:2px}
  #mobile-menu nav button {min-height:44px; font-size:16px; padding-block:2px}
  #mobile-menu button small {font-size:9px; margin-top:1px}
  #mobile-menu .rule {display:none}
  #mobile-menu .caption {font-size:12px; margin-top:5px}
  #mobile-menu[data-screen=main]:not([data-many]) header svg {width:42px}
  #mobile-menu[data-screen=main]:not([data-many]) h1 {font-size:clamp(28px,8.4vh,40px)}
  #mobile-menu[data-screen=main]:not([data-many]) nav button {min-height:clamp(46px,14.5vh,60px)}
  #mobile-menu[data-screen=main][data-many] header svg {display:none}
  #mobile-menu[data-screen=main][data-many] h1 {font-size:22px}
}
@media (orientation:landscape) and (max-height:416px) {
  #mobile-menu[data-screen=deploy] header small,#mobile-menu[data-screen=deploy] .caption {display:none}
  #mobile-menu[data-screen=deploy] nav button {min-height:43px}
  #mobile-menu[data-screen=pause] .stack {gap:4px}
}
@media (orientation:landscape) and (max-height:370px) {
  #mobile-menu .stack {gap:5px; padding-block:calc(4px + env(safe-area-inset-top,0px)) calc(4px + env(safe-area-inset-bottom,0px))}
  #mobile-menu nav {gap:1px}
  #mobile-menu[data-screen=deploy] header small,#mobile-menu[data-screen=kit] header small,#mobile-menu .caption {display:none}
  #mobile-menu[data-screen=pause] h1 {font-size:18px}
}
`;

export function mobileMenu({local,choose,formation}){
  let root,stack,lastScreen,lastRoster,lastSelection,lastFormation;
  function mount(){
    root=document.createElement('div');
    root.id='mobile-menu';
    root.innerHTML='<style>'+style+'</style><div class="stack"></div>';
    stack=root.lastElementChild;
    document.body.append(root);
    // Compatibility mouse events must never steer the scene under the menu.
    for(const type of ['mousemove','mousedown','mouseup'])root.addEventListener(type,e=>e.stopPropagation());
    root.addEventListener('click',e=>{
      const target=e.target.closest('button');
      if(!target||root.hidden)return;
      if(target.dataset.formation)formation(target.dataset.formation==='sparse');
      else choose(Number(target.dataset.choice));
    });
  }
  function render(game,model){
    root.dataset.screen=game.screen;
    root.toggleAttribute('data-many',model.rows.length>4);
    stack.replaceChildren();
    function append(parent,tag,text){
      const node=document.createElement(tag);
      if(text!=null)node.textContent=text;
      parent.append(node);
      return node;
    }
    const heading=append(stack,'header');
    if(game.screen==='main')heading.innerHTML=emblem(local);
    if(model.over)append(heading,'small',model.over);
    append(heading,'h1',model.title);
    if(model.subtitle)append(heading,'small',model.subtitle);
    if(model.note)append(heading,'p',model.note).className='note';
    append(heading,'i').className='rule';
    if(model.formation){
      const box=append(stack,'section');
      box.setAttribute('aria-label','Deployment');
      const options=append(box,'div');
      options.className='formation';
      for(const label of ['Head-on','Sparse']){
        const button=append(options,'button');
        button.dataset.formation=label.toLowerCase();
        button.innerHTML=ranks(label==='Sparse')+label;
      }
      append(box,'p').className='caption';
    }
    const nav=append(stack,'nav');
    nav.setAttribute('aria-label',model.title);
    model.rows.forEach(([label,caption,mark,count],i)=>{
      if(model.section?.start===i)append(nav,'p',model.section.label).className='note';
      const button=append(nav,'button');
      button.dataset.choice=i;button.dataset.icon=mark;
      button.setAttribute('aria-label',label);
      if(marks[mark])button.innerHTML=icon(mark);
      else append(button,'span',mark).className='chapter';
      const title=append(button,'span',label);
      if(caption)append(title,'small',caption);
      if(count){
        button.dataset.count=count;
        append(button,'span','× '+count).className='count';
      }
    });
    root.scrollTop=0;
    lastSelection=lastFormation=null;
  }
  function hide(){
    if(root&&!root.hidden)root.hidden=true;
    lastScreen=null;
    return false;
  }
  return function update(game,s,visible){
    const screen=visible?game.screen:null;
    if(!screen||screen==='play'||screen==='custom')return hide();
    if(screen!==lastScreen||game.roster!==lastRoster){
      const model=page(game,local);
      if(!model)return hide();
      if(!root)mount();
      root.hidden=false;
      render(game,model);
      lastScreen=screen;lastRoster=game.roster;
    }
    if(lastSelection!==game.choice){
      for(const button of stack.querySelectorAll('[data-choice]')){
        button.classList.toggle('active',Number(button.dataset.choice)===game.choice);
      }
      lastSelection=game.choice;
    }
    if(lastFormation!==game.sparse&&screen==='deploy'&&openField(game)){
      for(const button of stack.querySelectorAll('[data-formation]')){
        button.setAttribute('aria-pressed',String((button.dataset.formation==='sparse')===game.sparse));
      }
      stack.querySelector('.caption').textContent=game.sparse?'Mixed groups and lone soldiers':'Two armies in opposing ranks';
      lastFormation=game.sparse;
    }
    return true;
  };
}
