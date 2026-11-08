// Restrict the third-party sidecar to the two operations the collector requires.
import http, { type Server } from 'node:http';
import { timingSafeEqual } from 'node:crypto';

interface GatewayOptions { token: string; upstreamToken: string; upstream: string }
const validId = (s: unknown): s is string => typeof s === 'string' && /^[a-f0-9]{24}$/.test(s);
const validToken = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_=-]{10,512}$/.test(s);
const equal = (a: string, b: string) => { const x=Buffer.from(a), y=Buffer.from(b); return x.length === y.length && timingSafeEqual(x,y); };

export function createXhsGateway(options: GatewayOptions): Server {
  if (!options.token || !options.upstreamToken) throw new Error('XHS gateway tokens are required');
  const upstream = new URL(options.upstream);
  if (upstream.protocol !== 'http:' || !['xhs-mcp','127.0.0.1','localhost','[::1]'].includes(upstream.hostname) || upstream.username || upstream.password || upstream.pathname !== '/' || upstream.search || upstream.hash) throw new Error('invalid XHS upstream');
  let busy = false;
  return http.createServer(async (req,res) => {
    const reply=(status:number,body:string)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(body)};
    if (req.url === '/health' && req.method === 'GET') return reply(200,'{"ok":true}');
    if (!equal(req.headers.authorization || '', `Bearer ${options.token}`)) return reply(401,'{"error":"unauthorized"}');
    if (req.method !== 'POST' || !['/api/v1/user/profile','/api/v1/feeds/detail'].includes(req.url || '')) return reply(404,'{"error":"not found"}');
    let acquired = false;
    try {
      const chunks: Buffer[]=[]; let size=0;
      for await (const chunk of req) { const bytes=Buffer.from(chunk); size+=bytes.length; if(size>4096) return reply(413,'{"error":"request too large"}');chunks.push(bytes); }
      const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const profile=req.url === '/api/v1/user/profile';
      const id=profile ? body.user_id : body.feed_id;
      if (!validId(id) || !validToken(body.xsec_token)) return reply(400,'{"error":"invalid request"}');
      const safeBody=profile ? {user_id:id,xsec_token:body.xsec_token} : {feed_id:id,xsec_token:body.xsec_token,load_all_comments:false};
      if (busy) { res.setHeader('x-xhs-gateway-busy','1'); return reply(503,'{"error":"collector busy"}'); }
      busy = true; acquired = true;
      const response=await fetch(new URL(req.url!,upstream), {method:'POST',headers:{authorization:`Bearer ${options.upstreamToken}`,'content-type':'application/json'},body:JSON.stringify(safeBody),redirect:'error',signal:AbortSignal.timeout(45_000)});
      const declared=Number(response.headers.get('content-length') || 0); if (declared>8*1024*1024) return reply(502,'{"error":"response too large"}');
      const parts: Buffer[]=[]; let total=0;
      if (response.body) for await (const chunk of response.body) { const part=Buffer.from(chunk); total+=part.length; if(total>8*1024*1024) return reply(502,'{"error":"response too large"}'); parts.push(part); }
      res.writeHead(response.status,{'content-type':'application/json','cache-control':'no-store'});res.end(Buffer.concat(parts));
    } catch { if (!res.headersSent) reply(502,'{"error":"upstream unavailable"}'); else res.destroy(); } finally { if (acquired) busy = false; }
  });
}
