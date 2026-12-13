// All requests are relative to the page, including on a project subpath.
import {catalog} from './catalog.js';
import {unpack,unpackStream} from './gpu_assets.js';
export {unpack};
export const audioPath = key => catalog.audio[key];

export async function loadGame(mode, notice, mobile=false) {
  if (!window.isSecureContext) throw Error('WebGPU needs HTTPS or localhost.');
  if (!navigator.gpu) throw Error('Open in a WebGPU browser with hardware acceleration enabled.');
  const map = catalog[mode], title = mode==='field' ? 'Gathering the armies' : 'Entering the arena';
  const tasks = [...map.scene, ...map.mesh, ...map.images, map.shader, map.wasm];
  const total = tasks.reduce((sum, [,size])=>sum+size, 0);
  let done=0, shown=-1, failed=false;
  async function read([url,size]) {
    // Pair the simulation ABI with this release even on a caching static host.
    const version = (url.endsWith('.wasm')||url.endsWith('.wgsl.txt')) ? '?v='+new URL('.',import.meta.url).pathname.split('/').at(-2) : '';
    const response = await fetch(url+version);
    if (!response.ok) throw Error('Could not load '+url+' ('+response.status+').');
    const body = await response.blob();
    if (body.size!==size && url.endsWith('.bin')) throw Error('Incomplete asset '+url+'. Reload the game.');
    done += size;
    const percentage=Math.floor(done*100/total);
    if (percentage!==shown && !failed) {
      shown=percentage;
      notice(shown===100 ? 'Preparing the scene…' : title+'…  '+shown+'%');
    }
    return body;
  }
  // Shards are regular binary files. The browser handles decompression
  // without any special HTTP encoding rules or server-side routing.
  async function inflate(parts) {
    const blob = new Blob(await Promise.all(parts.map(read)));
    return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip')));
  }
  try {
    const scene=inflate(map.scene).then(r=>r.json());
    const mesh=inflate(map.mesh).then(async response=>mobile
      ? unpackStream(response.body,await scene)
      : unpack(new Uint8Array(await response.arrayBuffer()),await scene));
    const [info,geometry,images,shader,wasm]=await Promise.all([
      scene,mesh,
      Promise.all(map.images.map(async file=>mobile?read(file):createImageBitmap(await read(file),{colorSpaceConversion:'none'}))),
      read(map.shader).then(b=>b.text()),
      read(map.wasm).then(b=>b.arrayBuffer()).then(b=>WebAssembly.instantiate(b,{}))
    ]);
    return [info,geometry,images,shader,wasm];
  } catch(e) {
    failed=true;
    throw e;
  }
}
