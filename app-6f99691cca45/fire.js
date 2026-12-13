// Flame and plume pass. Local anchors are authored in the same units as the
// mesh. Flow travels up through the fuel, sparks and smoke at different rates.
const source=`
struct Frame { vp:mat4x4f, eye:vec4f, right:vec4f }
struct Wick { p:vec4f, fuel:vec4f, drift:vec4f }
@group(0) @binding(0) var<uniform> scene:Frame;
@group(0) @binding(1) var<storage,read> lamps:array<Wick>;
struct V {
  @builtin(position) pos:vec4f,
  @location(0) uv:vec2f,
  @location(1) @interpolate(flat) data:vec4f,
  @location(2) @interpolate(flat) fade:vec2f
}
fn random(s:f32)->f32 {
  var a=fract(vec3f(s)*vec3f(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
// Cubic interpolation on a sheared, time-varying noise lattice.
fn field(p:vec3f)->f32 {
  let f=fract(p);
  let u=f*f*(3.-2.*f);
  let h=dot(floor(p),vec3f(1.,157.,113.));
  var a=vec4f(h,h+1.,h+157.,h+158.);
  var b=a+113.;
  a=fract(a*.1031); b=fract(b*.1031);
  a=a*(a+33.33); b=b*(b+33.33);
  let v=mix(fract(a*(a+a)),fract(b*(b+b)),u.z);
  let w=mix(v.xz,v.yw,u.x);
  return mix(w.x,w.y,u.y);
}
fn flow(p:vec3f)->f32 {
  let q=vec3f(.8*p.x+.6*p.y,.8*p.y-.6*p.x,p.z);
  return .57*field(p)+.29*field(q*2.1+3.7)+.14*field(p*4.17+9.1);
}
@vertex fn rise(@builtin(vertex_index) i:u32,@builtin(instance_index) j:u32)->V {
  let f=lamps[j];
  let kind=f.fuel.x;
  let seed=f.fuel.y;
  let part=f32(i/6u);
  let size=f.p.w;
  let width=f.fuel.z;
  let tm=scene.eye.w;
  let corner=array(vec2f(-1,0),vec2f(1,0),vec2f(1,1),vec2f(-1,0),vec2f(1,1),vec2f(-1,1))[i%6u];
  let cam=scene.eye.xyz-f.p.xyz;
  let range=length(cam);
  let front=cam/max(.0001,range);
  let right=scene.right.xyz;
  var up=vec3f(0,0,1);
  // A small tilt towards the viewer keeps the burning bed visible overhead.
  up=normalize(up-front*front.z*.54);
  var uv=vec2f(corner.x*(width+.61),corner.y*1.85-.22);
  var a=f.fuel.w;
  var lifetime=1.;
  var base=f.p.xyz;
  var scale=size;
  if(part==0.){ // Smoke, lifted and bent by movement of its source.
    let height=select(5.7,8.2,kind==0.);
    let tail=corner.y;
    uv=vec2f(corner.x*1.94,tail);
    base+=f.drift.xyz*tail;
    scale*=select(1.,1.65,kind==0.);
    base.z+=size*select(.26,-.15,kind>=5.);
    base.z+=scale*height*tail;
    base+=right*uv.x*scale;
    a*=select(select(1.,.57,kind==0.),0.,kind==1.||kind==4.);
  }else if(part==1.){
    base+=(right*uv.x+up*uv.y)*scale;
    if(kind>=5.){a=0.;}
  }else{
    // Sparks follow separate buoyant, curling streaks. Their lifetime and
    // lateral speed are resampled when they leave the bed.
    let r=seed+7.51*part;
    let age=tm*(.72+.62*random(r))+r;
    let u=fract(age);
    let id=floor(age)+r;
    let t=sin(3.14159*u);
    let z=.16+(u*(1.-.2*u))*(1.45+2.57*random(id+1.));
    let x=(random(id)-.5)*(width+u)+.11*sin(r+tm*8.+z*2.)*u+.21*u;
    let slope=(.12+.17*random(id))*sin(tm*6.+r)+.14;
    uv=vec2f(corner.x,corner.y*2.-1.);
    let line=uv.y*(.032+.052*random(id+7.));
    let radius=max(.011*size,.00092*range);
    base+=right*(size*(x+line*slope)+radius*uv.x)+up*(size*(z+line))+f.drift.xyz*(.3*u);
    lifetime=t;
    a*=t*select(0.,1.,random(id+13.)>.48&&kind>=2.&&kind<=4.);
  }
  var v:V;
  v.pos=scene.vp*vec4f(base,1.);
  if(a<.001){v.pos=vec4f(0.,0.,-1.,1.);}
  v.data=vec4f(kind,seed,width,part);
  v.fade=vec2f(a,lifetime);
  v.uv=uv;
  return v;
}
@fragment fn burn(v:V)->@location(0) vec4f {
  let kind=v.data.x;
  let seed=v.data.y;
  let width=v.data.z;
  let time=scene.eye.w;
  let part=v.data.w;
  let fade=v.fade.x;
  var x=v.uv.x;
  var y=v.uv.y;
  if(part>1.){
    let falloff=max(0.,1.-dot(v.uv,v.uv))*fade;
    return vec4f(vec3f(1.,.37+.43*v.fade.y,.14)*falloff,.46*falloff);
  }
  if(part==0.){
    let t=time*select(.41,.64,kind==0.);
    let w=select(.27+.74*y,.065+.46*y,kind==0.);
    let curl=field(vec3f(2.8*y-t,seed,.25*t))-.5;
    x-=y*(.45+.4*sin(seed+t*.7)) + (curl+.23*sin(y*7.-t*2.))*(.27+y);
    let p=vec3f(2.4*x,7.*y-t*1.56,seed+.31*t);
    let plume=flow(p+vec3f(1.21*curl,0.,0.));
    let swirl=flow(p*1.37+1.72*plume);
    let radial=1.-smoothstep(.02,w*(.7+swirl),abs(x+w*.78*(swirl-.5)));
    let billow=smoothstep(.12,.77,.61*plume+.39*swirl);
    let remain=smoothstep(.0,.13,y)*(1.-smoothstep(.24,1.,y));
    let alpha=fade*radial*remain*billow*select(.68,.87,kind==6.);
    let steam=vec3f(.39,.388,.413)*(.72+.48*swirl);
    let backlight=vec3f(.28,.12,.014)*(1.-smoothstep(0.,.42,y));
    return vec4f((steam+backlight)*alpha,alpha);
  }
  let t=time*(1.74+.22*sin(seed));
  let wax=kind<=1.;
  let breathe=sin(seed+t*3.)+.6*sin(2.*seed+t*5.31)+.34*sin(8.4*t-seed);
  y/=1.+select(.075,.047,wax)*breathe;
  let h=max(0.,y);
  x-=h*(.06*sin(t*1.3+seed)+.094*sin(seed*.57+t*3.1-2.9*y));
  let halo=exp(-3.88*length(vec2f(x/(width+.34),(y-.34)*1.06)));
  var energy=0.;
  var blue=0.;
  var middle=0.;
  if(wax){
    let shape=sqrt(max(0.,1.-(h*1.9-.92)*(h*1.9-.92)));
    let radius=width*shape*(1.1-.95*h);
    let edge=radius-abs(x);
    energy=smoothstep(-.035,.041,edge)*smoothstep(-.064,.085,y)*(1.-smoothstep(.78,1.04,y));
    middle=smoothstep(-.026,.086,edge)*smoothstep(.03,.31,y);
    blue=energy*(1.-smoothstep(.04,.29,h));
  }else{
    let p=vec3f(x*4.05,y*2.98-t*3.4,seed+t*.58);
    let surge=flow(p*.61);
    let q=p+vec3f(2.1*(surge-.5),.94*surge,.65*surge);
    let f=flow(q);
    let thin=flow(q*1.83+seed);
    x+=(surge-.5)*(.1+.53*h)+(f-.5)*.23*h;
    let r=mix(width,width*.28,smoothstep(.09,1.07,h));
    let edge=abs(x)/max(.01,r);
    let hot=.96-.78*h-.71*edge + (f-.48)*(.84+.76*h) + (thin-.5)*(.29+.46*h) + .39*(surge-.5);
    let base=smoothstep(-.156,.014,y+.074*(f-.4))*(1.-smoothstep(1.13,1.55,h));
    energy=smoothstep(-.12,.16,hot)*base;
    middle=smoothstep(.02,.65,hot)*base;
  }
  let hue=mix(vec3f(1.,.234,.033),vec3f(1.,.73,.19),smoothstep(.0,.54,middle));
  var flame=mix(hue,vec3f(1.,.97,.69),smoothstep(.39,1.,middle));
  flame=mix(flame,vec3f(.43,.47,.96),blue*.83);
  let glow=vec3f(.62,.205,.036)*smoothstep(-.22,.12,y)*halo*(.76+.086*breathe);
  return vec4f((flame*energy+glow)*fade,fade*energy*.89);
}`;

