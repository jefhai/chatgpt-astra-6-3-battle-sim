// Drowned Choir. A staggered shallow-water grid with a fixed bed and free surface.
// Coordinates increase with world X and Y, including the texture's positive V.
const width=768, height=640, dx=11, step=1/40, capacity=30000, maxSteps=6;

function bathymetry(device,world) {
  // Sample the tide map once, independently of the current menu selection.
  // The elevation matches map 1 in grounds.js. Circular piers and islands
  // are cut out before calculating the depth at each shared cell face.
  const depth=new Float32Array(width*height);
  for(let j=0;j<height;j++){
    const y=dx*(j+.5-height/2), a=24*Math.cos(.0024*y), b=23-.024*Math.abs(y);
    for(let i=0;i<width;i++){
      const x=dx*(i+.5-width/2);
      const h=b-a*Math.sin(.00155*x)-17*Math.sin(.0021*y+.0015*x);
      depth[j*width+i]=h>=1/512?h:0;
    }
  }
  for(const [x,y,r] of world.obstacles||[]){
    const u=x/dx+width/2-.5, v=y/dx+height/2-.5, radius=r/dx;
    for(let j=Math.max(0,Math.ceil(v-radius));j<=Math.min(height-1,v+radius);j++){
      const half=Math.sqrt(Math.max(0,radius*radius-(j-v)*(j-v)));
      const lo=Math.max(0,Math.ceil(u-half)), hi=Math.min(width-1,Math.floor(u+half));
      if(lo<=hi) depth.fill(0,j*width+lo,j*width+hi+1);
    }
  }
  // Fixed point avoids requiring float32-filterable. A dry neighbour sets
  // the shared face depth to zero, so its normal discharge vanishes.
  const bed=new Uint16Array(depth.length*4);
  const face=(a,b)=>a>0&&b>0 ? Math.round(1024*a*b/(a+b)) : 0;
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const k=j*width+i, h=depth[k];
    if(!h)continue;
    const edge=Math.min(i,j,width-1-i,height-1-j);
    const sponge=Math.max(0,1-edge/22);
    bed[4*k]=Math.round(512*h);
    bed[4*k+1]=i+1<width ? face(h,depth[k+1]) : 0;
    bed[4*k+2]=j+1<height ? face(h,depth[k+width]) : 0;
    bed[4*k+3]=Math.round(65535*Math.exp(-step*22*sponge*sponge));
  }
  const texture=device.createTexture({label:'Lagoon face depths',size:[width,height],
    format:'rgba16uint',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  device.queue.writeTexture({texture},bed,{bytesPerRow:width*8},[width,height]);
  return texture.createView();
}

const disturbances=`
struct Varying {
  @builtin(position) clip:vec4f,
  @location(0) delta:vec2f,
  @location(1) @interpolate(flat) flow:vec4f,
  @location(2) @interpolate(flat) strength:vec4f,
}
@group(0) @binding(0) var<uniform> elapsed:f32;

@vertex fn stamp(@builtin(vertex_index) i:u32, @location(0) motion:vec4f,
                  @location(1) pulse:vec4f)->Varying {
  let corner=array<vec2f,4>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(1,1))[i];
  let r=clamp(pulse.x,12.,125.);
  let moving=clamp(pulse.w,0.,1.);
  let dt=mix(1.,elapsed*7.5,moving);
  let velocity=motion.zw;
  let speed=length(velocity);
  let heading=velocity/max(24.,speed);
  let offset=corner*(r+6.);
  let center=motion.xy-heading*min(speed*.5*elapsed,r*.44)*moving;
  let clip=(center+offset)/vec2f(4224.,-3520.);
  // A radial velocity field produces a central depression and compensating
  // outward crest. Moving bodies also develop a bow wave along their heading.
  let q=dt*clamp(pulse.y,-250.,250.)*.5*r;
  return Varying(vec4f(clip,0.,1.),offset/r,
                 vec4f(heading,moving,5.5/r),
                 vec4f(q/4096.,dt*clamp(pulse.z,0.,1.),0.,0.));
}

fn profile(x:vec2f)->f32 {
  let a=max(0.,1.-dot(x,x)); return a*a;
}

@fragment fn deposit(v:Varying)->@location(0) vec4f {
  let x=v.delta;
  let shift=v.flow.w;
  let radial=mix(1.,.33,v.flow.z);
  let forward=v.flow.xy*mix(.12,.82,v.flow.z);
  // Sample each discharge at its own half-cell offset. The foam is centred.
  let east=x+vec2f(shift,0.);
  let north=x+vec2f(0.,shift);
  let impulse=vec2f((radial*east.x+forward.x)*profile(east),
                    (radial*north.y+forward.y)*profile(north));
  let froth=profile(x+v.flow.xy*(.32*v.flow.z));
  return vec4f(impulse*v.strength.x,froth*v.strength.y,0.);
}`;

const evolution=`
// eta_t = -div(H u), u_t = -g grad(eta) - drag*u.
// Leapfrog in time: velocity lives half a step ahead of elevation.
// max depth <=64, so dt*sqrt(2*g*H)/dx <= 0.645, below the 2D CFL limit.
const dt:f32=.025;
const ratio:f32=dt/11.;
const last=vec2i(767,639);
const east=vec2i(1,0);
const north=vec2i(0,1);
@group(0) @binding(0) var state:texture_2d<f32>;
@group(0) @binding(1) var bed:texture_2d<u32>;
@group(0) @binding(2) var result:texture_storage_2d<rgba16float,write>;
@group(0) @binding(3) var kicks:texture_2d<f32>;

fn column(p:vec2i)->vec4f {
  return vec4f(textureLoad(bed,p,0))/vec4f(512.,512.,512.,65535.);
}
fn readCell(p:vec2i)->vec4f {
  return textureLoad(state,clamp(p,vec2i(0),last),0);
}

@compute @workgroup_size(16,8)
fn momentum(@builtin(global_invocation_id) tid:vec3u) {
  let p=vec2i(tid.xy);
  let d=column(p);
  if(d.x<=0.){
    textureStore(result,p,vec4f(0.)); return;
  }
  let s=readCell(p);
  let pulse=textureLoad(kicks,p,0);
  let slope=vec2f(readCell(p+east).x,readCell(p+north).x)-s.xx;
  let h=d.yz;
  let drag=vec2f(1.)/(vec2f(1.033)+.19/(h+1.));
  // Accumulated discharges are scaled down in the half-float splat target.
  let force=pulse.xy*4096./max(h,vec2f(7.));
  let v=(s.zw-627.*ratio*slope+force)*drag*d.w;
  // Bound the Froude number when overlapping sources hit one cell. Even
  // with four simultaneous inflows, the total upwind weight stays below 1.
  let vmax=.54*sqrt(627.*h);
  let u=clamp(v,-vmax,vmax);
  let foam=s.y+(1.-s.y)*min(pulse.z,1.);
  textureStore(result,p,vec4f(s.x,foam,u));
}

@compute @workgroup_size(16,8)
fn continuity(@builtin(global_invocation_id) tid:vec3u) {
  let p=vec2i(tid.xy);
  let d=column(p);
  if(d.x<=0.){
    textureStore(result,p,vec4f(0.)); return;
  }
  let s=readCell(p);
  let west=readCell(p-east);
  let south=readCell(p-north);
  let right=readCell(p+east);
  let up=readCell(p+north);
  let depthIn=vec2f(column(max(p-east,vec2i(0))).y,column(max(p-north,vec2i(0))).z);
  let incoming=vec2f(west.z,south.w)*select(vec2f(0.),vec2f(1.),p>vec2i(0));
  let flux=d.yz*s.zw-depthIn*incoming;
  let lift=-ratio*(flux.x+flux.y);
  let limit=min(.72*d.x,10.);
  let eta=clamp((s.x+lift)*d.w,-limit,limit);
  // Upwind transport of a bounded foam concentration on the same wet faces.
  let a=ratio*max(incoming,vec2f(0.));
  let b=ratio*max(-s.zw,vec2f(0.));
  let drift=dot(a,vec2f(west.y,south.y)-s.yy)+dot(b,vec2f(right.y,up.y)-s.yy);
  let breaking=smoothstep(.46,2.7,lift)*.094;
  let foam=clamp((s.y+drift)*.975+breaking,0.,1.)*d.w;
  textureStore(result,p,vec4f(eta,foam,s.zw));
}`;

// update() records commands in the caller's frame encoder. The returned index
// selects the view to sample at worldXY / vec2(8448,7040) + 0.5.
// RGBA = elevation, foam concentration, east-face speed, north-face speed.
export function createTide(device,world) {
  const usage=GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING|
              GPUTextureUsage.RENDER_ATTACHMENT;
  const field=label=>device.createTexture({label,size:[width,height],
    format:'rgba16float',usage}).createView();
  const views=[field('Lagoon A'),field('Lagoon B')];
  const work=field('Half-step currents'),impulses=field('Accumulated displacements');
  const bed=bathymetry(device,world);
  const vb=device.createBuffer({label:'Footsteps and bow waves',size:capacity*32,
    usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
  const timing=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const elapsed=new Float32Array(1);
  const splats=device.createShaderModule({label:'Water displacements',code:disturbances});
  const add={srcFactor:'one',dstFactor:'one',operation:'add'};
  const spread=device.createRenderPipeline({
    label:'Displacement accumulation',layout:'auto',
    vertex:{module:splats,entryPoint:'stamp',buffers:[{
      arrayStride:32,stepMode:'instance',attributes:[
        {shaderLocation:0,offset:0,format:'float32x4'},
        {shaderLocation:1,offset:16,format:'float32x4'}]}]},
    primitive:{topology:'triangle-strip'},
    fragment:{module:splats,entryPoint:'deposit',
      targets:[{format:'rgba16float',blend:{color:add,alpha:add}}]}
  });
  const clockGroup=device.createBindGroup({layout:spread.getBindGroupLayout(0),
    entries:[{binding:0,resource:{buffer:timing}}]});
  const module=device.createShaderModule({label:'Shallow water',code:evolution});
  const pipeline=entryPoint=>device.createComputePipeline({layout:'auto',
    label:entryPoint,compute:{module,entryPoint}});
  const advance=pipeline('momentum'),integrate=pipeline('continuity');
  const group=(pipe,...resources)=>device.createBindGroup({layout:pipe.getBindGroupLayout(0),
    entries:resources.map((resource,binding)=>({resource,binding}))});
  const kick=views.map(view=>group(advance,view,bed,work,impulses));
  const flow=views.map(view=>group(integrate,work,bed,view));
  const attachment=view=>({view,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]});
  const clear=(enc,...targets)=>enc.beginRenderPass({colorAttachments:targets.map(attachment)}).end();
  let index=0,previous=null,remainder=0,pending=false;
  function update(enc,clock,reset,data,count) {
    if(reset||previous===null||clock<previous){
      clear(enc,...views,impulses);
      index=0;remainder=0;pending=false;previous=clock;
    }else if(clock===previous){
      return index;
    }
    const dt=Math.min(clock-previous,step*maxSteps);
    previous=clock;
    remainder+=dt;
    const n=Math.min(count|0,capacity,Math.floor((data?.length||0)/8));
    if(n>0){
      elapsed[0]=dt;
      device.queue.writeBuffer(timing,0,elapsed);
      device.queue.writeBuffer(vb,0,data,0,n*8);
      const target=attachment(impulses);
      target.loadOp=pending?'load':'clear';
      const pass=enc.beginRenderPass({label:'Wakes',colorAttachments:[target]});
      pass.setPipeline(spread);
      pass.setBindGroup(0,clockGroup);
      pass.setVertexBuffer(0,vb);
      pass.draw(4,n);
      pass.end();
      pending=true;
    }
    // Frames shorter than a tick leave their additive deposits intact.
    // A long frame may run several substeps, but every deposit acts once.
    while(remainder+1e-9>=step){
      const pass=enc.beginComputePass({label:'Shallow water step'});
      pass.setPipeline(advance);
      pass.setBindGroup(0,kick[index]);
      pass.dispatchWorkgroups(width/16,height/8);
      index^=1;
      pass.setPipeline(integrate);
      pass.setBindGroup(0,flow[index]);
      pass.dispatchWorkgroups(width/16,height/8);
      pass.end();
      if(pending){clear(enc,impulses);pending=false;}
      remainder-=step;
    }
    return index;
  }
  return {views,update};
}
