// Outdoor mix for the armies. Water foley credits are in audio/Water-credits.md.
import {Sound} from './sound.js';
import {ground} from './grounds.js';
import {callBank,callPeriod,placeVoice} from './victory.js';

const STEP=0, CUT=1, STRIKE=2, CRY=3, FALL=4, WATER=5;
const limits=[.155,.131,.116,.42,.35,.187];
const pace=[1,.79,.91,1.15,1.18];
const travel=[.4,.333,.267];
const vary=()=>.89+Math.random()*.21;
const foley=['bell','chain','iron','body','bone','shield','heavy','fall','lift',
  'fighter0','fighter1','fighter2','rival0','rival1','rival2',
  'swing0','swing1','swing2','sandwalkL','sandwalkR','sandrunL','sandrunR','sandland',
  ...Array.from({length:10},(_,i)=>'wet'+i)];

// One source per singer for the whole victory. Pad the clip at its own
// sample rate, then compensate for the fractional frame rounded off here.
function callLoop(ctx,clip,rate){
  const hz=clip.sampleRate,frames=Math.round(callPeriod*hz*rate);
  const buffer=ctx.createBuffer(clip.numberOfChannels,frames,hz);
  const end=Math.min(clip.length,frames),fade=Math.min(end,Math.round(.023*hz));
  for(let c=0;c<clip.numberOfChannels;c++){
    const data=buffer.getChannelData(c);
    data.set(clip.getChannelData(c).subarray(0,end));
    for(let j=0;j<fade;j++)data[end-1-j]*=.5-.5*Math.cos(Math.PI*j/fade);
  }
  const src=ctx.createBufferSource();
  src.buffer=buffer;
  src.playbackRate.value=buffer.duration/callPeriod;
  src.loop=true;
  return src;
}

function startLoop(ctx,src,at){
  // A slow decode may finish during a later repetition or the silent gap.
  const time=Math.max(at,ctx.currentTime);
  src.start(time,((time-at)%callPeriod)*src.buffer.duration/callPeriod);
}

// Modulate the score on the audio clock. A small swell after the shout
// gives way to the next breath without queuing more automation every loop.
function duckScore(ctx,gain,at,full,amount){
  const hz=ctx.sampleRate,buffer=ctx.createBuffer(1,Math.round(hz*callPeriod),hz);
  const wave=buffer.getChannelData(0);
  for(let i=0;i<wave.length;i++){
    const t=i/hz;
    const u=Math.max(0,Math.min(1,(t-2.17)/.5,(callPeriod-t)/.33));
    wave[i]=(.115-full)*(1-u*u*(3-2*u));
  }
  const src=ctx.createBufferSource();
  src.buffer=buffer;
  src.loop=true;
  gain.cancelScheduledValues(ctx.currentTime);
  gain.setValueAtTime(full,ctx.currentTime);
  // Only duck for the audible part of the victory call.
  const depth=ctx.createGain();
  depth.gain.value=amount;
  src.connect(depth).connect(gain);
  startLoop(ctx,src,at);
  return {depth,stop:now=>src.stop(now)};
}

export class FieldSound extends Sound {
  constructor(){
    super();
    // Three azimuth sectors per family. A sector contributes a single
    // representative transient during its mixing window, independently of army size.
    this.groups=Array.from({length:limits.length*3},()=>({until:0,power:0}));
    this.active=0;
    this.team=0;
  }

  unlock(){
    if(this.ctx){
      if(!this.paused && this.ctx.state==='suspended') this.pause(false);
      return;
    }
    if(!window.AudioContext) return;
    const c=this.ctx=new AudioContext();
    const limit=c.createDynamicsCompressor();
    limit.threshold.value=-13;
    limit.knee.value=9;
    limit.ratio.value=5;
    limit.release.value=.18;
    // A pair of quiet, dark rock-face echoes in the open valley.
    this.room=c.createBiquadFilter();
    this.room.frequency.value=1950;
    this.distant=c.createBiquadFilter();
    this.distant.frequency.value=2250;
    this.distant.Q.value=.24;
    this.connectMixer(limit);
    for(const [time,side,level] of [[.153,-.58,.126],[.246,.68,.074]]){
      const echo=c.createDelay(),pan=c.createStereoPanner(),wet=c.createGain();
      echo.delayTime.value=time;
      pan.pan.value=side;
      wet.gain.value=level;
      this.room.connect(echo).connect(pan).connect(wet).connect(this.sum);
    }
    if(this.paused) this.pause(true);
    // No sources start here. A menu interaction may unlock the browser
    // before a battle exists, and the title should stay silent.
    for(const key of ['walkL','walkR','runL','runR','land','wind','fire','duel',...foley,'victory','defeat',...callBank]) this.load(key);
  }

