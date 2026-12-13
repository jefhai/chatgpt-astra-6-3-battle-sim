// Shared title and engraved compass rose for both modes.
export const title='ChatGPT Astra 6.3 Battle Sim';
export function crest(c,x,y,scale){
  c.save();c.translate(x,y);c.scale(scale,scale);
  c.lineWidth=1.75;
  for(const r of [22,26]){
    c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.strokeStyle=r===22?'#9b743d':'#e5b168';c.stroke();
  }
  for(let i=0;i<8;i++){
    const r=i%2?20:i%4?33:38,half=i%2?2.4:4.6;
    for(const d of [-1,1]){
      c.beginPath();c.moveTo(0,-r);c.lineTo(d*half,-half);c.lineTo(0,0);c.closePath();
      c.fillStyle=d>0?'#bd7f37':'#ffe4a1';c.fill();
    }
    c.rotate(Math.PI/4);
  }
  c.beginPath();c.arc(0,0,4,0,Math.PI*2);c.fillStyle='#ffefbf';c.fill();
  c.restore();
}

export function logotype(c,x,y){
  c.save();c.translate(x,y);c.textAlign='center';c.textBaseline='middle';
  const line=(t,dy,size,space,fill)=>{
    c.font=size+'px Georgia, "Times New Roman", serif';c.letterSpacing=space+'px';
    c.fillStyle=fill;c.fillText(t,space*.5,dy,390);
  };
  const brass=c.createLinearGradient(0,-36,0,30);
  brass.addColorStop(0,'#fff6d9');brass.addColorStop(.48,'#ffe6b4');brass.addColorStop(1,'#dda259');
  line('ChatGPT',-63,19,5.2,'#eaca8d');
  line('ASTRA 6.3',-1,63,3.2,brass);
  line('BATTLE SIM',54,22,6.1,'#efcf94');
  c.restore();
}

export function loading(canvas,message){
  const c=canvas.getContext('2d'),{width:w,height:h}=canvas;
  c.resetTransform();c.fillStyle='#0e0b0a';c.fillRect(0,0,w,h);
  const scale=Math.min(w/520,h/510,2.4);
  c.translate(w*.5,h*.5);c.scale(scale,scale);
  crest(c,0,-144,.92);
  logotype(c,0,-6);
  c.font='17px Georgia, serif';c.textAlign='center';c.textBaseline='middle';c.letterSpacing='1px';c.fillStyle='#d6b887';
  String(message).split('\n').forEach((line,i)=>c.fillText(line,0,114+26*i,w*.91/scale));
}
