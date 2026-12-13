import {createTide} from './tidal.js';
import {crowdPose,drawActor} from './actors.js';
import {budget,limit} from './muster.js';
import {salute,groupSalute} from './victory.js';
import {makeFire} from './fire.js';
import {makePost} from './post.js';
import {makeBlasts} from './blast_fx.js';
import {shockPose} from './knockdown.js';
import {uploadGeometry,loadTextures} from './gpu_assets.js';
export {loadTextures};
import {ground} from './grounds.js';
export {ground};
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
function dice(i) {
  let n=Math.imul(i+211,0x45d9f3b);
  n=Math.imul(n^(n>>>16),0x7feb352d);
  return ((n^(n>>>16))>>>0)/4294967296;
}
export function identity(team,num){
  // Each local muster number is stable across army sizes.
  const id=num+limit*team, q=(i)=>dice(11*id+i);
  return {id,scale:.948+q(1)*.112,width:.918+q(2)*.19,wear:.16+((id*7919+1127)%20011)/20011*.83,
          variant:1+Math.floor(q(5)*3),seed:(id*503%20011+1)/20012};
}
const S = Math.sin, C = Math.cos;
const maxDraws = 2*budget+24576;

// A soldier may leave the camera halfway through a fall. Only reuse a
// settled pose when the last sample actually reached the clip's final key.
export function poseDue(anim,age,duration,clock,interval){
  const sampled=anim.state?.death;
  if(sampled===undefined || (sampled<0)!==(age<0))return true;
  if(age>=duration)return sampled<duration;
  return sampled>=duration || clock-anim.stamp>=interval;
}

// Reserve the last shared pose for fully settled bodies. The two armies
// have different clip lengths, so bucket the fall by its progress.
export function fallSlot(age,duration){
  return age>=duration?63:52+Math.min(10,Math.floor(11*age/duration));
}

// Estimate the range to the nth closest soldier independent of facing.
// In a crowd shrink both blend zones without dropping a random soldier's
// detail whenever a neighbour steps closer or crosses the screen edge.
function rangeLimit(bins,n,limit){
  for(let i=0;i<bins.length && i*32<limit;i++){
    if(n<=bins[i])return Math.min(limit,32*(i+n/bins[i]));
    n-=bins[i];
  }
  return limit;
}

// 0, 1 and 2 are the three meshes. A fractional part requests the adjacent
// level too, with complementary coverage on the same pose.
export function modelLevel(distance,high,medium){
  const next=distance>=high;
  const x=clamp((distance/(next?medium:high)-.70)/.30,0,1);
  return (next?1:0)+x*x*(3-2*x);
}

// View looking along local +Y, right +X and up +Z. WebGPU depth is [0,1].
export function project(eye,yaw,pitch,aspect,fov,near,far) {
  const c=C(yaw),s=S(yaw),a=C(pitch),b=S(pitch);
  const k=1/Math.tan(fov*Math.PI/360), scale=far/(far-near);
  const x=[c*k/aspect,-s*k/aspect,0], y=[-s*b*k,-c*b*k,a*k], f=[s*a,c*a,b];
  const dot=v=>-v.reduce((v,x,i)=>v+x*eye[i],0);
  return [x[0],y[0],scale*f[0],f[0], x[1],y[1],scale*f[1],f[1],
          0,y[2],scale*b,b, dot(x),dot(y),scale*(dot(f)-near),dot(f)];
}

