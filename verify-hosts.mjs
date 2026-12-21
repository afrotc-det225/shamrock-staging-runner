// Check only anonymous responses. Never print HTML, response bodies or headers.
import {verifyWebsite} from "./source/scripts/publish-assistant-website.mjs";
import {publicOrigin,upstreamOrigin} from "./source/apps/hostname-proxy/protocol.mjs";
import {hash} from "./source/scripts/assistant-website-build.mjs";
import assert from "node:assert/strict";
const options={cache:"no-store",redirect:"error",signal:AbortSignal.timeout(60000)};
const home=await fetch(upstreamOrigin+"/",options);
assert.equal(home.status,200);
const index=Buffer.from(await home.arrayBuffer());
const paths=index.toString().match(/\/assets\/main-[\w-]+\.(?:js|css)/g);
const expected=new Map([["/index.html",index]]);
for(const path of new Set(paths)){
  const asset=await fetch(upstreamOrigin+path,options);
  assert.equal(asset.status,200);
  expected.set(path,Buffer.from(await asset.arrayBuffer()));
}
for(const origin of [upstreamOrigin,publicOrigin]){
  for(const path of ["/",...new Set(paths),"/health","/api/state?profile=attendance"]){
    const reply=await fetch(origin+path,options);
    console.log(origin,path,reply.status,reply.headers.get("cf-mitigated")==="challenge"?"edge challenge":"no challenge");
    if(reply.status===403)continue;
    if(path==="/health"){console.log("Ready",(await reply.json()).controlStore?.ready===true);continue;}
    if(path.startsWith("/api/"))continue;
    const bytes=Buffer.from(await reply.arrayBuffer());
    const reference=expected.get(path==="/"?"/index.html":path);
    console.log("Byte difference",bytes.length-reference.length,"matches",hash(bytes)===hash(reference));
    if(path==="/" && origin===publicOrigin && !bytes.equals(index)){
      const end=index.lastIndexOf("</body>");
      const added=bytes.subarray(end,end+bytes.length-index.length).toString();
      console.log("Prefix",bytes.subarray(0,end).equals(index.subarray(0,end)),
        "suffix",bytes.subarray(end+bytes.length-index.length).equals(index.subarray(end)),
        "JS detections",added.includes("window.__CF$cv$params="),
        "start",added.startsWith("<script>(function(){"),"end",added.endsWith("})();</script>"),
        "tags",added.slice(8,-9).includes("<"),"urls",added.includes("://"));
    }
  }
}
await verifyWebsite(expected);
console.log("The publisher verified the current website from GitHub.");
