// Depth-aware contact shading and highlight diffusion. All geometry, including
// first-person hands, retains the renderer's 4× multisample coverage.
const code = `
struct Projection {
    size:vec2f,
    focal:f32,
    hands:f32,
    clipping:vec2f,
    units:f32,
    thermal:f32,
}
@group(0) @binding(0) var<uniform> cam:Projection;
@group(0) @binding(1) var depth:texture_depth_multisampled_2d;
@group(0) @binding(2) var color:texture_2d<f32>;
@group(0) @binding(3) var smoothSampler:sampler;
@group(0) @binding(4) var occlusion:texture_2d<f32>;
@group(0) @binding(5) var highlights:texture_2d<f32>;

@vertex fn vert(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
    let xy=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[i];
    return vec4f(xy,0.,1.);
}

// When hands are drawn, their projected depth occupies the first quarter of
// the buffer. A negative distance marks this separate camera for the filter.
fn rangeAt(p:vec2i)->f32 {
    let d=textureLoad(depth,clamp(p,vec2i(0),vec2i(cam.size)-1),0);
    let offset=.25*cam.hands;
    if (d<offset) { return -.1/(1.-d*4.*(1.-.1/300.)); }
    let z=(d-offset)/(1.-offset);
    return cam.units*cam.clipping.x/(1.-z*(1.-cam.clipping.x/cam.clipping.y));
}
fn pixelRay(p:vec2i,focal:f32)->vec3f {
    return vec3f((vec2f(p)+.5-.5*cam.size)/focal,1.);
}
fn tangent(p:vec2i,z:f32,ray:vec3f,step:vec2i,focal:f32)->vec3f {
    let front=rangeAt(p+step)-z;
    let back=z-rangeAt(p-step);
    let slope=select(front,back,abs(back)<abs(front));
    return vec3f(vec2f(step)*z/focal,0.)+ray*slope;
}

@fragment fn contact(@builtin(position) frag:vec4f)->@location(0) vec2f {
    let p=vec2i(frag.xy*2.);
    let z=rangeAt(p);
    if (z>2100.) { return vec2f(0.,z); }
    let focal=select(cam.focal,.78484*cam.size.y,z<0.);
    let ray=pixelRay(p,focal);
    let dx=tangent(p,z,ray,vec2i(1,0),focal);
    let dy=tangent(p,z,ray,vec2i(0,1),focal);
    let n=normalize(cross(dy,dx))*sign(z);
    // Sample an Archimedean spiral with extra density along the inner turns.
    // Rotating by a deterministic pixel hash avoids banding and temporal noise.
    let hash=fract(52.982*fract(dot(frag.xy,vec2f(.06711056,.00583715))));
    let angle=hash*6.2831853;
    var unit=vec2f(cos(angle),sin(angle));
    let radius=select(24.,6.,z<0.);
    let screenRadius=clamp(radius*focal/abs(z),6.,92.);
    var total=0.;
    for (var i=0;i<16;i++) {
        let t=(f32(i)+.6)/16.;
        let samplePixel=p+vec2i(round(unit*(1.45+screenRadius*t*t)));
        let sampleZ=rangeAt(samplePixel);
        let delta=pixelRay(samplePixel,focal)*sampleZ-ray*z;
        let len2=max(dot(delta,delta),.00001);
        let cosAngle=dot(delta,n)*inverseSqrt(len2);
        let weight=max(0.,1.-len2/(radius*radius));
        total+=select(0.,max(0.,cosAngle-.075)*weight*weight,sampleZ*z>0.);
        unit=mat2x2f(-.737369,.67549,-.67549,-.737369)*unit;
    }
    let fade=1.-smoothstep(950.,2100.,z);
    return vec2f(min(.65,total*.168)*fade,z);
}

fn sameSurface(z:f32,neighbor:f32)->f32 {
    let gap=(neighbor-z)/max(.034,abs(z)*.009);
    return 1./(1.+gap*gap);
}

@fragment fn filterContact(@builtin(position) frag:vec4f)->@location(0) vec2f {
    let center=vec2i(frag.xy);
    let z=textureLoad(occlusion,center,0).g;
    let limit=vec2i(textureDimensions(occlusion))-1;
    var weight=0.;
    var total=0.;
    for(var y=-1;y<=1;y++) {
        for(var x=-1;x<=1;x++) {
            let point=clamp(center+vec2i(x,y),vec2i(0),limit);
            let data=textureLoad(occlusion,point,0).rg;
            let k=sameSurface(z,data.g)*f32((2-abs(x))*(2-abs(y)));
            total+=k*data.r;
            weight+=k;
        }
    }
    return vec2f(total/weight,z);
}

@fragment fn bright(@builtin(position) frag:vec4f)->@location(0) vec4f {
    let uv=frag.xy*4./cam.size;
    var sum=vec3f(0.);
    for(var i=0;i<4;i++){
        let corner=vec2f(f32(i&1),f32(i>>1u))*2.-1.;
        let rgb=textureSampleLevel(color,smoothSampler,uv+corner/cam.size,0.).rgb;
        let intensity=dot(rgb,vec3f(.25,.42,.08))+.25*max(max(rgb.r,rgb.g),rgb.b);
        sum+=rgb*smoothstep(.59,.94,intensity);
    }
    return vec4f(sum*.25,1.);
}
fn diffuse(uv:vec2f,offset:vec2f)->vec4f {
    var sum=textureSampleLevel(highlights,smoothSampler,uv,0.)*.202;
    for(var signDir=-1.;signDir<=1.;signDir+=2.) {
        let d=offset*signDir;
        sum+=textureSampleLevel(highlights,smoothSampler,uv+d*1.4,0.)*.301;
        sum+=textureSampleLevel(highlights,smoothSampler,uv+d*3.3,0.)*.098;
    }
    return sum;
}
@fragment fn horizontal(@builtin(position) frag:vec4f)->@location(0) vec4f {
    let size=vec2f(textureDimensions(highlights));
    return diffuse(frag.xy/size,vec2f(1.62/size.x,0.));
}
@fragment fn vertical(@builtin(position) frag:vec4f)->@location(0) vec4f {
    let size=vec2f(textureDimensions(highlights));
    return diffuse(frag.xy/size,vec2f(0.,1.62/size.y));
}

@fragment fn composite(@builtin(position) frag:vec4f)->@location(0) vec4f {
    let pixel=vec2i(frag.xy);
    let z=rangeAt(pixel);
    let rgb=textureLoad(color,pixel,0).rgb;
    let uv=frag.xy/cam.size;
    let glow=textureSampleLevel(highlights,smoothSampler,uv,0.).rgb;
    if(cam.thermal>0.){
        // Scene geometry is already heat-shaded. Convert transparent passes
        // as well, then give the bright shapes a diffuse optical fringe.
        let weights=vec3f(.34,.54,.12);
        let heat=dot(rgb,weights);
        let halo=dot(glow,weights);
        let edge=uv-.5;
        let grain=fract(52.982*fract(dot(floor(frag.xy),vec2f(.06711056,.00583715))+cam.thermal));
        let row=fract(73.117*fract(floor(frag.y)*.29254+cam.thermal*.17))-.5;
        let scan=.006*cos(frag.y*3.14159+.36);
        let signal=(heat+(1.-heat)*halo*.39)*(1.-.39*dot(edge,edge));
        let gray=signal+(.046*(grain-.5)+.021*row+scan)*(1.-.72*heat);
        return vec4f(vec3f(clamp(gray,.012,1.)),1.);
    }
    let p=(frag.xy-1.5)*.5;
    let t=fract(p);
    let limit=vec2i(textureDimensions(occlusion))-1;
    var sum=0.;
    var weight=.006;
    for(var i=0;i<4;i++) {
        let corner=vec2i(i&1,i>>1u);
        let coord=clamp(vec2i(floor(p))+corner,vec2i(0),limit);
        let data=textureLoad(occlusion,coord,0).rg;
        let blend=mix(1.-t,t,vec2f(corner));
        let k=blend.x*blend.y*sameSurface(z,data.g);
        sum+=k*data.r;
        weight+=k;
    }
    let protect=1.-.65*smoothstep(.7,1.,max(rgb.r,max(rgb.g,rgb.b)));
    let darkened=rgb*(1.-sum/weight*protect);
    return vec4f(darkened+(1.-darkened)*glow*.152,1.);
}
`;

