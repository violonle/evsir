import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import http from 'node:http';
import { createXhsGateway } from '@evsir/backend/sources/xhs-gateway';
let received: any; let upstreamCalls=0;
const upstream=http.createServer(async(req,res)=>{upstreamCalls++;let s='';for await(const part of req)s+=part;received={path:req.url,auth:req.headers.authorization,body:JSON.parse(s)};res.writeHead(200,{'content-type':'application/json'}).end('{"success":true}');});
await new Promise<void>(resolve=>upstream.listen(0,'127.0.0.1',resolve));
const gateway=createXhsGateway({token:'gateway-secret',upstreamToken:'upstream-secret',upstream:`http://127.0.0.1:${(upstream.address() as {port:number}).port}`});
await new Promise<void>(resolve=>gateway.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${(gateway.address() as {port:number}).port}`;
after(async()=>{await new Promise<void>(resolve=>gateway.close(()=>resolve()));await new Promise<void>(resolve=>upstream.close(()=>resolve()));});
test('gateway only allows authenticated read operations and strips extra privileges',async()=>{
 assert.equal((await fetch(base+'/api/v1/user/profile',{method:'POST'})).status,401);
 const headers={authorization:'Bearer gateway-secret','content-type':'application/json'};
 assert.equal((await fetch(base+'/api/v1/publish',{method:'POST',headers,body:'{}'})).status,404);
 assert.equal((await fetch(base+'/api/v1/login/qrcode',{method:'GET',headers})).status,404);
 assert.equal((await fetch(base+'/api/v1/user/profile',{method:'POST',headers,body:JSON.stringify({user_id:'bad',xsec_token:'token1234567'})})).status,400);
 assert.equal(upstreamCalls,0);
 const id='69f18fc3000000001f006daf';
 const r=await fetch(base+'/api/v1/feeds/detail',{method:'POST',headers,body:JSON.stringify({feed_id:id,xsec_token:'token1234567',load_all_comments:true,extra:'discard'})});
 assert.equal(r.status,200);assert.equal(received.auth,'Bearer upstream-secret');assert.deepEqual(received.body,{feed_id:id,xsec_token:'token1234567',load_all_comments:false});
});
test('gateway rejects external upstream addresses',()=>assert.throws(()=>createXhsGateway({token:'a',upstreamToken:'b',upstream:'http://example.com/'})));

test('gateway bounds concurrent browser operations',async()=>{
 let release!:()=>void;const hold=new Promise<void>(resolve=>{release=resolve});
 const slow=http.createServer(async(req,res)=>{for await(const _ of req){} await hold;res.end('{"success":true}');});
 await new Promise<void>(resolve=>slow.listen(0,'127.0.0.1',resolve));
 const g=createXhsGateway({token:'gateway-secret',upstreamToken:'upstream-secret',upstream:`http://127.0.0.1:${(slow.address() as {port:number}).port}`});
 await new Promise<void>(resolve=>g.listen(0,'127.0.0.1',resolve));
 const url=`http://127.0.0.1:${(g.address() as {port:number}).port}/api/v1/user/profile`;
 const options={method:'POST',headers:{authorization:'Bearer gateway-secret','content-type':'application/json'},body:JSON.stringify({user_id:'5b1f8a5a4eacab255a1ec74f',xsec_token:'token1234567'})};
 const first=fetch(url,options);
 try {
  // Wait until the first request has reached the upstream before trying another.
  await new Promise<void>(resolve=>slow.once('request',()=>resolve()));
  assert.equal((await fetch(url,options)).status,503);
  assert.equal((await fetch(url,options)).status,503);
 } finally {release();await first;await new Promise<void>(resolve=>g.close(()=>resolve()));await new Promise<void>(resolve=>slow.close(()=>resolve()));}
});
