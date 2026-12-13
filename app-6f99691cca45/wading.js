import {ground} from './grounds.js';

// The sound mixer, surface solver and airborne droplets share one contact stream.
// A pulse is [x,y,vx,vy,radius,impulse,foam,continuous]. Only the bow wave
// follows a body. Each boot strike leaves its own pulse behind in world space.
export class Wading {
  constructor(s,rigs){
    const n=s[0];
    this.data=new Float32Array(8*n*2);
    this.count=0;
    this.cue=new Uint8Array(n);
    this.level=new Float32Array(n);
    this.rigs=rigs;
    this.stride=new Float32Array(n);
    this.wet=new Float32Array(n);
    this.z=new Float32Array(n);
    this.jump=new Uint8Array(n);
    this.splashed=new Uint8Array(n);
    this.fallen=new Uint8Array(n);
    this.time=s[1];
    for(let i=0,k=16;i<n;i++,k+=32){
      this.wet[i]=-ground(s[k],s[k+1])-s[k+2];
      this.stride[i]=s[k+14];
      this.z[i]=s[k+2];
    }
  }

  emit(x,y,vx,vy,radius,power,foam,moving){
    const a=this.data,k=this.count++*8;
    a[k]=x;a[k+1]=y;a[k+2]=vx;a[k+3]=vy;
    a[k+4]=radius;a[k+5]=power;a[k+6]=foam;a[k+7]=moving;
  }

  update(s){
    this.count=0;
    this.cue.fill(0);
    const dt=s[1]-this.time;
    if(dt<=0)return;
    this.time=s[1];
    for(let i=0,k=16;i<s[0];i++,k+=32){
      if(this.fallen[i])continue;
      const x=s[k],y=s[k+1],z=s[k+2],bed=-ground(x,y),depth=bed-z;
      if(s[k+4]<=0){
        if(s[k+11]>=.54){
          this.fallen[i]=1;
          if(bed>.8){
            const scale=Math.min(1,Math.sqrt(bed/21));
            this.emit(x,y,0,0,61,214*scale,.94*scale,0);
            this.cue[i]=3;this.level[i]=scale;
          }
        }
        continue;
      }
      const air=s[k+12]>0,landing=!air&&this.jump[i],was=this.wet[i];
      const dz=(this.z[i]-z)/dt,travel=s[k+14],prev=this.stride[i];
      if(air&&!this.jump[i])this.splashed[i]=0;
      this.wet[i]=depth;this.stride[i]=travel;this.z[i]=z;this.jump[i]=+air;
      if(depth<=.8&&was<=.8)continue;

      const f=s[k+6],r=s[k+7],speed=Math.sqrt(f*f+r*r);
      const a=Math.sin(s[k+3]),b=Math.cos(s[k+3]);
      const vx=f*a+r*b,vy=f*b-r*a,pace=Math.min(1,speed/270);
      const scale=Math.min(1,Math.sqrt(Math.max(0,depth)/29));
      if(depth>.8&&speed>7){
        this.emit(x,y,vx,vy,28+9*scale,53*scale*pace,.41*pace*scale,1);
      }
      // Airborne boots can cross the surface before reaching the bed. A jump
      // that never clears deep water gets a much smaller submerged touchdown.
      const enters=depth>.8&&was<=.8;
      if((air||landing)&&!this.splashed[i]&&depth>.8&&((enters&&dz>0)||landing)){
        const energy=Math.min(1,Math.max(.35,dz/225))*Math.min(1,Math.sqrt(bed/17))*(enters?1:.52);
        this.emit(x,y,vx,vy,43+10*energy,209*energy,.95*energy,0);
        this.cue[i]=enters?3:2;this.level[i]=energy;this.splashed[i]=1;
        continue;
      }
      if(air&&depth<=.8&&was>.8&&dz<0){
        // Boots carry out a little water on ascent. Save the full splash
        // and its audio for re-entry.
        this.emit(x,y,vx,vy,29,Math.min(68,-dz*.36),.27,0);
      }
      if(air||landing||depth<=.8||speed<7||travel<=prev)continue;
      const side=Math.abs(r)>Math.abs(f);
      const dir=side?(r>0?'right':'left'):(f>0?'forward':'back');
      const key=(s[k+15]?'run':'walk')+dir+'1h';
      const kind=s[k+17],clip=this.rigs[kind===2?2:kind===1?1:0].clips[key];
      const half=clip.stride*.5,offset=i*52.73%103;
      const foot=Math.floor((travel+offset)/half);
      if(!enters&&foot===Math.floor((prev+offset)/half))continue;
      // Interpolate back to the plant point between successive frames.
      const lead=(side?9:15)-(enters?0:(travel+offset)-foot*half);
      const lateral=(foot%2?1:-1)*10;
      const px=x+vx/speed*lead+b*lateral,py=y+vy/speed*lead-a*lateral;
      const energy=scale*(.34+.66*pace);
      this.emit(px,py,vx,vy,26+10*scale,118*energy,.68*energy,0);
      this.cue[i]=energy>.57?2:1;this.level[i]=energy;
    }
  }
}