const fuels={wick:[0,.211],lamp:[1,.224],torch:[2,.207],bowl:[3,.85],kiln:[4,.72],vent:[5,0],chimney:[6,0]};
export function makeFire(device,format,info,units=1,samples=4){
 const staticWicks=info.sources??[],trails=new Map();
 for(const p of info.world?.props||[]){
   const c=Math.cos(p.angle),s=Math.sin(p.angle);
   for(const [u,v,h,key,size] of info.wicks?.[p.key]||[]){
     staticWicks.push({x:p.x+c*p.sx*u+s*p.sy*v,y:p.y-s*p.sx*u+c*p.sy*v,z:p.z+h*p.sz,
       key,h:size*p.sz,seed:staticWicks.length*.8137,owner:p.owner});
   }
 }
 const shader=device.createShaderModule({label:'Wicks, sparks and smoke',code:source});
 const blend={operation:'add',srcFactor:'one',dstFactor:'one-minus-src-alpha'};
 const pipeline=device.createRenderPipeline({
   label:'Flames',layout:'auto',vertex:{module:shader,entryPoint:'rise'},
   fragment:{module:shader,entryPoint:'burn',targets:[{format,blend:{color:blend,alpha:blend}}]},
   multisample:{count:samples},depthStencil:{format:'depth24plus',depthCompare:'less-equal',depthWriteEnabled:false}
 });
 const data=new Float32Array(12*512);
 const uniform=device.createBuffer({size:96,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
 const emitters=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
 const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
   {binding:0,resource:{buffer:uniform}},{binding:1,resource:{buffer:emitters}}
 ]});
 return {draw(pass,g,time,eye,yaw,pitch,params){
   const visible=[],[ex,ey,ez]=eye,s=Math.sin(yaw),c=Math.cos(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
   function visit(p){
     const x=p.x-ex,y=p.y-ey,z=p.z-ez,d=Math.hypot(x,y,z),reach=Math.min(39*units,14*units+94*p.h);
     if(d>reach||cp*(x*s+y*c)+sp*z<-p.h*9||g?.opened.has(p.owner))return;
     const fade=Math.min(1,(reach-d)*.22/units);
     visible.push({p,d,fade});
   }
   for(const p of staticWicks)visit(p);
   if(g?.loot)for(const [i,[x,y,z]] of g.loot.hands){
     const t=trails.get(i),dt=t?time-t.time:1;
     const follow=(v,w)=>Math.max(-1.25,Math.min(1.25,(w-v)*2.15));
     const q=dt<.45&&dt>=0?{x:x+(t.x-x)*Math.exp(-4.5*dt),y:y+(t.y-y)*Math.exp(-4.5*dt)}:{x,y};
     trails.set(i,{...q,time});
     visit({x,y,z,key:'torch',h:.415,seed:73.4+i*3.38,dx:follow(x,q.x),dy:follow(y,q.y)});
   }
   if(!visible.length)return;
   visible.sort((a,b)=>a.d-b.d);
   if(visible.length>512)visible.length=512;
   let j=0;
   for(let k=visible.length-1;k>=0;k--){
     const {p,fade}=visible[k],[type,width]=fuels[p.key];
     data.set([p.x,p.y,p.z,p.h,type,p.seed,width,fade,p.dx||0,p.dy||0,0,0],j);
     j+=12;
   }
   device.queue.writeBuffer(uniform,0,params,0,24);
   device.queue.writeBuffer(emitters,0,data,0,j);
   pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.draw(6*11,visible.length);
 }};
}
