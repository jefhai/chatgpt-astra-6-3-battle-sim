// Each burst is a function of its own birth time. Rebuilding the short-lived
// plume from its seed lets any camera observe it, even after switching views.
const shader=`
struct Camera { vp:mat4x4f, right:vec4f, up:vec4f, eye:vec4f }
struct Particle { pos:vec4f, axis:vec4f, state:vec4f }
@group(0) @binding(0) var<uniform> cam:Camera;
@group(0) @binding(1) var<storage,read> sprites:array<Particle>;
@group(0) @binding(2) var field:texture_2d<f32>;
@group(0) @binding(3) var repeatLinear:sampler;

struct Varying {
  @builtin(position) clip:vec4f,
  @location(0) uv:vec2f,
  @location(1) @interpolate(flat) state:vec4f,
  @location(2) @interpolate(flat) age:f32
}
@vertex fn place(@builtin(vertex_index) i:u32,@builtin(instance_index) j:u32)->Varying {
  let p=sprites[j];
  let q=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(1,1),vec2f(-1,-1),vec2f(1,1),vec2f(-1,1))[i];
  let local=q.x*p.axis.xy+q.y*p.axis.zw;
  let world=p.pos.xyz+cam.right.xyz*local.x+cam.up.xyz*local.y;
  return Varying(cam.vp*vec4f(world,1.),q,p.state,p.pos.w);
}
fn cloud(p:vec2f)->vec2f{
  return textureSampleLevel(field,repeatLinear,p/128.,0.).rg;
}
fn shade(rgb:vec3f,heat:f32,opacity:f32)->vec4f{
  let color=select(rgb,vec3f(heat),cam.eye.w>.5);
  return vec4f(color*opacity,opacity);
}
@fragment fn light(v:Varying)->@location(0) vec4f {
  let q=v.uv;
  let radius=dot(q,q);
  if(radius>1.){discard;}
  let tag=v.state.x;
  let seed=v.state.y;
  let t=v.age;
  let hot=v.state.z;
  let scale=v.state.w;
  if(tag<.5){
    // Zero opacity gives the instantaneous core an additive falloff.
    let a=scale*pow(1.-radius,4.);
    return vec4f(a*select(vec3f(1.84,.964,.324),vec3f(1.58),cam.eye.w>.5),0.);
  }
  if(tag>2.5){
    if(tag<3.5){
      let spark=(1.-radius)*(1.-radius)*(.71-.29*q.y);
      let ember=mix(vec3f(1.31,.23,.018),vec3f(1.8,1.43,.68),hot);
      return shade(ember,1.52,spark*scale);
    }
    // Broken flakes have irregular edges and rotate through a lit face.
    let face=q.x+q.y*.43;
    if(abs(face)>.83||q.y-q.x*.18>.52+seed*.4){discard;}
    let gleam=select(.125,.338,face>.32)*(.69+.31*sin(seed*60.+t*19.));
    return shade(vec3f(gleam*.94,gleam*.81,gleam*.66)+vec3f(1.,.31,.06)*hot,gleam+hot*.83,scale);
  }
  // Layer stationary curls and a moving filament field. The inner and
  // outer contacts roll at different speeds as the cap spreads upward.
  let uv=q*2.18+vec2f(seed*92.1,seed*31.2);
  let speed=t*(.85+.32*seed);
  let swirl=cloud(uv-vec2f(0.,speed*.46))-.5;
  let warped=uv+swirl*.86+vec2f(q.y,-q.x)*.27*sin(speed);
  let f=cloud(warped*2.42-vec2f(speed*.37,speed*1.32));
  let high=cloud(warped*6.24+f*.86-vec2f(speed*.51,speed*1.9));
  let grain=cloud(uv*16.+high*1.13-speed*2.9);
  let rough=dot(vec4f(swirl.x+.5,f.x,high.y,grain.y),vec4f(.38,.32,.21,.09));
  let billow=1.-sqrt(radius)+1.22*(rough-.48);
  let mask=smoothstep(-.055,.43,billow)*(1.-smoothstep(.72,1.,radius));
  let rim=(1.-smoothstep(.08,.72,billow))*(.42+high.x*.6);
  let sun=clamp(.36*q.y-.22*q.x+rough*.81+rim*.4,0.,1.);
  if(tag>1.5){
    let dust=mix(vec3f(.223,.166,.126),vec3f(.722,.61,.449),sun);
    let steam=mix(vec3f(.314,.486,.505),vec3f(.921,.982,.996),sun);
    let lit=select(dust,steam,tag>2.2)+vec3f(.95,.33,.027)*hot;
    return shade(lit,.22+.23*sun+hot*.61,mask*scale);
  }
  let fold=clamp(.43*rough+.28*f.y+.23*high.x+.17*grain.y,0.,1.);
  let burn=hot*(.57+.33*billow+.81*fold+.16*rim);
  let coal=vec3f(.074,.061,.056)+vec3f(.285,.261,.224)*sun;
  let smoke=mix(coal,vec3f(.514,.465,.402),smoothstep(1.,4.3,t)*.65);
  let fire=mix(vec3f(.54,.054,.002),vec3f(1.38,.43,.028),smoothstep(.43,.92,burn));
  let core=mix(fire,vec3f(1.44,1.27,.97),smoothstep(.77,1.37,burn));
  let rgb=mix(smoke,core,smoothstep(.41,.68,burn));
  let heat=.117+.19*sun+.79*smoothstep(.26,1.14,burn)+.12*hot;
  return shade(rgb,heat,mask*scale);
}`;

