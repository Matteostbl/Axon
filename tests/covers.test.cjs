const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {source,createCoverCache,trim}=require('../electron/coverCache.cjs');
const url='https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/3219030/'+ 'f'.repeat(40)+'/library_capsule_2x.jpg?t=10';
const jpg=Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(500),Buffer.from([255,217])]);
async function folder(t){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'axon-cover-test-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  return dir;
}
test('allows only known Steam artwork and keeps cache keys stable across timestamps',()=>{
  for(const s of ['file:///C:/test','http://localhost','https://example.com',url.replace('.com/','.com.example/'),url.replace('https','http'),url.replace('.jpg','.html')])assert.equal(source(s),undefined);
  assert.equal(source(url).key,source(url+'1').key);
  assert.notEqual(source(url).key,source(url.replace('library_capsule_2x','header')).key);
});
test('coalesces requests and persists the image across offline restarts',async t=>{
  const dir=await folder(t);
  let count=0;
  const get=createCoverCache(dir,async()=>{count++;return new Response(jpg)});
  const responses=await Promise.all([get(url),get(url),get(url)]);
  assert.equal(count,1);
  assert.equal(responses[0].headers.get('content-type'),'image/jpeg');
  const offline=createCoverCache(dir,async()=>{count++;throw Error('offline')});
  assert.deepEqual(Buffer.from(await (await offline(url)).arrayBuffer()),jpg);
  assert.equal(count,1);
});
test('uses the second Steam CDN if the first returns HTML',async t=>{
  const dir=await folder(t);
  const hosts=[];
  const get=createCoverCache(dir,async u=>{hosts.push(new URL(u).hostname);return new Response(hosts.length===1?'not an image':jpg)});
  assert.equal((await get(url)).status,200);
  assert.deepEqual(hosts,['shared.fastly.steamstatic.com','shared.cloudflare.steamstatic.com']);
});
test('never stores broken downloads and can recover',async t=>{
  const dir=await folder(t);
  let ok=false;
  const get=createCoverCache(dir,async()=>new Response(ok?jpg:jpg.subarray(0,200)));
  assert.equal((await get(url)).status,503);
  assert.equal((await fs.readdir(dir)).length,0);
  ok=true;assert.equal((await get(url)).status,200);
});
test('uses local Steam artwork before requesting a network image',async t=>{
  const dir=await folder(t);
  const root=path.join(dir,'appcache','librarycache');
  await fs.mkdir(root,{recursive:true});
  await fs.writeFile(path.join(root,'3219030_library_600x900.jpg'),jpg);
  let count=0;
  const get=createCoverCache(dir,async()=>{count++;throw Error()},()=>[dir]);
  assert.equal((await get(url)).status,200);
  assert.equal(count,0);
});
test('cache cleanup leaves custom files untouched',async t=>{
  const dir=await folder(t);
  await fs.writeFile(path.join(dir,'custom.png'),jpg);
  await fs.writeFile(path.join(dir,source(url).key+'.img'),jpg);
  await trim(dir,1);
  assert.deepEqual(await fs.readdir(dir),['custom.png']);
});
