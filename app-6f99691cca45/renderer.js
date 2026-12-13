import {drawActor} from './actors.js';
import {makeFire} from './fire.js';
import {makePost} from './post.js';
import {uploadGeometry,loadTextures} from './gpu_assets.js';

const S = Math.sin, C = Math.cos;
const maxDraws = 8192;

// View looking along local +Y, right +X and up +Z. WebGPU depth is [0,1].
function project(eye,yaw,pitch,aspect,fov,near,far) {
  const c=C(yaw),s=S(yaw),a=C(pitch),b=S(pitch);
  const k=1/Math.tan(fov*Math.PI/360), scale=far/(far-near);
  const x=[c*k/aspect,-s*k/aspect,0], y=[-s*b*k,-c*b*k,a*k], f=[s*a,c*a,b];
  const dot=v=>-v.reduce((v,x,i)=>v+x*eye[i],0);
  return [x[0],y[0],scale*f[0],f[0], x[1],y[1],scale*f[1],f[1],
          0,y[2],scale*b,b, dot(x),dot(y),scale*(dot(f)-near),dot(f)];
}

function body(s,who,fp) {
  const i=8+16*who;
  return {x:s[i],y:s[i+1],z:s[i+2]+1,yaw:s[i+3],time:s[3],forward:s[i+6],side:s[i+7],
    swing:s[i+8],type:s[i+9],hit:s[i+10],death:s[i+11],jump:s[i+12],charge:s[i+13],
    stride:s[i+14],running:s[i+15],firstPerson:fp,
    guard:who ? 0 : s[40],blockAge:who ? 99 : s[41]};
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
  const shader=device.createShaderModule({label:'Arena lighting',code});
  const messages=(await shader.getCompilationInfo()).messages.filter(m=>m.type==='error');
  if(messages.length) throw Error(messages.map(m=>m.lineNum+' '+m.message).join('\n'));
  const {vb,ib,updateSkin}=uploadGeometry(device,info,geometry);
  const buffer=(size,flags)=>device.createBuffer({size,usage:flags|GPUBufferUsage.COPY_DST});
  const parameters=new Float32Array(44+4*(24+40));
  const models=new Float32Array(20*maxDraws);
  const uniforms=buffer(parameters.byteLength,GPUBufferUsage.UNIFORM);
  const instances=buffer(models.byteLength,GPUBufferUsage.STORAGE);
  const shadowSize=mobile?1024:2048;
  const shadowTexture=device.createTexture({size:[shadowSize,shadowSize],format:'depth32float',
    usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING}).createView();
  const shadowSampler=device.createSampler({compare:'less-equal',minFilter:'linear',magFilter:'linear'});
  const V=GPUShaderStage.VERTEX,F=GPUShaderStage.FRAGMENT;
  const layout=entries=>device.createBindGroupLayout({entries});
  const materials=layout([{binding:0,visibility:F,texture:{}},{binding:1,visibility:F,sampler:{}},{binding:2,visibility:F,texture:{}}]);
  const common=[{binding:0,visibility:V|F,buffer:{type:'uniform'}},{binding:1,visibility:V,buffer:{type:'read-only-storage'}}];
  const depthLayout=layout(common);
  const sceneLayout=layout([...common,{binding:2,visibility:F,texture:{sampleType:'depth'}},
    {binding:3,visibility:F,sampler:{type:'comparison'}}]);
  const uniformEntries=[{binding:0,resource:{buffer:uniforms}},{binding:1,resource:{buffer:instances}}];
  const depthGroup=device.createBindGroup({layout:depthLayout,entries:uniformEntries});
  const sceneGroup=device.createBindGroup({layout:sceneLayout,entries:[...uniformEntries,
     {binding:2,resource:shadowTexture},{binding:3,resource:shadowSampler}]});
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
  const solid=device.createRenderPipeline({...base,primitive:{cullMode:'back'}});
  const both=device.createRenderPipeline(base);
  // Scene sockets lie on the coal bed in arena units.
  const sources=info.world.fires.map(([x,y,z,r],i)=>({x,y,z:z-1.7*r,key:'kiln',h:30*r,seed:i*.8137}));
  const fire=makeFire(device,format,{sources},77,samples);
  const fireCamera=new Float32Array(24);
  const post=await makePost(device,format);
  let msaa,zbuf,resolveTarget;
  const {world}=info;
  const batches=[];
  const metals={gold:.9,bronze:.74,iron:.8,steel:.94,chain:.65,jade:.48};
  // Negative values select opaque costume shading. Positive is alpha cutout.
  const surfaces={skin:-1,portrait:-1,hair:-2,wrap:-3,ochre:-3,oxblood:-3,drab:-3,suede:-3,chitin:-4,ivory:-4};
  function add(id,matrix,kind,hit=0,pn=null) {
    const mesh=info.meshes[id];
    if(pn)updateSkin(mesh.parts[0],pn);
    for(const part of mesh.parts) {
      const base=20*batches.length;
      const name=info.textures[part.texture];
      const glow=part.unlit ? 1.15 : -(metals[name] || 0);
      models.set(matrix,base);
      models.set([kind,glow,part.alpha ? 1 : surfaces[name] || 0,hit],base+16);
      batches.push({part,kind});
    }
  }
  function render(state,cam) {
    const {width:w,height:h}=canvas;
    if(!msaa || msaa.width!==w || msaa.height!==h){
      msaa?.destroy(); zbuf?.destroy();
      const target=(format,extra=0)=>device.createTexture({size:[w,h],sampleCount:samples,format,usage:GPUTextureUsage.RENDER_ATTACHMENT|extra});
      msaa=target(format);
      zbuf=target('depth24plus',GPUTextureUsage.TEXTURE_BINDING);
      resolveTarget=post.resize(w,h,zbuf.createView());
    }
    const {eye,yaw,pitch,fp}=cam;
    const player=body(state,0,fp), enemy=body(state,1,false);
    parameters.set(project(eye,yaw,pitch,w/h,cam.fov,1.8,8500));
    parameters.set(project([0,0,0],0,0,w/h,65,.1,300),16);
    parameters.set([...eye,state[3], C(yaw),-S(yaw),0,pitch,w,h,world.fires.length,world.shadows.length+2],32);
    world.fires.forEach((f,i)=>parameters.set(f,44+4*i));
    world.shadows.forEach((f,i)=>parameters.set([...f,.56],140+4*i));
    for(const [i,actor] of [player,enemy].entries()) {
      const dead=Math.max(0,Math.min(actor.death*1.3,1));
      parameters.set([actor.x-65*S(actor.yaw)*dead,actor.y-65*C(actor.yaw)*dead,46+28*dead,
        .67/(1+actor.z*.03)],140+4*(world.shadows.length+i));
    }
    batches.length=0;
    for(const [mesh,model,kind] of world.instances){
      if(kind===2) model[14]=237*(1-state[2]*state[2]);
      add(mesh,model,kind);
    }
    const actor=(who,body)=>drawActor(info.actors,who,body,(id,model,pn)=>
      add(id,model,body.firstPerson ? 4 : 3,body.death>=0?0:Math.max(0,1-body.hit*6),pn));
    actor(1,enemy);
    if(!fp && cam.showBody) actor(0,player);
    const worldEnd=batches.length;
    if(fp) actor(0,player);
    if(batches.length>maxDraws)throw Error('Draw list overflow');
    device.queue.writeBuffer(uniforms,0,parameters);
    device.queue.writeBuffer(instances,0,models,0,batches.length*20);
    const enc=device.createCommandEncoder();
    function issue(pass,shadow,lo,hi) {
      pass.setVertexBuffer(0,vb);
      pass.setIndexBuffer(ib,'uint32');
      pass.setBindGroup(0,shadow ? depthGroup : sceneGroup);
      let last=null;
      for(let i=lo;i<hi;i++){
        const {part,kind}=batches[i];
        if(shadow && (kind===1 || kind>=5 || part.alpha)) continue;
        const pipe=shadow ? depthPipe : ((part.double || kind>=3 && kind<=4) ? both : solid);
        if(last!==pipe)pass.setPipeline(pipe);
        last=pipe;
        if(!shadow)pass.setBindGroup(1,bindings[part.texture]);
        pass.drawIndexed(part.count,1,part.start,0,i);
      }
    }
    const depth=(view)=>({view,depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store'});
    const lightpass=enc.beginRenderPass({colorAttachments:[],depthStencilAttachment:depth(shadowTexture)});
    issue(lightpass,true,0,worldEnd);
    lightpass.end();
    const color={view:msaa.createView(),loadOp:'clear',storeOp:'discard',resolveTarget,clearValue:[.18,.145,.105,1]};
    const pass=enc.beginRenderPass({colorAttachments:[color],depthStencilAttachment:depth(zbuf.createView())});
    // Partition depth so hands cannot clip into walls. Postprocessing decodes
    // both cameras and never mixes their samples at the silhouette.
    if(fp)pass.setViewport(0,0,w,h,.25,1);
    issue(pass,false,0,worldEnd);
    fireCamera.set(parameters.subarray(0,16));
    fireCamera.set(parameters.subarray(32,40),16);
    fire.draw(pass,null,state[3],eye,yaw,pitch,fireCamera);
    if(fp){
      pass.setViewport(0,0,w,h,0,.25);
      issue(pass,false,worldEnd,batches.length);
    }
    pass.end();
    post.render(enc,context.getCurrentTexture().createView(),cam);
    device.queue.submit([enc.finish()]);
  }
  return render;
}
