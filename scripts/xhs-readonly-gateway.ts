// Optional service used only by the Xiaohongshu deployment overlay.
import { createXhsGateway } from '../packages/backend/src/sources/xhs-gateway.ts';
const gateway=createXhsGateway({token:process.env.XHS_MCP_AUTH_TOKEN || '',upstreamToken:process.env.XHS_MCP_UPSTREAM_TOKEN || '',upstream:'http://xhs-mcp:18060'});
gateway.listen(18062,'0.0.0.0',()=>console.log('XHS read-only gateway listening'));
