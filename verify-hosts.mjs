// Check only anonymous responses. Never print HTML, response bodies or headers.
import {publicChallenges,verifyWebsite} from "./source/scripts/publish-assistant-website.mjs";
import {upstreamOrigin} from "./source/apps/hostname-proxy/protocol.mjs";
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
const challenges=await publicChallenges();
await verifyWebsite(expected,fetch,undefined,{challenges,report:console.log});
console.log("The publisher verified the canonical site and matching assets on both hosts.");
