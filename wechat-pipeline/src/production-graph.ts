import { CATEGORIES } from "../../industry/taxonomy.ts";

export const graphTypes: Record<string,string> = {company:"公司",product:"产品",technology:"技术",person:"人物",event:"事件"};
export const categories = CATEGORIES.map(({key,label})=>({key,label}));
export interface Entity {
  id:string; name:string; type:string; aliases:string[]; mentionCount:number; latestAt:string;
}
interface Relation {
  source:string; target:string; relationType:string; evidenceCount:number; latestAt:string;
}
export interface Network {
  entities: Entity[]; relations: Relation[]; fetchedAt:string; scope:string; url:string;
}

const origin = "https://evsir.vip";
const cache = new Map<string,{until:number; data:Promise<Network>}>();

// 与主站 graph.tsx 一致：筛选在服务端聚合之前执行，不能对截断后的网络再筛选。
export async function productionGraph(category="",type="",refresh=false):Promise<Network> {
  const query = new URLSearchParams();
  const section = categories.find(s=>s.key===category);
  if(category && !section || type && !Object.hasOwn(graphTypes,type)) throw Error("图谱筛选条件无效");
  if(category)query.set("category",category);
  if(type)query.set("type",type);
  query.set("limit","all");
  const url=origin+"/api/site/graph/network?"+query;
  const hit=cache.get(url);
  if(!refresh && hit && hit.until>Date.now())return hit.data;
  const data=(async()=>{
    const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error("EVSir 图谱接口 HTTP "+response.status);
    const {entities,relations}=await response.json() as Network;
    if(!Array.isArray(entities)||!Array.isArray(relations))throw Error("生产图谱格式异常");
    return {entities,relations:relations.filter(r=>r.relationType==="co_mentioned"),url,
      scope:[section?.label,graphTypes[type]].filter(Boolean).join(" · ") || "全部分类",
      fetchedAt:new Date().toISOString()};
  })();
  if(cache.size>=8) cache.delete(cache.keys().next().value!);
  cache.set(url,{data,until:Date.now()+120000});
  try {return await data;}catch(e){if(cache.get(url)?.data===data)cache.delete(url);throw e;}
}

export function graphFocus(net:Network,topic:string,id="") {
  const entities = new Map(net.entities.map(e=>[e.id,e]));
  const key=topic.trim().toLowerCase();
  const matches=id ? [] : net.entities.filter(e=>[e.name,...(e.aliases || [])].some(n=>n.toLowerCase()===key));
  const root=id ? entities.get(id) : matches.sort((a,b)=>b.mentionCount-a.mentionCount)[0];
  if(!root)return null;
  const peers=net.relations.flatMap(r=>{
    const node=entities.get(r.source===root.id?r.target:r.target===root.id?r.source:"");
    if(!node || node.id===root.id || !r.evidenceCount)return [];
    return [{id:node.id,label:node.name,type:node.type,value:r.evidenceCount,latestAt:r.latestAt}];
  }).sort((a,b)=>b.value-a.value || b.latestAt.localeCompare(a.latestAt));
  const points=peers.slice(0,6);
  const ids=new Set(points.map(p=>p.id));
  const links=net.relations.filter(r=>ids.has(r.source)&&ids.has(r.target));
  return {root,points,links,peerCount:peers.length,scope:net.scope,fetchedAt:net.fetchedAt,
    url:origin+"/graph/"+encodeURIComponent(root.id),api:net.url};
}
export type Focus = NonNullable<ReturnType<typeof graphFocus>>;

export async function entitySources(focus:Focus,cookie:string) {
  if(!cookie)return [];
  const response=await fetch(origin+"/api/site/graph/entities/"+encodeURIComponent(focus.root.id),
    {headers:{cookie},redirect:"error",signal:AbortSignal.timeout(7000)});
  if(!response.ok)return [];
  const {relations}=await response.json() as {relations:{entity:Entity;sourceArticle:{id:string;title:string}}[]};
  return relations.filter(r=>focus.points.some(p=>p.id===r.entity.id) && r.sourceArticle?.id)
    .map(r=>({id:r.entity.id,title:r.sourceArticle.title,url:origin+"/items/"+encodeURIComponent(r.sourceArticle.id)}));
}

export function graphSlice(net:Network,topic:string,id="") {
  const focus=graphFocus(net,topic,id);
  const ids=new Set([focus?.root.id,...(focus?.points.map(p=>p.id) ?? [])]);
  return {
    focus, nodes:net.entities.filter(e=>ids.has(e.id)),
    edges:focus?.points.map(p=>({source:focus.root.name,target:p.label,evidenceCount:p.value,latestAt:p.latestAt.slice(0,10)})) || []
  };
}

export interface Reading {id:string; title:string; summary:string; source:string; url:string; publishedAt?:string}
export function relatedReadings(focus:Focus,items:any[]):Reading[] {
  const tidy=(v:string)=>v.normalize("NFKC").toLowerCase().replace(/\s/g,"");
  const seen=new Set<string>();
  const result:Reading[]=[];
  for(const item of items) {
    const peer=focus.points.find(peer=>{
      const it=item;
      const hay=tidy([it.title,it.summary].join(" "));
      return it.id && it.summary && !seen.has(it.id) && hay.includes(tidy(focus.root.name)) && hay.includes(tidy(peer.label));
    });
    if(!peer) continue;
    seen.add(item.id);
    result.push({id:peer.id,title:item.title,summary:item.summary,source:item.source?.name || "EVSir",url:origin+"/items/"+encodeURIComponent(item.id),publishedAt:item.publishedAt});
    if (result.length===12)break;
  }
  return result;
}
