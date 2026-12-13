// Values 1–3 match the selection field in duel.c. Zero delegates to WASD.
function direction(dx,dy,threshold) {
  if (dx*dx+dy*dy<threshold*threshold) return 0;
  if (Math.abs(dx)>Math.abs(dy)) return 2; // horizontal slash
  return dy<0 ? 3 : 1;                    // forward thrust or downward chop
}

export class SwingInput {
  constructor(){ this.reset(); }

  reset() {
    this.samples=[];
    this.choice=0;
    this.held=this.pending=this.dragged=false;
    this.dx=this.dy=0;
  }

  trim(now) {
    while(this.samples.length && now-this.samples[0].time>160)this.samples.shift();
  }

  press(now) {
    // A flick immediately before pressing also works for a quick tap.
    this.trim(now);
    let dx=0,dy=0;
    for(const m of this.samples){dx+=m.x;dy+=m.y;}
    this.choice=direction(dx,dy,23);
    this.samples.length=0;
    this.dx=this.dy=0;
    this.dragged=false;
    this.held=this.pending=true;
  }

  move(x,y,now) {
    if(!this.held) {
      this.trim(now);
      this.samples.push({x,y,time:now});
      return 1;
    }
    // Reserve the first short drag for selection. After it locks, the mouse
    // can track the opponent without changing the chosen attack.
    if(this.dragged)return 1;
    this.dx+=x; this.dy+=y;
    const chosen=direction(this.dx,this.dy,16);
    if(chosen){
      this.choice=chosen;
      this.dragged=true;
    }
    const distance=Math.hypot(x,y);
    return distance>48 ? (distance-48)/distance : 0;
  }

  release() { this.held=false; }

  buttons() {
    // Keep the drag through the release frame, including sub-frame clicks.
    const buttons=(this.choice<<5) | Number(this.held || this.pending);
    this.pending=false;
    if(!this.held)this.choice=0;
    return buttons;
  }
}