export async function renderer(canvas,info,geometry,images,code,reportError) {
  const mobile=canvas.dataset.mobile==='1';
  const adapter=await navigator.gpu?.requestAdapter();
  if(!adapter)throw Error('WebGPU is unavailable. Use a WebGPU-enabled browser and device.');
  const device=await adapter.requestDevice();
  device.lost.then(x=>reportError(Error('WebGPU device lost. Reload to reconnect. '+x.message)));
  device.onuncapturederror=e=>reportError(e.error);
  const context=canvas.getContext('webgpu'),format=navigator.gpu.getPreferredCanvasFormat();
  context.configure({device,format,alphaMode:'opaque'});
  const shader=device.createShaderModule({label:'Astra 6.3 Battle Sim · Battlefield',code});
  const messages=(await shader.getCompilationInfo()).messages.filter(m=>m.type==='error');
  if(messages.length) throw Error(messages.map(m=>m.lineNum+' '+m.message).join('\n'));
  const {vb,ib,updateSkin}=uploadGeometry(device,info,geometry);
  const buffer=(size,flags)=>device.createBuffer({size,usage:flags|GPUBufferUsage.COPY_DST});
  const parameters=new Float32Array(32+4*64+4+4*9);
  const models=new Float32Array(24*maxDraws);
  const uniforms=buffer(parameters.byteLength,GPUBufferUsage.UNIFORM);
  const instances=buffer(models.byteLength,GPUBufferUsage.STORAGE);
  const bones=new Float32Array(1024*64*16);
  // 320 individual and 10×64 shared slots, plus an independent block for
  // visible ragdolls. Grow only that block when multiple impacts overlap.
  const baseSlots=960;
  let fallen=new Float32Array(64*1024);
  let palette=buffer(bones.byteLength,GPUBufferUsage.STORAGE);
  const shadowSize=mobile?1536:3072;
  const shadowTexture=device.createTexture({size:[shadowSize,shadowSize],format:'depth32float',
    usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING}).createView();
  const shadowSampler=device.createSampler({compare:'less-equal',minFilter:'linear',magFilter:'linear'});
  const V=GPUShaderStage.VERTEX,F=GPUShaderStage.FRAGMENT;
  const layout=entries=>device.createBindGroupLayout({entries});
  const materials=layout([{binding:0,visibility:F,texture:{}},{binding:1,visibility:F,sampler:{}},{binding:2,visibility:F,texture:{}}]);
  const common=[{binding:0,visibility:V|F,buffer:{type:'uniform'}},{binding:1,visibility:V,buffer:{type:'read-only-storage'}},{binding:4,visibility:V,buffer:{type:'read-only-storage'}}];
  const depthLayout=layout(common);
  const sceneLayout=layout([...common,{binding:2,visibility:F,texture:{sampleType:'depth'}},
    {binding:3,visibility:F,sampler:{type:'comparison'}}]);
  const uniformEntries=[{binding:0,resource:{buffer:uniforms}},{binding:1,resource:{buffer:instances}},{binding:4,resource:{buffer:palette}}];
  let depthGroup,sceneGroup;
  function allocatePoses(n){
    if(n*1024>fallen.length){
      fallen=new Float32Array(1024*Math.min(budget,2**Math.ceil(Math.log2(n))));
      palette.destroy();
      palette=buffer(baseSlots*4096+fallen.byteLength,GPUBufferUsage.STORAGE);
      uniformEntries[2].resource={buffer:palette};
    }else if(depthGroup)return;
    depthGroup=device.createBindGroup({layout:depthLayout,entries:uniformEntries});
    sceneGroup=device.createBindGroup({layout:sceneLayout,entries:[...uniformEntries,
      {binding:2,resource:shadowTexture},{binding:3,resource:shadowSampler}]});
  }
  allocatePoses(0);
  const bindings=await loadTextures(device,images,materials,mobile);
  const buffers=[{arrayStride:48,attributes:[
    {shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'},
    {shaderLocation:2,offset:24,format:'float32x2'},{shaderLocation:3,offset:32,format:'float32x4'}]}];
  const ps=(...bindGroupLayouts)=>device.createPipelineLayout({bindGroupLayouts});
  const depthPipe=device.createRenderPipeline({
    layout:ps(depthLayout),vertex:{module:shader,entryPoint:'vsDepth',buffers},
    depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less'}
  });
  const samples=4;
  const multisample={count:samples};
  const depthStencil={format:'depth24plus',depthCompare:'less',depthWriteEnabled:true};
  const base={
    layout:ps(sceneLayout,materials),vertex:{module:shader,entryPoint:'vsMain',buffers},
    fragment:{module:shader,entryPoint:'fsMain',targets:[{format}]},multisample,depthStencil
  };

  const both=device.createRenderPipeline(base);
  // The tidal plain uses a reduced-resolution planar reflection. The reflected
  // pass only samples the light map, never its own output.
  const reflectPipe=device.createRenderPipeline({...base,multisample:{count:1},
    vertex:{module:shader,entryPoint:'vsMirror',buffers},
    fragment:{module:shader,entryPoint:'fsMirror',targets:[{format:'rgba8unorm'}]}});
  const surfaceLayout=layout([{binding:0,visibility:F,texture:{}},{binding:1,visibility:V|F,sampler:{}},
    {binding:2,visibility:V|F,texture:{}},{binding:3,visibility:F,texture:{}}]);
  const mirrorSampler=device.createSampler({magFilter:'linear',minFilter:'linear'});
  const waterPipe=device.createRenderPipeline({...base,layout:ps(sceneLayout,materials,surfaceLayout),
    vertex:{module:shader,entryPoint:'vsWater',buffers},
    fragment:{module:shader,entryPoint:'fsWater',targets:[{format}]}});
  // Only nearby splashes need airborne drops. Keep their birth times in
  // simulation seconds so camera motion and pausing leave the arcs intact.
  const spray=new Float32Array(8*1024);
  let bursts=0;
  function updateSpray(shallows,eye,clock){
    let count=0;
    for(let i=0;i<bursts;i++){
      const k=i*8;
      if(clock-spray[k+5]>.74)continue;
      if(count!==i)spray.copyWithin(count*8,k,k+8);
      count++;
    }
    const a=shallows.data;
    for(let j=0;j<shallows.count*8&&count<1024;j+=8){
      if(a[j+7]||a[j+5]<25||(a[j]-eye[0])**2+(a[j+1]-eye[1])**2+eye[2]**2>1800**2)continue;
      const k=count++*8;
      spray[k]=a[j];spray[k+1]=a[j+1];spray[k+2]=a[j+2];spray[k+3]=a[j+3];
      spray[k+4]=a[j+5];spray[k+5]=clock;spray[k+6]=(a[j]*.153+a[j+1]*.217+clock)%187;
      spray[k+7]=a[j+6];
    }
    bursts=count;
    if(count)device.queue.writeBuffer(sprayVB,0,spray,0,count*8);
  }
  const sprayVB=buffer(spray.byteLength,GPUBufferUsage.VERTEX);
  const sprayPipe=device.createRenderPipeline({
    layout:ps(sceneLayout),
    vertex:{module:shader,entryPoint:'vsSpray',buffers:[{arrayStride:32,stepMode:'instance',
      attributes:[{format:'float32x4',offset:0,shaderLocation:0},{format:'float32x4',offset:16,shaderLocation:1}]}]},
    fragment:{module:shader,entryPoint:'fsSpray',targets:[{format,blend:{
      color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'zero',dstFactor:'one'}}}]},
    depthStencil:{...depthStencil,depthWriteEnabled:false},multisample
  });
  let mirror,mirrorDepth,submerged,surfaceGroups,solver;
  function reflectionTarget(w,h){
    const scale=mobile?1/3:.5;
    const size=[Math.ceil(w*scale),Math.ceil(h*scale)];
    if(submerged?.width===w&&submerged?.height===h)return;
    mirror?.destroy();mirrorDepth?.destroy();submerged?.destroy();
    submerged=device.createTexture({size:[w,h],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
    mirror=device.createTexture({size,format:'rgba8unorm',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
    mirrorDepth=device.createTexture({size,format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});
    surfaceGroups=solver.views.map(view=>device.createBindGroup({layout:surfaceLayout,entries:[
      {binding:0,resource:mirror.createView()},{binding:1,resource:mirrorSampler},{binding:2,resource:view},{binding:3,resource:submerged.createView()}]}));
  }
  const firePipe=device.createRenderPipeline({
    layout:ps(sceneLayout),vertex:{module:shader,entryPoint:'vsFire'},
    fragment:{module:shader,entryPoint:'fsFire',targets:[{format,blend:{
      color:{srcFactor:'one',dstFactor:'one'},alpha:{srcFactor:'zero',dstFactor:'one'}}}]},
    depthStencil:{...depthStencil,depthWriteEnabled:false},multisample
  });
  const skyPipe=device.createRenderPipeline({layout:ps(sceneLayout),vertex:{module:shader,entryPoint:'vsSky'},
    fragment:{module:shader,entryPoint:'fsSky',targets:[{format}]},
    depthStencil:{...depthStencil,depthWriteEnabled:false,depthCompare:'less-equal'},multisample});
  const smokePipe=device.createRenderPipeline({layout:ps(sceneLayout),vertex:{module:shader,entryPoint:'vsSmoke'},
    fragment:{module:shader,entryPoint:'fsSmoke',targets:[{format,blend:{
      color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}}}]},
    depthStencil:{...depthStencil,depthWriteEnabled:false},multisample});
  const post=await makePost(device,format);
  const blasts=await makeBlasts(device,format,samples,mobile);
  let msaa,zbuf,resolveTarget;
  const scenery=[];
  // Keep far volcanic plumes and the marsh's luminous wisps. Only
  // physical fuel beds use the shared flame, smoke and spark pass.
  const sources=[],plumes=[],fireCamera=new Float32Array(24);
  const fire=makeFire(device,format,{sources},77,samples);
  let world,first=0,fires;
  function selectWorld(field){
    world=field;
    const fixed=new Map();
    scenery.length=0;
    for(const [id,model,kind] of world.instances){
      for(const part of info.meshes[id].parts){
        const key=part.start+'_'+kind;
        if(!fixed.has(key))fixed.set(key,{part,kind,models:[]});
        fixed.get(key).models.push(model);
      }
    }
    first=0;
    for(const {part,kind,models:ms} of fixed.values()){
      const tex=info.textures[part.texture];
      scenery.push({part,water:kind===4,first,count:ms.length,cast:kind!==1 && kind!==3 && kind!==4});
      for(const model of ms) {
        const o=first++*24;
        models.set(model,o);
        const mat=tex==='ember'?10:tex==='jade'?2:tex==='iron'||tex==='steel'?1:tex==='bronze'?2:
          tex==='sand'?11:tex==='basalt'||tex==='wall'||tex==='limestone'?12:0;
        models.set([kind,mat,+part.alpha,0,0,0,0,0],o+16);
      }
    }
    if(first+2*budget+256>maxDraws)throw Error('Field instance buffer is too small');
    scenery.sort((a,b)=>a.part.texture-b.part.texture);
    fires=world.fires.slice(0,64);
    sources.length=plumes.length=0;
    if(world.id!==1){
      fires.forEach(([x,y,z,r],i)=>{
        if(r>4)plumes.push(i);
        else sources.push({x,y,z:z-1.2*r,key:'bowl',h:46*r,seed:i*.8137});
      });
    }
    parameters.fill(0,32);
    fires.forEach((v,i)=>parameters.set(v,32+4*i));
    parameters[32+4*64]=world.id;
  }
  const piles=info.units.map(()=>[]);
  const cast=[],shared=[],freeSlots=[],assigned=new Set();
  const density=new Uint16Array(128),representative=new Int32Array(1024);
  const people=Array.from({length:2*limit},(_,i)=>identity(+(i>=limit),i%limit));
  // Far ranks can share a joint palette when class, action and phase agree.
  // Each soldier keeps independent position, orientation, gear and simulation.
  function farSlot(state,k,i,group,rig,duration){
    const age=state[k+11],swing=state[k+8],forward=state[k+6],side=state[k+7];
    const moving=forward*forward+side*side>25,run=!!state[k+15];
    // Match the step phase of the individual when moving to a shared pose.
    let step=0;
    if(moving){
      const dir=Math.abs(side)>Math.abs(forward)?(side>0?'right':'left'):(forward>0?'forward':'back');
      const stride=rig.clips[(run?'run':'walk')+dir+'1h'].stride;
      step=Math.floor(6*((state[k+14]+i*52.73%103)/stride%1));
    }
    const phase=age>=0 ? fallSlot(age,duration)
      : swing>0 ? 22+Math.floor(state[k+9])*10+Math.min(9,Math.floor(swing*10))
      : state[k+18]>.3 ? 18+(i&3)
      : moving ? 6+(run?6:0)+step : Math.floor(6*(i*.618034%1));
    return 320+group*64+phase;
  }
  const held=info.hands.map(fighter=>({fighter,data:{fighters:[null,null,fighter]},body:fighter.rigid}));
  function firstPerson(state,clock,out,base,victory){
    const k=16+state[6]*32,team=state[k+16],type=state[k+17];
    const hands=held[team];
    const {data,fighter,body}=hands;
    const pose=info.views[type===2?2:type===1?1:0];
    if(data.arms!==pose||hands.soldier!==state[6]){hands.soldier=state[6];fighter.pose=null;fighter.gait=null;fighter.cut=null;fighter.lastTime=-10;}
    data.arms=pose;
    data.body=info.rigs[type===2?2:type===1?1:0];
    fighter.rigid=body.concat(info.kits[team*5+type]);
    const st={firstPerson:true,kind:type,salute:salute(victory,state[6]),noShield:type!==0&&type!==4, time:clock,yaw:state[k+3],
      forward:state[k+6],side:state[k+7],swing:state[k+8],type:state[k+9],hit:state[k+10],
      death:-1,jump:victory?0:state[k+12],charge:state[k+13],stride:state[k+14],running:state[k+15],
      guard:state[k+18],blockAge:state[k+19]};
    drawActor(data,0,st,(id,matrix,pn)=>{
      const mesh=info.meshes[id];
      if(pn)updateSkin(mesh.parts[0],pn);
      for(const part of mesh.parts){
        const tex=info.textures[part.texture];
        const mat=tex==='iron'||tex==='steel'?1:tex==='bronze'?2:tex==='chitin'?3:tex==='skin'?7:0;
        const o=base*24;
        models.set(matrix,o);
        models.set([6,mat,0,0,0,0,type,0],o+16);
        out.push({part,first:base++,count:1,cast:false});
      }
    });
    return base;
  }
  const visible=[];
  let frame=0,lastTime=-1,lastState;
  return function draw(state,cam,clock,victory=null,shallows=null,shock=null){
    if(info.world!==world)selectWorld(info.world);
    const {width:w,height:h}=canvas;
    if(!msaa||msaa.width!==w||msaa.height!==h){
      msaa?.destroy();zbuf?.destroy();
      const target=(format,extra=0)=>device.createTexture({size:[w,h],sampleCount:samples,format,
        usage:GPUTextureUsage.RENDER_ATTACHMENT|extra});
      msaa=target(format);
      zbuf=target('depth24plus',GPUTextureUsage.TEXTURE_BINDING);
      resolveTarget=post.resize(w,h,zbuf.createView());
    }
    const {eye,yaw,pitch}=cam;
    const f=Math.tan(cam.fov*Math.PI/360),ar=w/h,cy=C(yaw),sy=S(yaw),cp=C(pitch),sp=S(pitch);
    parameters.set(project(eye,yaw,pitch,ar,cam.fov,1.8,26000));
    parameters.set([...eye,clock,cy,-sy,pitch,f,w,h,ar,fires.length,sy*cp,cy*cp,sp,cam.menu?1:0],16);
    for (const pile of piles)pile.length=0;
    let near=0;visible.length=0;
    const tide=world.id===1;
    const units=info.units;
    const reset=lastTime>clock||state!==lastState;
    if(tide){
      solver??=createTide(device,world);
      reflectionTarget(w,h);
      if(reset)bursts=0;
      if(state[2]&&shallows&&clock!==lastTime)updateSpray(shallows,eye,clock);
    }
    if(reset){
      cast.length=state[0];shared.length=freeSlots.length=0;assigned.clear();
      for(let i=0;i<cast.length;i++)cast[i]={slot:-1};
      for(let j=319;j>=0;j--)freeSlots.push(j);
      for(const item of held)item.soldier=-1;
      lastState=state;
    }
    lastTime=clock;
    const large=state[0]>900;
    if(large)representative.fill(-1);
    density.fill(0);
    const air=victory?Math.max(0,1-victory.age**2*8):1;
    // Account for the focal length of the aerial lenses, including in
    // the crowd density budget. A zoomed-in soldier needs near geometry.
    const lens=cam.thermal?Math.max(1,.456/f):1;
    let impacts=0;
    for(let i=0,k=16;i<state[0];i++,k+=32){
      const hit=shock?.[i*8];
      const x=state[k], y=state[k+1], z=ground(x,y)+state[k+2]*(state[k+4]>0&&!hit?air:1)+2;
      const dx=x-eye[0],dy=y-eye[1],dz=z+72-eye[2];
      const r2=dx*dx+dy*dy+dz*dz;
      const actor=cast[i],distance=actor.distance=Math.sqrt(r2)/lens;
      if(!hit&&(actor.impact||actor.initial))actor.impact=actor.initial=null;
      if(distance<4096&&!cam.thermal)density[Math.floor(distance/32)]++;
      if(large&&!hit){
        // Assign a pose source in roster order, even when it is offscreen.
        // A camera pan must not replace a whole rank's animation source.
        const team=state[k+16],type=state[k+17],unit=team*5+type;
        const rig=info.rigs[type===2?2:type===1?1:0];
        const duration=rig.clips[team?'death1':'death2'].duration;
        const group=victory?.members[i]?.group;
        const slot=actor.shared=group!==undefined?320+unit*64+group:farSlot(state,k,i,unit,rig,duration);
        if(representative[slot]===-1)representative[slot]=i;
      }
      const v=dx*sy+dy*cy,dep=v*cp+dz*sp;
      // Leave offscreen casters a margin, including projected shadows.
      if((dep< -310 || Math.abs(dx*cy-dy*sy)>dep*f*ar+370 || Math.abs(dz*cp-v*sp)>dep*f+370))continue;
      if(cam.hide===i||cam.occluded?.has(i))continue;
      if(cam.player && i!==state[6] && dep<cam.player.distance-16 && dep> -71){
        const t=clamp(dep/cam.player.distance,0,1);
        const side=dx*cy-dy*sy-t*cam.player.offset;
        if(Math.abs(side)<46+21*t && z+150>eye[2]-t*(eye[2]-cam.player.z)-56)continue;
      }
      actor.z=z;actor.range=r2;
      if(hit)impacts++;
      if(cam.thermal&&distance<4096)density[Math.floor(distance/32)]++;
      actor.priority=i===(cam.focus??state[6])?-1:r2*(actor.slot>=0?.9:1);
      visible.push(i);
    }
    visible.sort((a,b)=>cast[a].priority-cast[b].priority);
    // Screen height and field of view set the pixel budget for the mesh.
    // Use the same continuous transitions and silhouettes on phones,
    // budgeting for fewer high-detail meshes in a dense formation.
    const focal=mobile?clamp(h/(2*f*lens),390,760):clamp(h/(2*f*lens),630,1450);
    const high=Math.max(255,rangeLimit(density,mobile?48:160,focal*1.42));
    const medium=Math.max(high*1.55,rangeLimit(density,mobile?320:960,focal*3.15));
    let slots=0,fallenCount=0;
    allocatePoses(impacts);
    if(large){
      let n=0;
      for(const i of visible){
        if(shock?.[i*8])continue;
        cast[i].individual=frame+1;
        if(++n===320)break;
      }
      for(const i of assigned)if(cast[i].individual!==frame+1){
        const actor=cast[i];
        // Seed the incoming ragdoll before recycling its pose slot.
        if(shock?.[8*i]&&actor.animation)actor.initial=actor.animation.bones.map(m=>m.slice());
        freeSlots.push(actor.slot);assigned.delete(i);actor.slot=-1;actor.animation=null;
      }
    }
    for(const i of visible){
      const k=16+32*i,actor=cast[i],r2=actor.range;
      const t=state[k+16],type=state[k+17];
      const level=actor.level=i===state[6]?0:modelLevel(actor.distance,high,medium);
      const base=Math.floor(level),unit=t*5+type;
      if(!base)near++;
      piles[base*10+unit].push(i);
      if(level>base)piles[(base+1)*10+unit].push(i);
      const rig=info.rigs[type===2?2:type===1?1:0];
      if(shock?.[i*8]){
        actor.palette=baseSlots+fallenCount;
        shockPose(rig,actor,state,i,clock,fallenCount++,fallen,shock,crowdPose);
        continue;
      }
      const individual=!large||actor.individual===frame+1;
      if(individual&&actor.slot<0){
        actor.slot=large?freeSlots.pop():i;
        if(large)assigned.add(i);
      }
      const duration=rig.clips[t?'death1':'death2'].duration;
      const group=victory?.members[i]?.group;
      const slot=actor.palette=individual?actor.slot:actor.shared;
      const source=individual?k:16+representative[slot]*32;
      slots=Math.max(slots,slot+1);
      const anim=individual?(actor.animation??={}):(shared[slot]??={});
      if(anim.sampled===frame)continue;
      anim.sampled=frame;
      const skip=group!==undefined?0:r2>2300**2?.064:r2>1250**2?.032:.0;
      if(poseDue(anim,state[source+11],duration,clock,skip)){
        anim.stamp=clock;
        // Shared palette slots use a fixed representative so the motion
        // stays continuous when the camera changes which rank is nearest.
        const lift=group!==undefined&&!individual ? groupSalute(victory,group) : salute(victory,i);
        crowdPose(rig,anim,state,source,clock,slot,bones,lift);
      }
    }
    const dynamic=[];
    let pos=first;
    for(let group=0;group<piles.length;group++){
      const pile=piles[group]; if(!pile.length)continue;
      for(const part of units[group])dynamic.push({part,first:pos,count:pile.length,cast:true});
      for(const i of pile){
        const k=16+32*i, o=24*pos++,a=state[k+3],team=state[k+16];
        const item=people[i+team*(limit-state[15])],scale=item.scale;
        const level=cast[i].level,blend=(level%1)*(group>=10*(Math.floor(level)+1)?-1:1);
        const width=item.width,x=C(a)*scale*width,y=S(a)*scale*width;
        // Thermal rendering reads death age from an unused affine term.
        models.set([x,-y,0,state[k+11],S(a)*scale,C(a)*scale,0,0,0,0,scale,0,state[k],state[k+1],cast[i].z,1,
          5,team,item.seed,cast[i].palette*64,item.wear,state[k+4]>0&&state[k+11]<0?Math.max(0,1-state[k+10]*5.6):0,blend,item.variant],o);
      }
    }
    const draws=[];
    if(cam.fp)pos=firstPerson(state,clock,draws,pos,victory);
    frame++;
    dynamic.sort((a,b)=>a.part.texture-b.part.texture);
    blasts.prepare(cam,parameters,clock);
    device.queue.writeBuffer(uniforms,0,parameters);
    device.queue.writeBuffer(instances,0,models,0,pos*24);
    if(slots)device.queue.writeBuffer(palette,0,bones,0,slots*1024);
    if(fallenCount)device.queue.writeBuffer(palette,baseSlots*4096,fallen,0,fallenCount*1024);
    const enc=device.createCommandEncoder();
    const surface=tide?solver.update(enc,clock,reset,shallows?.data,shallows?.count||0):0;
    function issue(pass,shadow,reflection=false){
      pass.setVertexBuffer(0,vb);pass.setIndexBuffer(ib,'uint32');
      pass.setPipeline(shadow?depthPipe:reflection?reflectPipe:both);
      pass.setBindGroup(0,shadow?depthGroup:sceneGroup);
      let last=-1;
      for(const list of [scenery,dynamic]){
        for(const item of list){
          if(item.water||shadow&&!item.cast)continue;
          const {part,first,count}=item;
          if(!shadow && last!==part.texture){last=part.texture;pass.setBindGroup(1,bindings[last]);}
          pass.drawIndexed(part.count,count,part.start,0,first);
        }
      }
    }
    const depth=view=>({view,depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store'});
    const lightpass=enc.beginRenderPass({colorAttachments:[],depthStencilAttachment:depth(shadowTexture)});
    issue(lightpass,true);
    lightpass.end();
    if(tide){
      const mirrored=enc.beginRenderPass({colorAttachments:[{view:mirror.createView(),
        loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}],depthStencilAttachment:depth(mirrorDepth.createView())});
      issue(mirrored,false,true);
      mirrored.end();
    }
    const color={view:msaa.createView(),loadOp:'clear',storeOp:'discard',resolveTarget,clearValue:[.28,.21,.14,1]};
    const opaque=tide?{...color,storeOp:'store',resolveTarget:submerged.createView()}:color;
    let pass=enc.beginRenderPass({colorAttachments:[opaque],depthStencilAttachment:depth(zbuf.createView())});
    if(cam.fp)pass.setViewport(0,0,w,h,.25,1);
    issue(pass,false);
    if(tide){
      // Keep the opaque scene and its original coverage. The water pass
      // refracts the resolved submerged terrain, legs and props.
      pass.end();
      pass=enc.beginRenderPass({colorAttachments:[{...color,loadOp:'load'}],
        depthStencilAttachment:{...depth(zbuf.createView()),depthLoadOp:'load'}});
      if(cam.fp)pass.setViewport(0,0,w,h,.25,1);
      pass.setVertexBuffer(0,vb);pass.setIndexBuffer(ib,'uint32');
      pass.setPipeline(waterPipe);
      pass.setBindGroup(0,sceneGroup);
      pass.setBindGroup(2,surfaceGroups[surface]);
      for(const item of scenery)if(item.water){
        pass.setBindGroup(1,bindings[item.part.texture]);
        pass.drawIndexed(item.part.count,item.count,item.part.start,0,item.first);
      }
      if(bursts){
        pass.setPipeline(sprayPipe);pass.setBindGroup(0,sceneGroup);
        pass.setVertexBuffer(0,sprayVB);pass.draw(6*42,bursts);
        pass.setVertexBuffer(0,vb);
      }
    }
    pass.setPipeline(skyPipe); pass.setBindGroup(0,sceneGroup);pass.draw(3);
    {
      pass.setPipeline(smokePipe);
      if(tide)pass.draw(6,fires.length*3);
      else for(const index of plumes)pass.draw(6,3,0,index*3);
      pass.setPipeline(firePipe);
      if(tide)pass.draw(6,fires.length+700);
      else{
        // Keep the 700 drifting ash particles in the original stream.
        for(const index of plumes)pass.draw(6,1,0,index);
        pass.draw(6,700,0,fires.length);
        fireCamera.set(parameters.subarray(0,22));
        fire.draw(pass,null,clock,eye,yaw,pitch,fireCamera);
      }
    }
    blasts.draw(pass);
    if(cam.fp){
      pass.setVertexBuffer(0,vb);pass.setIndexBuffer(ib,'uint32');
      pass.setViewport(0,0,w,h,0,.25);
      pass.setPipeline(both);pass.setBindGroup(0,sceneGroup);
      for(const {part,first} of draws){
        pass.setBindGroup(1,bindings[part.texture]);pass.drawIndexed(part.count,1,part.start,0,first);
      }
    }
    pass.end();
    post.render(enc,context.getCurrentTexture().createView(),cam);
    device.queue.submit([enc.finish()]);
    return {near,drawn:visible.length,frame};
  };
}
