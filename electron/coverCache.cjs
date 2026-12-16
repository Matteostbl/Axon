const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const MAX = 8 * 1024 * 1024;
const BUDGET = 256 * 1024 * 1024;
const FRESH = 7 * 86400000;
function source(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !/^(?:shared|cdn|media)(?:\.(?:fastly|cloudflare|akamai))?\.steamstatic\.com$/.test(url.hostname)) return;
    const match = url.pathname.match(/^\/(?:store_item_assets\/)?steam\/apps\/(\d{1,12})\/(?:[a-f0-9]{32,64}\/)?(library_(?:capsule|600x900)(?:_2x)?|header(?:_alt\d*)?)\.(?:jpg|jpeg|png|webp)$/i);
    if (!match) return;
    const kind = match[2].startsWith('header') ? 'header' : 'cover';
    return {url, id:match[1], kind, key:match[1]+'-'+kind+'-'+crypto.createHash('sha256').update(url.pathname).digest('hex').slice(0,16)};
  } catch { return; }
}
function mime(data) {
  if (!data || data.length < 128 || data.length > MAX) return;
  if (data[0]===255 && data[1]===216 && data[2]===255 && data.lastIndexOf(Buffer.from([255,217]))>0) return 'image/jpeg';
  if (data.readUInt32BE(0)===0x89504e47 && data.includes('IEND')) return 'image/png';
  if (data.toString('ascii',0,4)==='RIFF' && data.toString('ascii',8,12)==='WEBP' && data.readUInt32LE(4)+8<=data.length) return 'image/webp';
}
async function trim(dir, budget=BUDGET) {
  const names=(await fs.readdir(dir)).filter(n=>/^\d+-(cover|header)-[a-f0-9]{16}\.img$/.test(n));
  const entries=[];
  for(const name of names) {
    const file=path.join(dir,name);
    const st=await fs.stat(file).catch(()=>null);
    if(st) entries.push({file,size:st.size,time:st.mtimeMs});
  }
  let size=0;
  for(const e of entries.sort((a,b)=>b.time-a.time)) {
    size+=e.size;
    if(size>budget) await fs.unlink(e.file).catch(()=>{});
  }
}
function createCoverCache(dir, fetchImage, steamRoots=()=>[]) {
  const inflight=new Map(), queue=[];
  let active=0, roots, timer;
  const ready=fs.mkdir(dir,{recursive:true}).catch(()=>{});
  function scheduleTrim() {
    clearTimeout(timer);
    timer=setTimeout(()=>trim(dir).catch(()=>{}),5000);
    timer.unref();
  }
  scheduleTrim();
  function pump() {
    while(active<5 && queue.length) {
      active++;
      const {job,resolve}=queue.shift();
      job().catch(()=>null).then(resolve).finally(()=>{active--;pump();});
    }
  }
  async function download(url) {
    const res=await fetchImage(url,{signal:AbortSignal.timeout(5500),credentials:'omit',redirect:'error'});
    if (!res.ok || Number(res.headers.get('content-length'))>MAX || !res.body) {
      await res.body?.cancel(); return;
    }
    const chunks=[];
    let size=0;
    for await(const chunk of res.body) {
      size+=chunk.length;
      if(size>MAX) return;
      chunks.push(chunk);
    }
    const data=Buffer.concat(chunks);
    if(mime(data)) return data;
  }
  async function loadLocal(s) {
    if(s.kind!=='cover') return;
    roots ??= steamRoots();
    for(const root of roots) {
      const library=path.join(root,'appcache','librarycache');
      const nested=path.join(library,s.id);
      const names=await fs.readdir(nested).catch(()=>[]);
      const choices=names.filter(n=>/^library_(600x900|capsule)(?:_2x)?\.(jpg|png|webp)$/i.test(n)).map(n=>path.join(nested,n));
      choices.push(path.join(library,s.id+'_library_600x900.jpg'));
      for(const file of choices) {
        try {
          if((await fs.stat(file)).size>MAX) continue;
          const data=await fs.readFile(file);
          if(mime(data))return data;
        }catch{}
      }
    }
  }
  function refresh(s,file,allowLocal) {
    if(inflight.has(s.key))return inflight.get(s.key);
    const job=async()=>{
      let data=allowLocal ? await loadLocal(s).catch(()=>null) : null;
      const alt=new URL(s.url);
      alt.hostname=s.url.hostname==='shared.cloudflare.steamstatic.com'?'shared.fastly.steamstatic.com':'shared.cloudflare.steamstatic.com';
      for(const url of [s.url,alt]) {
        if(data)break;
        data=await download(url.href).catch(()=>null);
      }
      if(!data)return null;
      const tmp=file+'.'+crypto.randomUUID()+'.tmp';
      try {
        await fs.writeFile(tmp,data,{flag:'wx'});
        await fs.rename(tmp,file);
        scheduleTrim();
      }catch{await fs.unlink(tmp).catch(()=>{});}
      return data;
    };
    const pending=new Promise(resolve=>{queue.push({job,resolve});pump();}).finally(()=>inflight.delete(s.key));
    inflight.set(s.key,pending);
    return pending;
  }
  return async raw=>{
    const s=source(raw);
    if(!s)return new Response(null,{status:400});
    await ready;
    const file=path.join(dir,s.key+'.img');
    let data;
    try {
      const st=await fs.stat(file);
      if(st.size<=MAX)data=await fs.readFile(file);
      if(!mime(data))data=null;
      if(data && Date.now()-st.mtimeMs>FRESH)void refresh(s,file,false);
    }catch{}
    if(!data)data=await refresh(s,file,true);
    if(!data)return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}});
    return new Response(data,{headers:{'Content-Type':mime(data),'Cache-Control':'private, max-age=3600'}});
  };
}
module.exports={createCoverCache,source,trim};