export async function makePost(device,format) {
  const module=device.createShaderModule({label:'Contact shading and bloom',code});
  const errors=(await module.getCompilationInfo()).messages.filter(x=>x.type==='error');
  if(errors.length)throw Error(errors.map(x=>'Post '+x.lineNum+' '+x.message).join('\n'));
  const camera=device.createBuffer({size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const linear=device.createSampler({magFilter:'linear',minFilter:'linear'});
  const passes=[
    ['contact','rg16float',[0,1],1],
    ['filterContact','rg16float',[4],2],
    ['bright','rgba8unorm',[0,2,3],3],
    ['horizontal','rgba8unorm',[3,5],4],
    ['vertical','rgba8unorm',[3,5],3],
    ['composite',format,[0,1,2,3,4,5],-1]
  ].map(([entryPoint,format,inputs,output])=>({
    entryPoint,inputs,output,
    pipeline:device.createRenderPipeline({label:entryPoint,layout:'auto',
      vertex:{module,entryPoint:'vert'},fragment:{module,entryPoint,targets:[{format}]}})
  }));
  let buffers=[],views=[];
  function resize(w,h,depth) {
    for(const tex of buffers)tex.destroy();
    function target(scale,format){
      return device.createTexture({size:[Math.ceil(w/scale),Math.ceil(h/scale)],format,
        usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT});
    }
    buffers=[target(1,format),target(2,'rg16float'),target(2,'rg16float'),
             target(4,'rgba8unorm'),target(4,'rgba8unorm')];
    views=buffers.map(t=>t.createView());
    for(const stage of passes) {
      const resources=[{buffer:camera},depth,views[0],linear,
        views[stage.entryPoint==='filterContact'?1:2],
        views[stage.entryPoint==='vertical'?4:3]];
      stage.group=device.createBindGroup({layout:stage.pipeline.getBindGroupLayout(0),
        entries:stage.inputs.map(binding=>({binding,resource:resources[binding]}))});
    }
    return views[0];
  }
  let grain=0;
  function render(encoder,destination,cam) {
    const {width:w,height:h}=buffers[0];
    const [near,far,units]=cam.contactProjection??[1.8,8500,1];
    const thermal=cam.thermal?1+((++grain*157)%251)/251:0;
    device.queue.writeBuffer(camera,0,new Float32Array([w,h,.5*h/Math.tan(cam.fov*Math.PI/360),Number(!!cam.fp),near,far,units,thermal]));
    for(const stage of passes) {
      // The thermal composite has no contact shading. Distant terrain and
      // emissive actors use their own contrast model in the scene shader.
      if(thermal&&stage.output>0&&stage.output<3)continue;
      const pass=encoder.beginRenderPass({label:stage.entryPoint,colorAttachments:[{
        view:stage.output<0?destination:views[stage.output],loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}]});
      pass.setPipeline(stage.pipeline);
      pass.setBindGroup(0,stage.group);
      pass.draw(3);
      pass.end();
    }
  }
  return {resize,render};
}
