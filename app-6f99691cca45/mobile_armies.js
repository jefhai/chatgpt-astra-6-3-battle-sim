import {budget,classes,factions,limit,total} from './muster.js';

// One draft, with both totals always visible. The numeric controls stay mounted
// while the player types, drags a slider or turns the phone.
const style=`
#mobile-armies {
  --brass:#ddb375; --line:#b3875166; --ivory:#fff0cf; --red:#ee8563; --gold:#f0c071;
  position:fixed; z-index:4; inset:0; display:grid; place-items:center; grid-template:minmax(0,1fr) / minmax(0,1fr);
  padding:max(8px,env(safe-area-inset-top)) max(9px,env(safe-area-inset-right))
          max(8px,env(safe-area-inset-bottom)) max(9px,env(safe-area-inset-left));
  box-sizing:border-box; background:#09060583; color:var(--ivory); user-select:none;
  font:16px Georgia,"Times New Roman",serif; -webkit-text-size-adjust:100%;
  -webkit-tap-highlight-color:transparent; overscroll-behavior:contain;
}
#mobile-armies[hidden] {display:none}
#mobile-armies * {box-sizing:border-box;min-width:0}
#mobile-armies section {
  display:grid; grid-template-rows:auto auto minmax(0,1fr) auto; width:min(640px,100%);
  max-height:100%; min-height:0; padding:0 14px; border:1px solid #b88a51;
  box-shadow:0 10px 48px #0009,inset 0 0 0 3px #140d09,inset 0 0 0 4px #9469355e;
  background:radial-gradient(ellipse at 0 0,#662e2338,transparent 70%),
    radial-gradient(ellipse at 100% 90%,#77542838,transparent 65%),#110f0df5;
}
#mobile-armies header {display:flex;align-items:center;gap:12px;min-height:56px;padding-right:48px}
#mobile-armies h2 {margin:0;font-size:19px;letter-spacing:2px;text-transform:uppercase;font-weight:normal}
#army-count {color:var(--brass);font-size:14px;letter-spacing:.3px;white-space:nowrap}
#mobile-armies button,#mobile-armies input {
  appearance:none;-webkit-appearance:none;margin:0;outline-offset:-3px;font:inherit;color:inherit;
  padding:0;background:none;border:0;border-radius:0;
}
#mobile-armies button {
  cursor:pointer;touch-action:manipulation;border:1px solid var(--line);color:#f3d6a2;
  min-height:41px;font-size:15px;background:#0e0a074d;
}
#mobile-armies button:active,#mobile-armies button[aria-pressed=true] {background:#75502670;border-color:var(--brass);color:var(--ivory)}
#mobile-armies button:disabled {opacity:.42;cursor:default}
#mobile-armies :focus-visible {outline:1px solid #ffecc4}
#mobile-armies .sides {display:grid;grid-template-columns:1fr 1fr;gap:6px}
#mobile-armies .sides button {
  display:flex;gap:6px;align-items:center;justify-content:center;min-height:49px;
  border-color:#8b6b4459;color:#e8d2af;background:#0a08067d;
}
#mobile-armies .sides b {color:var(--ink);font-weight:normal;font-size:17px}
#mobile-armies .sides svg {width:19px;height:25px;color:var(--ink)}
#mobile-armies .sides button[aria-pressed=true] {
  background:linear-gradient(90deg,var(--glow),#3e291c4d);border-color:var(--ink);
  box-shadow:inset 0 -2px var(--ink);color:var(--ivory);
}
#mobile-armies .scroll {
  min-height:0;overflow-y:auto;overscroll-behavior:contain;
  scrollbar-width:thin;scrollbar-color:#946735 #140f0a;
}
#mobile-armies .meter {
  display:grid;grid-template-columns:1fr minmax(145px,39%);grid-template-rows:auto auto;
  align-items:center;column-gap:12px;border-bottom:1px solid #b996652e;
  padding:6px 0 1px;min-height:clamp(55px,7.7vh,68px);
}
#mobile-armies .meter label {font-size:16px}
#mobile-armies .size label {color:var(--brass);font-size:17px}
#mobile-armies .stepper {
  display:grid;grid-template-columns:1fr 60px 1fr;grid-row:1/3;grid-column:2;align-items:center;
  margin-bottom:4px;background:#0a080784;border:1px solid var(--line);
}
#mobile-armies .stepper button {border:none;font-size:23px;line-height:1}
#mobile-armies .stepper input {
  text-align:center;border-inline:1px solid var(--line);height:41px;width:100%;
  font-size:18px;user-select:text;-webkit-user-select:text;scroll-margin-block:8px;
}
#mobile-armies .stepper input:focus {background:#6745276e;outline:1px solid var(--brass)}
#mobile-armies .meter input[type=range] {
  width:100%;height:30px;grid-row:2;cursor:pointer;touch-action:pan-y;
  background:linear-gradient(to right,var(--accent) var(--portion),#70523a var(--portion)) center / 100% 3px no-repeat;
}
#mobile-armies input::-webkit-slider-thumb {
  appearance:none;-webkit-appearance:none;width:13px;height:13px;transform:rotate(45deg) scale(.8);
  background:#edc586;border:1px solid #ffe8bd;box-shadow:inset 0 0 0 2px #8b5830,0 0 0 1px #26170d;
}
#mobile-armies input::-moz-range-thumb {
  width:11px;height:11px;border-radius:0;transform:rotate(45deg) scale(.8);
  background:#edc586;border:1px solid #ffe8bd;box-shadow:inset 0 0 0 2px #8b5830,0 0 0 1px #26170d;
}
#mobile-armies .tools,#mobile-armies .presets {display:grid;grid-template-columns:1.1fr 1.1fr .8fr;gap:6px;margin:8px 0}
#mobile-armies .presets {grid-template-columns:1fr 1fr 1.23fr}
#mobile-armies .presets span {
  font-size:11px;text-transform:uppercase;letter-spacing:2px;grid-column:1/-1;text-align:center;color:var(--brass);
}
#mobile-armies footer {border-top:1px solid var(--line);display:grid;grid-template-columns:1fr 1.6fr;gap:6px;padding:8px 0 12px}
#army-note {grid-column:1/-1;text-align:center;font-size:13px;line-height:1.2;color:#dec8a4}
#mobile-armies .warning {color:#ff9d84}
#mobile-armies #army-apply {background:linear-gradient(#855227,#573219);border-color:var(--brass);color:var(--ivory);letter-spacing:.5px}
#mobile-armies #army-apply:active {background:#9f6834}
@media(max-width:365px) {
  #mobile-armies section {padding-inline:10px}
  #mobile-armies .meter {column-gap:6px;grid-template-columns:1fr 142px}
  #mobile-armies .meter label,#mobile-armies button {font-size:14px}
  #mobile-armies .sides button {gap:4px}
  #mobile-armies .sides b {font-size:15px}
  #mobile-armies .sides svg {width:14px}
  #mobile-armies .presets button {font-size:13px}
}
@media(min-width:540px) and (orientation:landscape) {
  #mobile-armies section {
    width:min(825px,100%);grid-template-columns:auto 1fr;column-gap:16px;
    grid-template-rows:auto minmax(0,1fr) auto;
  }
  #mobile-armies header {display:grid;gap:1px;align-content:center;padding:0;min-height:58px}
  #mobile-armies .sides {padding-right:50px;align-self:center}
  #mobile-armies .sides button {min-height:42px}
  #mobile-armies .scroll {
    grid-column:1/-1;display:grid;grid-template-columns:minmax(118px,23%) 1fr;
    column-gap:14px;grid-template-rows:auto 1fr;
  }
  #mobile-armies .tools,#mobile-armies .presets {grid-template-columns:1fr;gap:3px;margin:0}
  #mobile-armies .presets {margin-top:7px;align-content:start}
  #mobile-armies .tools button,#mobile-armies .presets button {min-height:38px;font-size:14px}
  #mobile-armies .presets span {font-size:10px}
  #mobile-armies .rows {grid-column:2;grid-row:1/3}
  #mobile-armies .meter {
    grid-template-columns:108px 1fr 148px;grid-template-rows:auto;column-gap:8px;
    min-height:clamp(41px,(100dvh - 135px) / 6,62px);padding:0;
  }
  #mobile-armies .meter label {font-size:15px}
  #mobile-armies .meter input[type=range] {grid-row:1;grid-column:2;height:38px}
  #mobile-armies .stepper {grid-row:1;grid-column:3;margin:0}
  #mobile-armies .stepper input,#mobile-armies .stepper button {height:38px;min-height:38px}
  #mobile-armies footer {grid-column:1/-1;align-items:center;grid-template-columns:1fr 92px 130px;padding:6px 0 8px}
  #army-note {grid-column:1;text-align:left}
}
@media(min-width:540px) and (max-width:660px) and (orientation:landscape) {
  #mobile-armies .meter {grid-template-columns:1fr 144px;grid-template-rows:auto auto;padding-top:3px}
  #mobile-armies .meter input[type=range] {grid-row:2;grid-column:1;height:26px}
  #mobile-armies .stepper {grid-column:2;grid-row:1/3}
  #mobile-armies .sides svg {display:none}
}
@media(min-width:661px) and (orientation:landscape) and (max-height:414px) {
  #mobile-armies header {min-height:50px}
  #mobile-armies footer {padding:4px 0 6px}
  #mobile-armies .sides {padding-right:56px}
  #mobile-armies .tools button,#mobile-armies .presets button {min-height:36px}
  #mobile-armies .meter {min-height:clamp(41px,(100dvh - 126px - env(safe-area-inset-bottom)) / 6,48px)}
}
#mobile-armies.short header,#mobile-armies.short .sides,#mobile-armies.short footer {display:none}
#mobile-armies.short section {display:block;padding-block:6px;height:100%;padding-right:55px}
#mobile-armies.short .scroll {height:100%}
`;

