// A separate layer keeps the speaker reachable during loading and with the
// combat HUD hidden. The game owns pointer release and its own pause state.
const channels = [
  ['master','Master'], ['music','Music'], ['voices','Voices'], ['cheers','Victory cheers'],
  ['footsteps','Footsteps'], ['swings','Swings'], ['combat','Impacts'], ['signals','Bells & gates'],
  ['items','Items'], ['wind','Wind'], ['fire','Fire'], ['water','Water']
];
const style = `
#audio-ui {
  --edge:clamp(9px,1.6vw,20px); --brass:#d7ad6e; --pale:#ffebbc;
  position:fixed; z-index:20;
  inset:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); pointer-events:none; color:#f3dfbc;
  font:16px Georgia,"Times New Roman",serif; user-select:none;
}
#audio-ui * {box-sizing:border-box}
#audio-ui [hidden] {display:none}
#audio-ui button {
  cursor:pointer; background:none; border:0; color:inherit; font:inherit;
  padding:0; touch-action:manipulation; display:flex; align-items:center; justify-content:center;
}
#audio-ui :focus-visible {outline:1px solid #ffe7ad; outline-offset:3px}
#audio-ui svg {display:block; pointer-events:none}
#audio-ui #audio-toggle {
  pointer-events:auto; position:absolute; top:var(--edge); right:var(--edge);
  width:44px; height:44px; border-radius:50%; border:1px solid #cea268bd;
  background:radial-gradient(ellipse at 45% 0%,#443122e8,#100c09e8 80%);
  box-shadow:0 2px 9px #0006,inset 0 0 0 3px #160f0ece,inset 0 0 0 4px #b588463d;
  color:var(--pale);
}
#audio-ui #audio-toggle:hover, #audio-ui #audio-toggle[aria-expanded=true] {
  color:#fff4da; border-color:var(--pale); background:#483220;
}
#audio-ui .silence, #audio-ui.quiet .wave {display:none}
#audio-ui.quiet .silence {display:inline; color:#ff9471}
#audio-ui .hint {
  font:12px Georgia,serif; color:var(--pale); letter-spacing:1px;
  pointer-events:none; position:absolute; right:calc(100% + 7px); padding:3px 5px;
  background:#140e0bcb; border:1px solid #d5ae6966; opacity:0;
}
#audio-toggle:hover .hint,#audio-toggle:focus-visible .hint,#audio-ui.locked .hint {opacity:1}
#audio-ui.open {pointer-events:auto; background:linear-gradient(90deg,transparent 35%,#08050333)}
#audio-panel {
  position:absolute; right:var(--edge); top:calc(var(--edge) + 53px);
  width:min(346px,100% - 2 * var(--edge)); max-height:calc(100% - 2 * var(--edge) - 53px);
  display:flex; flex-direction:column; padding:0 18px; pointer-events:auto;
  background:radial-gradient(ellipse at 25% -15%,#44332580,transparent 64%),
    linear-gradient(120deg,#1b140ff7,#100c0af7 72%);
  border:1px solid #aa804c; box-shadow:0 9px 36px #0009,inset 0 0 0 3px #100b09,inset 0 0 0 4px #98784947;
}
#audio-panel header,#audio-panel footer {display:flex; align-items:center; flex:none; gap:12px}
#audio-panel header {height:54px}
#audio-panel h2 {font:18px Georgia,serif; letter-spacing:3px; margin:0; color:var(--pale); text-transform:uppercase}
#audio-panel header::after {
  content:""; order:1; height:1px; flex:auto; background:linear-gradient(90deg,#b28a50,#b28a5022)
}
#audio-panel header h2::after {
  display:inline-block; content:""; width:5px; height:5px; margin:0 -11px 4px 10px;
  border:1px solid #d9ad63; transform:rotate(45deg);
}
#audio-ui #audio-close {order:2; width:34px; height:34px; margin-right:-7px; color:var(--brass)}
#audio-panel .levels {overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; scrollbar-color:#996f43 #190e08}
#audio-panel label {
  display:grid; grid-template-columns:104px 1fr 40px; gap:8px; align-items:center;
  height:clamp(32px,4.45vh,37px); font-size:15px;
}
#audio-panel .overall {
  color:var(--pale); font-size:17px; height:44px; margin-bottom:6px;
  border-block:1px solid #c59d5e52; background:linear-gradient(90deg,transparent,#e7b66710,transparent)
}
#audio-panel .environment {border-top:1px solid #c59d5e40; margin-top:5px; padding-top:4px}
#audio-panel label:focus-within,#audio-panel label:hover {color:#fff8e3}
#audio-panel .amount {text-align:right; color:var(--brass); font:13px Georgia,serif; font-variant-numeric:tabular-nums}
#audio-panel .overall .amount {color:var(--pale)}
#audio-panel input[type=range] {
  margin:0; width:100%; height:28px; min-width:0; cursor:pointer; appearance:none;
  background:linear-gradient(90deg,#bf8848,#f3d599 var(--level),#574332 var(--level)) center / 100% 3px no-repeat;
  touch-action:none;
}
#audio-panel input::-webkit-slider-thumb {
  appearance:none; width:11px; height:11px; background:#edc586; transform:rotate(45deg);
  border:1px solid #ffe8bd; box-shadow:inset 0 0 0 2px #8b5830,0 0 0 1px #26170d;
}
#audio-panel input::-moz-range-thumb {
  width:10px; height:10px; border-radius:0; background:#edc586; transform:rotate(45deg);
  border:1px solid #ffe8bd; box-shadow:inset 0 0 0 2px #8b5830,0 0 0 1px #26170d;
}
#audio-panel input:hover,#audio-panel input:focus-visible {filter:brightness(1.22)}
#audio-panel footer {justify-content:space-between; border-top:1px solid #bd96565e; height:52px; margin-top:6px}
#audio-ui footer button {height:35px; padding:0 6px; font-size:15px; letter-spacing:.3px; gap:9px; color:var(--brass)}
#audio-ui #audio-mute {margin-left:-5px; color:var(--pale)}
#audio-ui #audio-reset {margin-right:-5px}
#audio-ui #audio-panel button:hover {color:white}
@media(pointer:coarse){
  #audio-ui .hint{display:none}
  #audio-ui input[type=range]{height:37px}
  #audio-panel .levels{touch-action:pan-y}
}
@media(max-width:365px),(max-height:615px) {
  #audio-panel {padding:0 14px}
  #audio-panel label {height:30px; font-size:14px; grid-template-columns:88px 1fr 36px; gap:6px}
  #audio-panel .overall {height:36px; font-size:16px; margin-bottom:3px}
  #audio-panel header,#audio-panel footer {height:43px}
  #audio-panel .amount {font-size:12px}
}
@media(max-height:290px) {
  #audio-panel {top:var(--edge); right:calc(var(--edge) + 51px); max-height:calc(100% - 2 * var(--edge)); width:min(326px,100% - 2 * var(--edge) - 51px)}
}
`;