const clamp01=x=>Math.max(0,Math.min(1,x));
const fade=(age,end)=>clamp01((end-age)/(end*.43));
const maxHits=8, stride=12, perHit=256;
function random(seed){
  let state=seed|1;
  return ()=>{
    state^=state<<13;state^=state>>>17;state^=state<<5;
    return (state>>>0)/4294967296;
  };
}

export async function makeBlasts(device,format,samples,mobile){
  const module=device.createShaderModule({label:'Impact, soot and embers',code:shader});
  const errors=(await module.getCompilationInfo()).messages.filter(m=>m.type==='error');
  if(errors.length)throw Error(errors.map(m=>'Impact '+m.lineNum+' '+m.message).join('\n'));
  const blend={srcFactor:'one',dstFactor:'one-minus-src-alpha'};
  const pipeline=device.createRenderPipeline({
    label:'Airborne debris',layout:'auto',vertex:{module,entryPoint:'place'},
    fragment:{module,entryPoint:'light',targets:[{format,blend:{color:blend,alpha:blend}}]},
    multisample:{count:samples},depthStencil:{format:'depth24plus',depthCompare:'less-equal',depthWriteEnabled:false}
  });
  const data=new Float32Array(maxHits*perHit*stride);
  const camera=new Float32Array(28);
  const uniforms=device.createBuffer({size:camera.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const sprites=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
  const noise=device.createTexture({size:[128,128],format:'rg8unorm',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  const rng=random(971761);
  device.queue.writeTexture({texture:noise},Uint8Array.from({length:128*128*2},()=>rng()*256),{bytesPerRow:256},[128,128]);
  const sampler=device.createSampler({addressModeU:'repeat',addressModeV:'repeat',magFilter:'linear',minFilter:'linear'});
  const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
    {binding:0,resource:{buffer:uniforms}},{binding:1,resource:{buffer:sprites}},
    {binding:2,resource:noise.createView()},{binding:3,resource:sampler}
  ]});
  const pool=[],order=[];
  function prepare(cam,params,clock){
    order.length=0;
    const list=cam.blasts||[],offset=params.length-36;
    params[offset]=Number(!!cam.thermal);params[offset+1]=0;
    params[offset+2]=cam.focusHeight??0;
    if(!list.length)return;
    const [ex,ey,ez]=cam.eye;
    const rx=params[20],ry=params[21],fx=params[28],fy=params[29],fz=params[30];
    const ux=ry*fz,uy=-rx*fz,uz=rx*fy-ry*fx;
    camera.set(params.subarray(0,16));
    camera.set([rx,ry,0,0,ux,uy,uz,0,ex,ey,ez,Number(!!cam.thermal)],16);
    let age=0;
    // Project the velocity of each streak into the current camera basis.
    // Smoke lobes sort globally, so overlapping bursts and camera rotation
    // show the nearer cap passing in front of anything beyond it.
    function emit(x,y,z,w,h,angle,kind,seed,heat,alpha){
      const depth=(x-ex)*fx+(y-ey)*fy+(z-ez)*fz;
      const nearFade=clamp01((depth-5)/Math.max(15,w*1.7));
      alpha*=nearFade;
      if(depth<=2||alpha<.005)return;
      const d=order.length;
      const p=pool[d]??={a:new Float32Array(stride),depth:0};
      const v=p.a,c=Math.cos(angle),s=Math.sin(angle);
      v[0]=x;v[1]=y;v[2]=z;v[3]=age;
      v[4]=c*w;v[5]=s*w;v[6]=-s*h;v[7]=c*h;
      v[8]=kind;v[9]=seed;v[10]=heat;v[11]=alpha;
      p.depth=depth;order.push(p);
    }
    for(let i=Math.max(0,list.length-maxHits);i<list.length;i++){
      const {x,y,z,born}=list[i];
      age=clock-born;
      if(age<0||age>14)continue;
      const wet=params[288]===1&&z<2;
      const floor=wet?Math.max(z,0):z;
      params.set([x,y,floor,age],offset+4+params[offset+1]++*4);
      if(age>=5.6)continue;
      const r=random(Math.floor(x*1723+y*1051+born*10003));
      const t=age, surge=1-Math.exp(-t*9);
      // IR sees partial silhouettes through the thinning cap before its
      // last wisps clear. Soot density falls independently of temperature.
      const density=cam.thermal ? .16+.84*Math.exp(-2.73*Math.max(0,t-.31)) :
        .43+.57*Math.exp(-1.43*Math.max(0,t-.61));
      if(t<.4)emit(x,y,floor+62,380,380,0,0,0,1,Math.exp(-t*12));
      // Delayed, individually expanding fire pockets, lofted by the column.
      for(let j=0;j<(mobile?12:19);j++){
        const angle=j*2.4+r()*.53,seed=r(),swirl=r(),radius=r();
        const time=t-(j<4?0:seed*.29);
        const duration=2.42+3.18*swirl;
        if(time<0||time>=duration)continue;
        const spread=1-Math.exp(-time*6);
        const u=time/duration;
        const orbit=angle+time*(seed-.5)*.63;
        const lateral=spread*(29+101*radius)+time*(24+seed*16);
        const size=19+spread*(78+seed*61)+time*39;
        const rise=27+spread*(53+122*swirl)+time*(41+swirl*63);
        const heat=clamp01(1.5-time*(1.65+.47*radius)-seed*.35);
        const opacity=density*(.96-.54*u)*fade(time,duration)*(j<4?1:clamp01(time*11));
        emit(x+Math.cos(orbit)*lateral-time*49,y+Math.sin(orbit)*lateral+time*19,
          floor+rise,size,size*(.88+swirl*.29),angle+time*(seed-.5),1,seed,heat,opacity);
      }
      if(t>=2.3)continue;
      // Radial ground-hugging skirt. The flooded shrine throws vapor instead.
      for(let j=0;j<(mobile?20:31);j++){
        const angle=j*2.4+r()*.23,seed=r(),height=r(),size=r();
        const distance=(169+seed*202)*(1-Math.exp(-t*(2.2+size*2.6)))+t*38;
        const width=19+surge*(42+53*size)+t*38;
        const life=1.05+1.24*height;
        const lift=wet?Math.max(0,t*(height*340+183-347*t)):surge*(16+height*42)+t*28;
        emit(x+Math.cos(angle)*distance-t*31,y+Math.sin(angle)*distance,floor+6+lift,
          width,width*(wet?1.3:.77),height-.5,wet?2.3:2,seed,.55*Math.exp(-t*6),(.84-.2*size)*fade(t,life));
      }
      // Thin incandescent trails and tumbling fragments share a launch point
      // with each dust spout and settle before the smoke has dispersed.
      for(let j=0;j<(mobile?92:184);j++){
        const rock=j%4===0;
        const angle=(j%15)*2.4+.18*r(),seed=r(),speed=r(),scale=r();
        const dx=Math.cos(angle),dy=Math.sin(angle);
        const lift=147+589*seed,flight=lift/341;
        if(t>flight)continue;
        const travel=(rock?190:341)+521*speed;
        const drag=1.2+seed;
        const distance=travel*(1-Math.exp(-t*drag))/drag;
        const vx=travel*Math.exp(-t*drag)*dx,vy=travel*Math.exp(-t*drag)*dy,vz=lift-682*t;
        const right=rx*vx+ry*vy,up=ux*vx+uy*vy+uz*vz;
        const radius=rock?3.2+scale*9.4:1.1+scale*2.4;
        const stretch=rock?radius*1.25:radius+Math.hypot(right,up)*(.011+.024*scale);
        const spin=rock?angle+t*(6+17*seed):Math.atan2(-right,up);
        const heat=clamp01(1-t/(.41+.93*speed));
        emit(x+dx*distance,y+dy*distance,floor+16+t*(lift-341*t),radius,stretch,spin,
          rock?4:3,seed,rock?heat*heat*.6:heat,fade(t,flight)*(rock?1:heat));
      }
    }
    if(!order.length)return;
    order.sort((a,b)=>b.depth-a.depth);
    for(let i=0;i<order.length;i++)data.set(order[i].a,i*stride);
    device.queue.writeBuffer(uniforms,0,camera);
    device.queue.writeBuffer(sprites,0,data,0,order.length*stride);
  }
  function draw(pass){
    if(!order.length)return;
    pass.setPipeline(pipeline);pass.setBindGroup(0,group);
    pass.draw(6,order.length);
  }
  return {prepare,draw};
}