const names=['Army size',...classes];
const format=n=>n.toLocaleString('en-US');
const sideTab=(name,i)=>`
  <button id="army-side-${i}" style="--ink:var(${i?'--gold':'--red'});--glow:${i?'#98632966':'#9b352666'}">
    <svg viewBox="0 0 24 28" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
      <path d="${i?'M12 2Q-8 14 12 26Q32 14 12 2ZM12 2V26M4 11L12 15L20 11M6 17L12 21L18 17':'M12 2L22 6L20 19L12 26L4 19L2 6ZM12 2V22M5 9L12 12L19 9M6 14L12 17L18 14'}"/>
    </svg>${name}<b></b>
  </button>`;
const meter=(name,i)=>`
  <div class="meter${i?'':' size'}">
    <label for="army-number-${i}">${name}</label>
    <input type="range" min="0" max="${limit}" step="1" aria-label="${name} slider" id="army-range-${i}">
    <div class="stepper">
      <button id="army-less-${i}" aria-label="Decrease ${name}">−</button>
      <input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" enterkeyhint="done"
             autocomplete="off" spellcheck="false" id="army-number-${i}">
      <button id="army-more-${i}" aria-label="Increase ${name}">+</button>
    </div>
  </div>`;

export function mobileArmies(editResult){
  const root=document.createElement('div');
  root.id='mobile-armies';
  root.hidden=true;
  root.innerHTML=`<style>${style}</style>
    <section aria-label="Customize armies">
      <header><h2>Armies</h2><span id="army-count"></span></header>
      <div class="sides">${factions.map(sideTab).join('')}</div>
      <div class="scroll">
        <div class="tools">
          <button id="army-lock">Lock total</button>
          <button id="army-even">Even split</button>
          <button id="army-clear">Clear</button>
        </div>
        <div class="rows">${names.map(meter).join('')}</div>
        <div class="presets"><span>Presets</span>${[300,450,5000].map(n=>
          `<button id="army-preset-${n}">${format(n)} vs ${format(n)}</button>`).join('')}
        </div>
      </div>
      <footer><span role="status" id="army-note"></span>
        <button id="army-cancel">Cancel</button><button id="army-apply">Apply armies</button>
      </footer>
    </section>`;
  document.body.append(root);
  const get=id=>root.querySelector('#army-'+id);
  const scroll=root.querySelector('.scroll'),count=get('count'),note=get('note'),lock=get('lock');
  const sides=factions.map((_,i)=>get('side-'+i));
  const controls=names.map((_,i)=>({
    number:get('number-'+i),range:get('range-'+i),less:get('less-'+i),more:get('more-'+i)
  }));
  let edit=null,side=0,drag=null,previous=null;
  function sync(){
    if(!edit)return;
    const sums=edit.teams.map(total),combined=total(sums),locked=edit.lock[side];
    previous=[...edit.teams,locked];
    count.textContent=format(combined)+' / '+format(budget);
    count.classList.toggle('warning',combined>budget);
    root.style.setProperty('--accent',side?'var(--gold)':'var(--red)');
    sides.forEach((button,t)=>{
      button.setAttribute('aria-pressed',String(t===side));
      button.querySelector('b').textContent=format(sums[t]);
    });
    lock.disabled=!sums[side]||sums[side]>limit;
    lock.textContent=locked?'Unlock total':'Lock total';
    lock.setAttribute('aria-pressed',String(locked));
    const issue=edit.issue,excess=combined-budget;
    note.textContent=excess>0?'Remove '+format(excess)+(excess===1?' soldier':' soldiers')+' to fit the limit.':
      issue||(locked?'Changing a class keeps the army size fixed.':'Change army size to scale the whole force.');
    note.classList.toggle('warning',!!issue||combined>budget);
    get('apply').disabled=!!issue;
    controls.forEach(({number,range,less,more},row)=>{
      const value=edit.amount(row*2+side),max=row&&locked?sums[side]:limit;
      if(document.activeElement!==number)number.value=value;
      less.disabled=!value;
      more.disabled=value>=max;
      if(edit.repeat?.id===row*2+side&&(edit.repeat.by>0?more:less).disabled)edit.up();
      range.max=max;
      range.value=value;
      range.style.setProperty('--portion',Math.min(100,100*value/max)+'%');
    });
  }
  function finishDrag(){
    if(!drag)return;
    edit.remember(drag.id);
    drag=null;
  }
  function action(id){
    finishDrag();
    const result=edit.action(id);
    if(result)editResult(result);
    else sync();
  }
  sides.forEach((button,t)=>button.onclick=()=>{
    finishDrag();edit.commit();side=t;sync();scroll.scrollTop=0;
  });
  lock.onclick=()=>action(12+side);
  get('even').onclick=()=>action(14+side);
  get('clear').onclick=()=>action(16+side);
  for(const [index,n] of [300,450,5000].entries()){
    get('preset-'+n).onclick=()=>{action([19,20,22][index]);scroll.scrollTop=0;};
  }
  get('cancel').onclick=()=>action(18);
  get('apply').onclick=()=>action(21);

  controls.forEach(({number,range,less,more},row)=>{
    const id=()=>row*2+side;
    number.onfocus=()=>{
      finishDrag();edit.action(id());number.select();
    };
    number.oninput=()=>{
      // Reuse the desktop edit transaction. Each change scales the original
      // mix, including when the player clears the field before typing.
      const digits=number.value.replace(/\D/g,'').slice(0,4);
      if(edit.focus!==id())edit.action(id());
      edit.key({key:'Delete'});
      for(const key of digits)edit.key({key});
      number.value=edit.typing.buffer;
      sync();
    };
    number.onblur=()=>{
      if(!edit)return;
      edit.commit();number.value=edit.amount(id());sync();
    };
    range.oninput=()=>{
      if(drag?.id!==id()){
        finishDrag();
        edit.action(id());
        drag={id:id(),base:edit.teams[side].slice(),locked:edit.lock[side]};
      }
      edit.lock[side]=drag.locked;
      edit.set(drag.id,range.valueAsNumber,drag.base);
      sync();
    };
    range.onchange=range.onblur=range.onpointercancel=finishDrag;
    for(const [button,sign] of [[less,-1],[more,1]]){
      button.onpointerdown=e=>{
        if(e.button!==0||!e.isPrimary)return;
        finishDrag();
        const now=performance.now(),by=e.shiftKey?10*sign:sign;
        edit.change(id(),by);
        edit.repeat={id:id(),by,since:now,next:now+350};
        sync();
      };
      button.onpointercancel=button.onpointerleave=button.onpointerup=()=>edit?.up();
      button.onclick=e=>{
        if(e.detail===0){edit.change(id(),sign);sync();}
      };
    }
  });

  // Keep the active row above the soft keyboard, including on browsers where
  // the keyboard shrinks only the visual viewport.
  const viewport=window.visualViewport;
  function fit(){
    if(!edit||!viewport)return;
    root.style.top=viewport.offsetTop+'px';
    root.style.height=viewport.height+'px';
    const active=document.activeElement;
    const typing=root.contains(active)&&active.type==='text';
    root.classList.toggle('short',typing&&viewport.height<280);
    if(typing)active.scrollIntoView({block:'nearest'});
  }
  viewport?.addEventListener('resize',fit);
  viewport?.addEventListener('scroll',fit);
  root.addEventListener('focusin',fit);
  root.addEventListener('focusout',()=>root.classList.remove('short'));
  root.addEventListener('pointerdown',e=>{
    edit?.up();
    const active=document.activeElement;
    if(root.contains(active)&&active.type==='text'&&active!==e.target)active.blur();
  },true);
  window.addEventListener('blur',()=>edit?.up());
  root.addEventListener('keydown',e=>{
    if(e.code==='F2')return;
    e.stopPropagation();
    if(e.key==='Escape'){
      e.preventDefault();
      if(e.target.type==='text'){edit.commit(true);e.target.blur();}
      else action(18);
    }else if(e.key==='Enter'&&e.target.type==='text'){
      e.preventDefault();e.target.blur();
    }
  });
  for(const event of ['mousemove','mousedown','mouseup','wheel']){
    root.addEventListener(event,e=>e.stopPropagation());
  }
  return draft=>{
    if(draft!==edit){
      if(root.contains(document.activeElement))document.activeElement.blur();
      edit?.up();
      edit=draft;side=0;drag=previous=null;root.hidden=!edit;
      if(edit){scroll.scrollTop=0;fit();}
    }
    if(edit&&(!previous||previous[0]!==edit.teams[0]||previous[1]!==edit.teams[1]||previous[2]!==edit.lock[side]))sync();
  };
}