  async voice(key,level,pan,rate,delay,far){
    const c=this.ctx,when=c.currentTime+delay,generation=this.generation;
    const clip=await this.load(key);
    if(!clip||generation!==this.generation||this.paused||c.currentTime>when+.21) return;
    if(this.active>=40) return;
    const src=c.createBufferSource(),g=c.createGain(),p=c.createStereoPanner();
    g.gain.value=level;
    p.pan.value=pan;
    src.buffer=clip;
    src.playbackRate.value=rate;
    src.connect(g).connect(p).connect(this.cueBus(key,far));
    this.active++;
    src.onended=()=>{this.active--;};
    src.start(Math.max(c.currentTime,when));
  }

  gather(family,key,volume,rate=1,delay=0){
    // Player feedback bypasses the crowd budget. Soldiers heard off-axis
    // arrive later and lose the brightest part of the attack.
    if(this.self){
      this.cue(key,volume,this.pan,rate,delay);
      return;
    }
    const g=this.groups[3*family+(this.pan<-.26?0:this.pan>.26?2:1)];
    const level=volume*this.attenuation;
    g.power+=level*level;
    if(!g.best||level>g.best){
      g.best=level;
      g.key=key;
      g.delay=delay+Math.min(.17,this.range/26100);
      g.rate=rate;
      g.pan=this.pan;
      g.far=this.range>935;
    }
  }

  flush(now){
    for(let i=0;i<this.groups.length;i++){
      const g=this.groups[i];
      if(!g.power||g.until>now) continue;
      const volume=Math.min(g.best*1.83,Math.sqrt(g.power))*.65;
      if(volume>.005) this.voice(g.key,volume,g.pan,g.rate,g.delay,g.far);
      g.power=g.best=0;
      g.until=now+limits[Math.floor(i/3)]*(.86+Math.random()*.33);
    }
  }

  stopSalute(){
    const mix=this.salute;
    if(!mix)return;
    this.salute=null;
    const now=this.ctx.currentTime;
    mix.duck?.stop(now);
    mix.bus.gain.setTargetAtTime(0,now,.008);
    for(const {source} of mix.singers)source.stop(now+.04);
  }

  startSalute(plan,cam,self){
    this.stopSalute();
    if(!plan?.voices.length)return;
    const ctx=this.ctx,bus=ctx.createGain();
    bus.connect(this.channels.cheers);
    // Distant ranks already have their own diffuse reflections. Close calls
    // get a little more of the valley's short stereo slap.
    this.cheerWet.gain.value=.92-.40*Math.min(1,plan.n/100);
    const mix=this.salute={bus,singers:new Set(),cam,self,nextPan:0};
    for(const v of plan.voices)this.load(v.key).then(clip=>{
      if(this.salute!==mix||!clip)return;
      const source=callLoop(ctx,clip,v.rate),pan=ctx.createStereoPanner();
      const filter=ctx.createBiquadFilter(),level=ctx.createGain();
      const p=placeVoice(v,mix.cam,mix.cam.cinematic?-1:mix.self);
      filter.type='lowpass';filter.Q.value=-3;
      filter.frequency.value=Math.min(ctx.sampleRate*.49,p.cutoff);
      level.gain.value=p.gain;pan.pan.value=p.pan;
      source.connect(filter).connect(level).connect(pan).connect(bus);
      const singer={source,v,pan,filter,level};
      mix.singers.add(singer);
      source.onended=()=>{
        mix.singers.delete(singer);
        if(!mix.singers.size)bus.disconnect();
      };
      startLoop(ctx,source,plan.at+v.start);
    });
  }

  positionSalute(cam,self){
    const mix=this.salute;
    if(!mix)return;
    mix.cam=cam;
    mix.self=self;
    const now=this.ctx.currentTime;
    const [x,y,z]=cam.eye,listener=cam.cinematic?-1:self;
    if(now<mix.nextPan)return;
    if(mix.x===x&&mix.y===y&&mix.z===z&&mix.yaw===cam.yaw&&mix.listener===listener)return;
    mix.x=x;mix.y=y;mix.z=z;mix.yaw=cam.yaw;mix.listener=listener;
    mix.nextPan=now+.025;
    for(const {v,pan,level,filter} of mix.singers){
      const p=placeVoice(v,cam,listener);
      pan.pan.setTargetAtTime(p.pan,now,.06);
      level.gain.setTargetAtTime(p.gain,now,.08);
      filter.frequency.setTargetAtTime(Math.min(this.ctx.sampleRate*.49,p.cutoff),now,.08);
    }
  }

