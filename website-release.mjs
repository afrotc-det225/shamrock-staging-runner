import fs from 'node:fs';import assert from 'node:assert/strict';import crypto from 'node:crypto';
process.umask(0o077);
const token=process.env.WEBSITE_TOKEN;
const account=process.env.WEBSITE_ACCOUNT;
const [parent,revision]=process.argv.slice(2);
assert.match(parent,/^[a-f0-9]{40}$/);assert.match(revision,/^[a-f0-9]{40}$/);
assert.ok(token && /^[a-f0-9]{32}$/.test(account));
const req=async(path,{method='GET',body,auth=token}={})=>{
 const hdr={authorization:'Bearer '+auth};if(body&&!(body instanceof FormData)){hdr['content-type']='application/json';body=JSON.stringify(body);}
 const res=await fetch('https://api.cloudflare.com/client/v4'+path,{method,headers:hdr,body});const j=await res.json();
 if(!res.ok||!j.success)throw Error('Cloudflare '+res.status+' '+j.errors.map(x=>x.code+' '+x.message).join(',').slice(0,400));return j.result;
};
const base='/accounts/'+account+'/workers', panel=base+'/scripts/shamrock';
const deps=async()=>(await req(panel+'/deployments')).deployments[0].versions;
const active=await deps();assert.equal(active.length,1);assert.equal(active[0].percentage,100);
const old=await req(panel+'/versions/'+active[0].version_id);const rt=old.resources.script_runtime;
const bindings=old.resources.bindings,binding=n=>bindings.find(x=>x.name===n);
assert.equal(binding('ENVIRONMENT').text,'staging');assert.equal(binding('STAGING_DATASET').text,'real');
assert.equal(binding('APP_ORIGIN').text,'https://shamrock.det225.workers.dev');
const rel=JSON.parse(fs.readFileSync('.build/admin/hosted-release.json'));assert.equal(rel.dirty,false);
assert.equal(rel.sourceCommit,revision);
const liveCommit=old.annotations['workers/message']?.match(/^SHAMROCK site ([a-f0-9]{12})$/)?.[1];
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const site='https://shamrock.det225.workers.dev';
async function verifyWebsite(){
  const home=await fetch(site+'/',{redirect:'manual',cache:'no-store'});
  assert.equal(home.status,200);
  assert.equal(hash(Buffer.from(await home.arrayBuffer())),rel.assets['/index.html']);
  const asset=Object.keys(rel.assets).find(path=>path.startsWith('/assets/index-') && path.endsWith('.js'));
  assert.ok(asset);
  const served=await fetch(site+asset,{redirect:'manual'});
  assert.equal(served.status,200);
  assert.equal(hash(Buffer.from(await served.arrayBuffer())),rel.assets[asset]);
  const health=await fetch(site+'/health',{redirect:'manual'});
  assert.equal(health.status,200);
  assert.equal((await health.json()).controlStore.ready,true);
  assert.equal((await fetch(site+'/api/state?profile=attendance',{redirect:'manual'})).status,401);
}
if(liveCommit===revision.slice(0,12)){await verifyWebsite();process.exit(0);}
assert.equal(liveCommit,parent.slice(0,12),'Website has changed since testing');
const manifest={},byHash={};
for(const [p,h]of Object.entries(rel.assets)){assert.match(p,/^\/(?:assets\/)?[a-zA-Z0-9_.-]+$/);const file='apps/admin/dist'+p;assert.equal(fs.realpathSync(file),process.cwd()+'/'+file);const buf=fs.readFileSync(file);assert.equal(hash(buf),h);if(p.startsWith('/_'))continue; const k=h.slice(0,32);manifest[p]={hash:k,size:buf.length};byHash[k]=[p,buf];}
assert.equal(fs.readFileSync('apps/admin/dist/_headers','utf8'),rt.assets.raw_headers);
const session=await req(panel+'/assets-upload-session',{method:'POST',body:{manifest}});let jwt=session.jwt;
for(const bucket of session.buckets||[]){const f=new FormData();for(const k of bucket){const [p,b]=byHash[k], ext=p.split('.').pop();const type={html:'text/html',css:'text/css',js:'application/javascript',svg:'image/svg+xml',png:'image/png',woff:'font/woff',woff2:'font/woff2'}[ext]||'application/octet-stream';f.append(k,new Blob([b.toString('base64')],{type}),k);}
 const result=await req(base+'/assets/upload?base64=true',{method:'POST',auth:session.jwt,body:f});if(result?.jwt)jwt=result.jwt;}
const worker=fs.readFileSync('.build/admin/hosted-worker.mjs');assert.equal(hash(worker),rel.workerSha256);const f=new FormData();
const merged=bindings.map(b=>({name:b.name,type:b.type==='assets'?'assets':'inherit'}));
const routes=rt.assets.raw_run_worker_first;
const meta={main_module:'worker.mjs',compatibility_date:rt.compatibility_date,compatibility_flags:rt.compatibility_flags,bindings:merged,assets:{jwt,config:{html_handling:rt.assets.html_handling,not_found_handling:rt.assets.not_found_handling,_headers:rt.assets.raw_headers,run_worker_first:routes}},annotations:{'workers/message':'SHAMROCK site '+rel.sourceCommit.slice(0,12)}};
f.append('metadata',new Blob([JSON.stringify(meta)],{type:'application/json'}));f.append('worker.mjs',new Blob([worker],{type:'application/javascript+module'}),'worker.mjs');
const next=(await req(panel+'/versions',{method:'POST',body:f})).id;const check=await req(panel+'/versions/'+next);const all=new Map(check.resources.bindings.map(b=>[b.name,b]));assert.equal(all.size,merged.length);for(const b of bindings)assert.deepEqual(all.get(b.name),b);assert.deepEqual(await deps(),active);
await req(panel+'/deployments',{method:'POST',body:{strategy:'percentage',versions:[{version_id:next,percentage:100}]}});
assert.equal((await deps())[0].version_id,next);
for(let attempt=1;attempt<=4;attempt++){
  try{await verifyWebsite();break;}
  catch(error){
    if(attempt===4){
      const serving=await deps();
      if(serving.length===1 && serving[0].percentage===100 && serving[0].version_id===next){
        await req(panel+'/deployments',{method:'POST',body:{strategy:'percentage',versions:active}});
        assert.deepEqual(await deps(),active);
      }
      throw Error('The website did not pass its live checks.');
    }
    await new Promise(resolve=>setTimeout(resolve,3000));
  }
}
