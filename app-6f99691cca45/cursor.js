// A headless browser can still share the Windows desktop's cursor bounds.
// Do not touch native capture or fullscreen during automated playback.
export function automated(browser=navigator){
  return !!browser.webdriver || /HeadlessChrome|HeadlessEdg/i.test(browser.userAgent || '');
}
export function interactive(e){
  return !!e?.isTrusted && !automated() && !document.hidden && document.hasFocus();
}

// Only a real left press on the game canvas can acquire the pointer.
// Keyboard shortcuts, loading a scene and returning focus never do.
export function gamePointer(canvas){
  let wanted=false;
  function release(){
    wanted=false;
    if(document.pointerLockElement===canvas)document.exitPointerLock();
  }
  function capture(event){
    if(!interactive(event)||event.sourceCapabilities?.firesTouchEvents||event.type!=='mousedown'||event.button!==0||
       event.currentTarget!==canvas||document.pointerLockElement||!canvas.requestPointerLock)return false;
    wanted=true;
    try{
      canvas.requestPointerLock()?.catch(()=>{if(!document.pointerLockElement)wanted=false;});
      return true;
    }catch{wanted=false;return false;}
  }
  // The browser may grant an earlier request after pause, blur or pagehide.
  document.addEventListener('pointerlockchange',()=>{
    if(document.pointerLockElement!==canvas){wanted=false;return;}
    if(!wanted||document.hidden||!document.hasFocus())release();
  });
  addEventListener('blur',release);
  addEventListener('pagehide',release);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});
  return {capture,release,get active(){return wanted&&document.pointerLockElement===canvas;}};
}