  tick(s,dt,cam,victory,map=0,shallows=null){
    if(!this.ctx||this.paused||!cam) return;
    const count=s[0],now=s[1],phase=s[2],player=s[6];
    if(phase===0){this.stopSalute();return;}
    const restart=s!==this.lastState||!this.prev||count!==this.prev[0]||now<this.prev[1];
    if(restart){
      this.stopSalute();this.lastState=s;this.team=0;
      this.generation=Symbol();
      this.phase=-1;
      if(this.fire)this.fire.gain.setTargetAtTime(.056,this.ctx.currentTime,.12);
      this.prev=new Float32Array(s);
      this.stride=new Float32Array(count);
      this.lastWet=new Int8Array(count).fill(-1);
      for(let i=0;i<count;i++) this.stride[i]=(i*.618034)%1;
      for(const g of this.groups) g.power=g.best=g.until=0;
      if(!this.ambientStarted){
        this.ambientStarted=true;
        this.ambient('wind',.203);
        this.ambient('fire',.056);
      }
    }
    const prev=this.prev;
    if(player>=0) this.team=s[16+player*32+16];
    if(phase!==this.phase){
      this.phase=phase;
      if(phase===1){
        this.music(1);
        this.cue('bell',.215,-.15,.79);
        this.cue('chain',.107,.31,.88,.28);
      }else{
        const result=phase===2+this.team?2:3;
        const token=this.generation;
        this.startSalute(victory,cam,player);
        const mix=this.salute;
        this.music(result).then(()=>{
          if(token!==this.generation||!this.playing||!mix||this.salute!==mix)return;
          mix.duck=duckScore(this.ctx,this.playing.gain.gain,victory.at,result===2?.44:.36,this.levels.cheers/100);
        });
        this.cue('bell',.135,0,.93,.08);
      }
    }
    if(phase>=2){
      this.positionSalute(cam,player);
      if(prev[2]>=2&&s[3]>1.6)return;
    }
    const [x,y,z]=cam.eye,c=Math.cos(cam.yaw),r=Math.sin(cam.yaw);
    for(let i=0,j=16;i<count;i++,j+=32){
      if(s[j+11]>1.5) continue;
      this.self=i===player;
      const floor=ground(s[j],s[j+1]);
      const dx=s[j]-x,dy=s[j+1]-y,dz=s[j+2]+floor+74-z;
      const squared=dx*dx+dy*dy+dz*dz;
      if(!this.self&&squared>4600*4600) continue;
      const d=this.range=Math.sqrt(Math.max(1,squared));
      this.pan=this.self?0:.91*(dx*c-dy*r)/d;
      this.attenuation=1/Math.sqrt(1+squared/(536*536));
      const live=s[j+4]>0,run=!!s[j+15];
      const splash=shallows?.cue[i];
      if(splash){
        const energy=shallows.level[i],base=(splash-1)*4,n=splash===3?2:4;
        let pick=base+Math.floor(Math.random()*n);
        if(pick===this.lastWet[i])pick=base+(pick-base+1)%n;
        this.lastWet[i]=pick;
        const gain=(splash===3?.246:.169)*(.42+.58*energy)*(this.self?1:live?.51:.45);
        this.gather(WATER,'wet'+pick,gain,.967+.069*Math.random());
      }
      if(live){
        const sideways=Math.abs(s[j+7])>Math.abs(s[j+6]);
        const stride=sideways?(run?104:113):(run?208:154);
        const before=Math.floor(this.stride[i]);
        this.stride[i]+=2*Math.max(0,s[j+14]-prev[j+14])/stride;
        const foot=Math.floor(this.stride[i]);
        if(!s[j+12]&&(prev[j+12]>0||foot!==before)){
          const land=prev[j+12]>0;
          if(!splash&&(map!==1||floor>=-.8)){
            const key='sand'+(land?'land':(run?'run':'walk')+(foot%2?'L':'R'));
            this.gather(STEP,key,land?.28:this.self?.158:run?.098:.073,vary());
          }
        }
        if(s[j+23]>prev[j+23]){
          const style=s[j+9],power=s[j+13],rate=pace[s[j+17]];
          const hit=travel[style]*(.57+.43*power)/rate;
          this.gather(CUT,'swing'+style,.172+.109*power,rate*vary(),Math.max(0,hit-.154));
        }
        if(s[j+19]<prev[j+19]){
          this.gather(STRIKE,s[j+17]===0?'shield':'iron',.369,vary());
          if(this.self) this.cue('iron',.132,-.18,.87);
        }else if(this.self&&s[j+18]>.4&&prev[j+18]<=.4) this.cue('lift',.134,-.13,vary());
      }
      if(s[j+4]<prev[j+4]){
        const hit=s[j+24]>=20?'heavy':s[j+16]?'bone':'iron';
        this.gather(STRIKE,hit,.319,vary());
        if(!live||Math.random()<.19){
          const cry=(s[j+16]?'rival':'fighter')+Math.floor(3*Math.random());
          this.gather(CRY,cry,live?.114:.165,vary(),.051);
        }
      }
      if(s[j+11]>=.74&&prev[j+11]<.74) this.gather(FALL,'fall',map===1&&floor<-.8?.085:.258,vary());
    }
    this.flush(now);
    prev.set(s);
  }
}