const speaker = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"
  fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7">
  <path d="M2.5 9h4L12 4.5v15L6.5 15h-4z" fill="currentColor" stroke-width="1"/>
  <path class="wave" d="M15.4 8.3a5.4 5.4 0 0 1 0 7.4m3-10.4a9.4 9.4 0 0 1 0 13.4"/>
  <path class="silence" d="m16 9 6 6m0-6-6 6"/></svg>`;

export function soundControls(sound,mode,release) {
  const muteKey=mode==='campaign'?'KeyN':'KeyM';
  const rows=channels.filter(([key])=>{
    if(key==='water'||key==='cheers')return mode==='field';
    return key!=='items'||mode==='campaign';
  });
  const root=document.createElement('div');
  root.id='audio-ui';
  root.innerHTML=`<style>${style}</style>
    <button id="audio-toggle" aria-label="Sound settings" aria-controls="audio-panel"
      aria-keyshortcuts="F2" title="Sound settings (F2)" aria-expanded="false">
      <span class="hint" aria-hidden="true">F2</span>${speaker}
    </button>
    <section id="audio-panel" hidden role="dialog" aria-labelledby="audio-heading">
      <header><h2 id="audio-heading">Sound</h2>
        <button id="audio-close" aria-label="Close sound settings" title="Close (Esc)">
          <svg aria-hidden="true" viewBox="0 0 20 20" width="19" height="19" stroke="currentColor" stroke-width="1.5">
            <path d="M3 3L17 17M17 3L3 17"/>
          </svg>
        </button>
      </header>
      <div class="levels">${rows.map(([key,title])=>`
        <label class="${key==='master'?'overall':key==='wind'?'environment':''}">
          ${title}<input type="range" min="0" max="100" id="audio-${key}" aria-label="${title}">
          <span class="amount" aria-hidden="true"></span>
        </label>`).join('')}
      </div>
      <footer>
        <button id="audio-mute" aria-keyshortcuts="${muteKey.slice(-1)}">${speaker}<span></span></button>
        <button id="audio-reset" title="Restore default sound levels">Reset</button>
      </footer>
    </section>`;
  document.body.append(root);
  const get=key=>root.querySelector('#audio-'+key);
  const toggle=get('toggle'),panel=get('panel'),mute=get('mute');
  const sliders=rows.map(([key])=>[key,get(key)]);
  function sync(){
    const quiet=sound.muted||sound.levels.master===0;
    root.classList.toggle('quiet',quiet);
    mute.querySelector('span').textContent=quiet?'Unmute':'Mute all';
    toggle.title=(quiet?'Muted':'Sound settings')+' (F2)';
    for(const [key,input] of sliders){
      const value=sound.levels[key],percent=value+'%';
      input.value=value;
      input.style.setProperty('--level',percent);
      input.setAttribute('aria-valuetext',percent);
      input.nextElementSibling.textContent=percent;
    }
  }
  function flipMute(){
    sound.toggleMute();
    sync();
  }
  function show(open){
    if(open)release();
    root.classList.toggle('open',open);
    panel.hidden=!open;
    toggle.setAttribute('aria-expanded',String(open));
    if(open){
      sync();
      panel.querySelector('.levels').scrollTop=0;
      get('master').focus({preventScroll:true});
    }else if(root.contains(document.activeElement))document.activeElement.blur();
  }
  for(const [key,input] of sliders)input.addEventListener('input',()=>{
    sound.setLevel(key,input.valueAsNumber);sync();
  });
  toggle.onclick=()=>show(panel.hidden);
  get('close').onclick=()=>show(false);
  mute.onclick=flipMute;
  get('reset').onclick=()=>{sound.resetLevels();sync();};
  root.addEventListener('click',e=>{if(e.target===root)show(false);});
  // Never turn a drag or a click on the mixer into a game action.
  for(const event of ['mousedown','mousemove','wheel']){
    root.addEventListener(event,e=>e.stopPropagation());
  }
  // Let the game finish a drag that started on the scene and ended on the icon.
  root.addEventListener('mouseup',e=>{if(!panel.hidden)e.stopPropagation();});
  document.addEventListener('pointerlockchange',()=>{
    root.classList.toggle('locked',!!document.pointerLockElement);
  });
  addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    const key=e.code;
    if(key==='F2'||key===muteKey||(!panel.hidden&&key==='Escape')){
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat){
        if(key===muteKey)flipMute();
        else show(panel.hidden);
      }
      return;
    }
    if(panel.hidden&&!root.contains(e.target))return;
    e.stopImmediatePropagation();
    if(!panel.hidden&&key==='Tab'){
      const focus=[...root.querySelectorAll('button,input')];
      const index=focus.indexOf(document.activeElement);
      e.preventDefault();
      focus[(index+(e.shiftKey?-1:1)+focus.length)%focus.length].focus();
    }
  });
  sync();
  return {get open(){return !panel.hidden;}};
}
