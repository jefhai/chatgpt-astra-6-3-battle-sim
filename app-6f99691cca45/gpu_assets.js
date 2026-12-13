// Packed geometry stores four byte planes per attribute. Vertices use XOR
// deltas in twelve interleaved fields, followed by one index delta stream.
function decodeField(words, planes, field, n, m, start=0) {
  const indices=field===12, count=indices?m:n, stride=indices?1:12;
  let value=0, out=indices?n*12:field;
  for(let k=start;k<start+count;k++,out+=stride) {
    const delta=planes[k] | planes[k+count]<<8 | planes[k+count*2]<<16 | planes[k+count*3]<<24;
    value=indices?(value+delta)>>>0:value^delta;
    words[out]=value;
  }
}

const incomplete=()=>Error('Incomplete scene data. Reload the game.');
export function unpack(planes,{vertexCount:n,indexCount:m}) {
  if(planes.length!==48*n+4*m)throw incomplete();
  const words=new Uint32Array(12*n+m);
  for(let field=0;field<=12;field++)decodeField(words,planes,field,n,m,4*field*n);
  return words.buffer;
}

// On phones never materialize the full decompressed mesh twice. Each
// field is restored into the final buffer before the scratch space is reused.
export async function unpackStream(stream,{vertexCount:n,indexCount:m}) {
  const reader=stream.getReader(), words=new Uint32Array(12*n+m);
  const scratch=new Uint8Array(4*Math.max(n,m));
  let field=0, filled=0;
  try {
    for(;;) {
      const {value,done}=await reader.read();
      if(done)break;
      let offset=0;
      while(offset<value.length) {
        const size=4*(field===12?m:n);
        if(field>12||!size)throw incomplete();
        const take=Math.min(size-filled,value.length-offset);
        scratch.set(value.subarray(offset,offset+take),filled);
        filled+=take;
        offset+=take;
        if(filled===size) {
          decodeField(words,scratch,field++,n,m);
          filled=0;
        }
      }
    }
    if(field!==13)throw incomplete();
    return words.buffer;
  } finally {
    reader.releaseLock();
  }
}

// Keep a copy of only the CPU-skinned parts. The rest of the original
// vertex and index data can be collected as soon as upload completes.
export function uploadGeometry(device,info,geometry) {
  const vertices=new Float32Array(geometry,0,info.vertexCount*12);
  const indices=new Uint32Array(geometry,vertices.byteLength,info.indexCount);
  function upload(data,usage) {
    const buf=device.createBuffer({size:data.byteLength,usage:usage|GPUBufferUsage.COPY_DST});
    device.queue.writeBuffer(buf,0,data);
    return buf;
  }
  const vb=upload(vertices,GPUBufferUsage.VERTEX);
  const ib=upload(indices,GPUBufferUsage.INDEX);
  const skins=new Map();
  for(const fighter of info.hands??info.actors.fighters) {
    for(const {mesh} of fighter.skins) {
      const part=info.meshes[mesh].parts[0];
      const start=part.vertexStart*12;
      skins.set(part,vertices.slice(start,start+part.vertexCount*12));
    }
  }
  function updateSkin(part,pn) {
    const data=skins.get(part);
    for(let src=0,dst=0;dst<data.length;dst+=12) {
      for(let i=0;i<6;i++)data[dst+i]=pn[src++];
    }
    device.queue.writeBuffer(vb,part.vertexStart*48,data);
  }
  return {vb,ib,updateSkin};
}

// Mobile loaders keep the original compressed image blobs until upload.
// Decode one at a time and retain the aspect ratio, including tiny swatches.
async function mobileBitmap(blob) {
  const bitmap=await createImageBitmap(blob,{colorSpaceConversion:'none'});
  const scale=512/Math.max(bitmap.width,bitmap.height);
  if(scale>=1)return bitmap;
  try {
    return await createImageBitmap(bitmap,{
      colorSpaceConversion:'none',resizeQuality:'high',
      resizeWidth:Math.max(1,Math.round(bitmap.width*scale)),
      resizeHeight:Math.max(1,Math.round(bitmap.height*scale))
    });
  } finally {
    bitmap.close();
  }
}

export async function loadTextures(device,images,bgl,mobile=false) {
  const sampler=device.createSampler({magFilter:'linear', minFilter:'linear',mipmapFilter:'linear',
    addressModeU:'repeat',addressModeV:'repeat',maxAnisotropy:mobile?4:8});
  const shader=device.createShaderModule({code:`
    @group(0) @binding(0) var base: texture_2d<f32>;
    @group(0) @binding(1) var bilinear: sampler;
    struct Frag { @builtin(position) clip: vec4f, @location(0) uv: vec2f }
    @vertex fn vert(@builtin(vertex_index) i:u32)->Frag {
      let p=array<vec2f,3>(vec2f(0,0),vec2f(2,0),vec2f(0,2))[i];
      return Frag(vec4f(p*vec2f(2.,-2.)+vec2f(-1.,1.),0.,1.),p);
    }
    @fragment fn frag(v:Frag)->@location(0) vec4f {
      return textureSample(base,bilinear,v.uv);
    }`});
  const mipper=device.createRenderPipeline({layout:'auto',
    vertex:{module:shader,entryPoint:'vert'},fragment:{module:shader,entryPoint:'frag',targets:[{format:'rgba8unorm'}]}});
  const bilinear=device.createSampler({minFilter:'linear',magFilter:'linear'});
  function group(view,filter) {
    return device.createBindGroup({layout:mipper.getBindGroupLayout(0), entries:[{binding:0,resource:view},{binding:1,resource:filter}]});
  }
  const enc=device.createCommandEncoder();
  function upload(img){
    const size=[img.width,img.height];
    const levels=1+Math.floor(Math.log2(Math.max(...size)));
    const tex=device.createTexture({size, format:'rgba8unorm',mipLevelCount:levels,
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
    device.queue.copyExternalImageToTexture({source:img},{texture:tex},size);
    const level=baseMipLevel=>tex.createView({baseMipLevel,mipLevelCount:1});
    for(let i=1;i<levels;i++){
      const pass=enc.beginRenderPass({colorAttachments:[{view:level(i),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}]});
      pass.setPipeline(mipper);
      pass.setBindGroup(0,group(level(i-1),bilinear));
      pass.draw(3);
      pass.end();
    }
    return tex.createView();
  }
  const views=[];
  for(const source of images) {
    if(source instanceof Blob) {
      const bitmap=await mobileBitmap(source);
      try { views.push(upload(bitmap)); }
      finally { bitmap.close(); }
    } else views.push(upload(source));
  }
  device.queue.submit([enc.finish()]);
  return views.slice(0,views.length/2).map((view,i)=>device.createBindGroup({layout:bgl,entries:[
    {binding:0,resource:view},{binding:1,resource:sampler},{binding:2,resource:views[i+views.length/2]}
  ]}));
}
