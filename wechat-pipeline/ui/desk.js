const Desk = (() => {
  let local,live,chosen,refreshId=0;
  const el=(tag,cls="",str="")=>{
    const node=document.createElement(tag);node.className=cls;node.textContent=str;return node;
  };
  function button(label,action,cls="linkBtn") {
    const node=el("button",cls,label);node.onclick=()=>action(node);return node;
  }
  function pick(item) {
    chosen=item;
    $("chosenTopic").textContent=item.topic;
    $("deskTopic").value=item.topic;
    $("deskWrite").disabled=$("deskSeries").disabled=false;
    document.querySelectorAll(".topicPick").forEach(b=>b.closest(".deskRow").classList.toggle("picked",b.textContent===item.topic));
    if(innerWidth<760)$("homeJobs").scrollIntoView({block:"nearest"});
  }
  function topicRow(item,note) {
    const row=el("div","deskRow"), box=el("div");
    box.append(button(item.topic,()=>pick(item),"topicPick"),el("small","",note));
    row.append(box,button("图卡",()=>Series.open(item)));
    return row;
  }
  async function create(item,b) {
    if(item.column!=="brief" && !chosen) return showStatus("deskStatus","请先选一个话题。",true);
    const args=item.column==="brief"?{}:chosen;
    b.disabled=true;
    showStatus("deskStatus","正在生成"+item.label+"，完成后会保存到草稿箱。");
    try{
      const result=await post("/api/queue/generate",{date:item.date,column:item.column,...args});
      await tasks();
      showStatus("deskStatus","已保存 "+result.filename);
      if(item.column==="cards")Series.open({filename:result.filename});
    }catch(e){showStatus("deskStatus",e.message,true);}
    finally{b.disabled=false;}
  }
  async function mark(item,action) {
    try{await post("/api/queue/mark",{date:item.date,column:item.column,action});await tasks();}
    catch(e){showStatus("deskStatus",e.message,true);}
  }
  function job(item) {
    const row=el("div","deskRow"),box=el("div"),actions=el("div","row-actions");
    box.append(el("b","",item.label),el("small","",[item.overdue?item.date:"",item.status,item.topic].filter(Boolean).join(" · ")));
    if(item.filename) {
      actions.append(button("编辑",()=>openDraft(item.filename)),button("图卡",()=>Series.open({filename:item.filename})),
        button("复制",b=>copyWechatFromDraft(item.filename,b)));
      if(item.status==="已生成待确认") actions.append(button("确认可发",()=>mark(item,"ready")));
      if(item.status==="可发布")actions.append(button("标记已发",()=>mark(item,"published")));
    } else {
      actions.append(button(item.column==="brief"?"生成简报":"生成"+(item.column==="cards"?"图文":"稿件"),b=>create(item,b),"btn btn-ghost btn-sm"));
    }
    row.append(box,actions);return row;
  }
  async function tasks() {
    const result=await fetch("/api/today");
    local=await result.json();
    const now=local.items.filter(i=>!i.overdue),older=local.items.filter(i=>i.overdue).reverse();
    $("deskDate").textContent=local.date;
    $("deskCount").textContent=now.filter(i=>i.status==="已发布").length+" / "+now.length+" 已发";
    $("deskTasks").replaceChildren(...now.map(job));
    if(!now.length)$("deskTasks").textContent="今天没有到期栏目，可自由选题。";
    $("olderLabel").textContent="逾期待办 · "+older.length;
    $("olderTasks").replaceChildren(...older.map(job));
    $("deskSaved").replaceChildren(...local.saved.map(({topic,packFilename,count,fetchedAt})=>
      topicRow({topic,packFilename},fetchedAt.slice(0,10)+" · "+count+" 个事件")));
    if(!local.saved.length)$("deskSaved").textContent="暂无已存选题";
  }
  function showPlot(kind,list) {
    const select=$(kind+"Pick"),area=$(kind+"Body");
    select.replaceChildren(...list.map((s,i)=>new Option(s.topic,i)));
    select.hidden=!list.length;
    if(!list.length){area.textContent="暂无可用数据";return;}
    function update(){
      const s=list[Number(select.value)], canvas=el("canvas");
      Series.chart(canvas,s);
      const info=el("div","hint",s.source);
      const controls=el("div","row-actions");
      const item={topic:s.topic,packFilename:s.packFilename};
      controls.append(button("选为话题",()=>pick(item),"btn btn-sm btn-ghost"),
        button(kind==="graph"?"图谱拆局":"信号分析",()=>pickCandidate(s.topic,kind==="graph"?"graph":"signal"),"btn btn-sm btn-ghost"),
        button("图卡与配文",()=>Series.open(item),"btn btn-sm btn-ghost"),
        button("下载图表",()=>{
          const a=el("a");a.href=canvas.toDataURL();a.download=s.topic+"-"+s.label+".png";a.click();
        }));
      area.replaceChildren(canvas,el("p","",s.text),info,controls);
    }
    select.onchange=update;update();
  }
  let graphTicket=0, graphNodes=[],types={};
  function graphOptions() {
    const q=$("graphSearch").value.toLowerCase().trim();
    const rows=graphNodes.filter(n=>[n.name,...n.aliases].some(name=>name.toLowerCase().includes(q)));
    $("graphPick").replaceChildren(...rows.map(n=>new Option(n.name+" · "+types[n.type],n.id)));
    return rows[0]?.id;
  }
  async function graph(id="",refresh=false) {
    const ticket=++graphTicket,area=$("graphBody");
    const args={category:$("graphCategory").value,entityType:$("graphType").value,entityId:id,refresh};
    const url=new URL("https://evsir.vip/graph");
    if(args.category)url.searchParams.set("category",args.category);
    if(args.entityType)url.searchParams.set("type",args.entityType);
    $("graphLink").href=url.href;
    area.textContent="正在查询 EVSir 新闻图谱…";
    try {
      const result=await post("/api/graph",args);
      if(ticket!==graphTicket)return;
      const {focus,slide,nodes,sources,readings}=result;
      types=result.graphTypes;
      if(nodes) {
        if($("graphCategory").options.length===1){
          for(const c of result.categories)$("graphCategory").add(new Option(c.label,c.key));
          for(const [key,name] of Object.entries(types))$("graphType").add(new Option(name,key));
        }
        graphNodes=nodes;
        $("graphSearch").value="";
        graphOptions();
      }
      $("graphStats").textContent=result.entityCount+" 个实体 · "+result.edgeCount+" 条关系 · 仅列有连线的实体";
      if(!slide){area.textContent="当前筛选下没有返回连线。";return;}
      args.entityId=focus.root.id;
      $("graphPick").value=focus.root.id;
      const canvas=el("canvas");
      Series.chart(canvas,slide);
      const controls=el("div","row-actions"),topic=focus.root.name;
      const item={topic,...args,refresh:false};
      controls.append(button("生成图谱解读",()=>Series.open({...item,graphOnly:true}),"btn btn-sm"),
        button("图谱拆局",()=>{
          pickCandidate(topic,"graph");graphSelection=item;
          $("inputThesis").value=topic+"与关联实体有哪些有报道依据的关系？这些关系反映怎样的产业逻辑与变化？";
        },"btn btn-ghost btn-sm"),
        button("加入选题",()=>pick(item)));
      if(currentFilename)controls.append(button("插入当前稿",async()=>{
        switchTab("editor");await Series.insertGraph(slide);
      }));
      const evidence=el("details");
      evidence.append(el("summary","","切换关联实体 · 查看报道依据"));
      for(const p of focus.points) {
        const row=el("div","deskRow");
        row.append(button(p.label+" · "+types[p.type],()=>{ $("graphSearch").value="";graphOptions();graph(p.id); }),
          el("small","",p.value+" 篇 · 最近 "+new Date(p.latestAt).toLocaleDateString("en-CA",{timeZone:"Asia/Shanghai"})));
        evidence.append(row);
        const src=sources.find(s=>s.id===p.id) || readings.find(s=>s.id===p.id);
        if(src){const a=el("a","hint",src.title);a.href=src.url;a.target="_blank";a.rel="noopener";evidence.append(a);}
      }
      const detail=el("a","linkBtn","主站实体与精选报道（会员） ↗");
      detail.href=focus.url;detail.target="_blank";detail.rel="noopener";
      evidence.append(detail);
      canvas.title="点选外围实体继续探索";
      canvas.onclick=e=>{
        const bounds=canvas.getBoundingClientRect();
        const node=Series.hitGraph(slide,(e.clientX-bounds.left)*1080/bounds.width,(e.clientY-bounds.top)*600/bounds.height);
        if(node){$("graphSearch").value="";graphOptions();graph(node.id);}
      };
      const article=el("div","hint");
      if(readings.length){
        const r=readings[0],a=el("a","",r.source+" · "+r.title+" ↗");
        a.href=r.url;a.target="_blank";a.rel="noopener";article.append(a);
      }
      area.replaceChildren(canvas,el("p","",slide.text),el("div","hint","蓝线连接中心实体，灰线表示关联对象之间也有共同报道。"),article,controls,evidence);
    }catch(e){if(ticket===graphTicket)area.textContent="生产图谱读取失败："+e.message;}
  }
  $("graphPick").onchange=e=>graph(e.target.value);
  $("graphCategory").onchange=$("graphType").onchange=()=>graph();
  let searchTimer;
  $("graphSearch").oninput=()=>{
    clearTimeout(searchTimer);graphTicket++;
    const id=graphOptions();
    if(!id){$("graphBody").textContent="当前范围没有匹配的关联实体";return;}
    searchTimer=setTimeout(()=>graph(id),250);
  };
  function plots(desk) {
    const trends=(desk.trends || []).filter(t=>t.dailyCounts.length===14).map(t=>({
      topic:t.name,kind:"bars",label:"信号",points:t.dailyCounts.map(d=>({label:d.date.slice(5),value:d.count})),
      text:t.name+"近 7 天有 "+t.last7+" 条精选报道，前 7 天 "+t.prev7+" 条，"+(t.last7===t.prev7?"两周持平":(t.last7>t.prev7?"增加 ":"减少 ")+Math.abs(t.last7-t.prev7)+" 条")+"。",
      source:"EVSir · "+t.dailyCounts[0].date+" 至 "+t.dailyCounts.at(-1).date+" · 每日报道量"
    }));
    const saved=local.saved.flatMap(p=>p.charts.map(c=>({...c,topic:p.topic,packFilename:p.packFilename,source:"已存样本 "+p.fetchedAt.slice(0,10)+" · "+c.source})));

    showPlot("trend",trends.length?trends:saved.filter(c=>c.kind==="bars"));
  }
  function daily(desk) {
    const r=desk.daily,box=$("dailyList");
    box.replaceChildren();
    if(!r || r.key!==local.date){box.textContent=desk.dailyError || "当日日报尚未发布";return;}
    const count=r.sections.reduce((sum,s)=>sum+s.items.length,0);
    const actions=el("div","row-actions");
    actions.append(button("原报排版",async b=>{
      b.disabled=true;
      try {openInEditor(await post("/api/daily/format",{date:r.key}));}
      catch(e){showStatus("deskStatus",e.message,true);}
      finally{b.disabled=false;}
    },"btn btn-ghost btn-sm"),button("日报图卡",()=>Series.open({dailyDate:r.key}),"btn btn-ghost btn-sm"));
    if(local.briefFile)actions.append(button("打开已有简报",()=>openDraft(local.briefFile)));
    box.append(actions,el("h3","",r.lead?.title || r.title),el("small","",r.key+" · EVSir · "+count+" 条"),el("p","",r.lead?.leadParagraph));
    for (const section of r.sections) {
      const group=el("details");group.append(el("summary","",section.label+" · "+section.items.length));
      for (const it of section.items) {
        const row=topicRow({topic:it.title,storyId:it.storyId},it.sourceName);
        const link=el("a","hint","阅读原文 ↗");link.href=it.url;link.target="_blank";link.rel="noopener";
        row.firstChild.append(el("p","hint",it.summary),link);group.append(row);
      }
      box.append(group);
    }
  }
  function populate(desk) {
    const hot=desk.hot || [],candidates=desk.candidates || [];
    const rows=hot.map(h=>topicRow({topic:h.title,storyId:h.publicId},h.sourceCount+" 家信源 · "+h.reportCount+" 篇报道"));
    rows.push(...candidates.map(c=>topicRow({topic:c.topic},c.evidence[0] || "推荐话题")));
    $("deskHot").replaceChildren(...rows);
    if(!rows.length)$("deskHot").textContent="暂未取得热门选题，可输入话题或使用已存选题。";
    if(chosen)pick(chosen);
    daily(desk);plots(desk);
  }
  async function load(force=false) {
    const id=++refreshId;
    graph($("graphPick").value,force);
    try {
      await tasks();
      if(id!==refreshId)return;
      if(!force && live?.date===local.date && Date.now()-live.at<120000)return;
      if (live && live.date!==local.date) {
        chosen=null;
        $("chosenTopic").textContent="请先选择话题";
        $("deskWrite").disabled=$("deskSeries").disabled=true;
      }
      $("deskRefresh").disabled=true;
      $("deskHot").textContent="正在读取 EVSir 热门事件…";
      $("dailyList").textContent="正在读取 EVSir 生产日报…";
      const res=await fetch("/api/queue");
      const data=await res.json();
      if(id!==refreshId)return;
      if(!res.ok)throw Error(data.error);
      live={date:data.date,at:Date.now()};
      populate(data.desk || {});
    } catch(e) {
      showStatus("deskStatus",e.message,true);
      if(local)populate({});
    } finally{if(id===refreshId)$("deskRefresh").disabled=false;}
  }
  $("deskRefresh").onclick=()=>load(true);
  $("deskSearch").onsubmit=e=>{e.preventDefault();if($("deskTopic").value.trim())pick({topic:$("deskTopic").value.trim()});};
  $("deskWrite").disabled=$("deskSeries").disabled=true;
  $("deskWrite").onclick=()=>{
    pickCandidate(chosen.topic,chosen.entityId?"graph":"signal",null,chosen.storyId);
    if(chosen.entityId)graphSelection=chosen;
  };
  $("deskSeries").onclick=()=>Series.open(chosen);
  $("deskBrief").onclick=()=>{
    switchTab("brief");$("briefDate").value=local?.date || "";$("btnLoadBrief").click();
  };
  return {load};
})();
Desk.load();
