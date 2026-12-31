// 同一份图表用于工作台、竖版图卡与正文插图。
const Series = (() => {
  const blue = "#174ce4", ink = "#102243", yellow = "#ffe628", pale = "#eef3ff";
  const number = n => String(n).padStart(2,"0");
  const font = (size,weight=600) => weight+" "+size+"px -apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif";
  function text(c,str,x,y,size,color=ink,weight=600,align="left",width=940) {
    c.fillStyle=color; c.textAlign=align; c.font=font(size,weight);
    c.fillText(str,x,y,width);
  }
  function rect(c,x,y,w,h,color,r=0) {
    c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
  }
  function paragraph(c,str,y,maxSize,h,color=ink,weight=600) {
    for(let sz=maxSize;sz>=28;sz-=2) {
      c.font=font(sz,weight);
      const lines=[""];
      for(const ch of str.match(/[a-zA-Z0-9]+(?:[.\-][a-zA-Z0-9]+)*|[\s\S]/gu) || []) {
        if(ch==="\n") {lines.push("");continue;}
        if(c.measureText(lines.at(-1)+ch).width>910 && !/[。！？，、；：”）]/.test(ch)) lines.push("");
        lines[lines.length-1]+=ch;
      }
      if(lines.length*sz*1.48>h) continue;
      // 短标题优先缩小少量字号，避免末行只剩一个字。
      if(weight>=750 && lines.length>1 && lines.at(-1).trim().length===1 && sz>maxSize-14) continue;
      lines.forEach((line,i)=>text(c,line,76,y+sz+sz*1.48*i,sz,color,weight));
      return y+sz+sz*1.48*(lines.length-1);
    }
    throw Error("文字过长，请缩短当前卡片的标题或正文。");
  }
  function plot(c,slide,y=0) {
    const pts=slide.points, max=Math.max(1,...pts.map(p=>p.value));
    c.save();c.translate(0,y);
    if(slide.network) {
      graphPlot(c,slide,0);
    } else {
      const step=930/pts.length;
      for(let i=0;i<4;i++)rect(c,75,65+100*i,930,2,"#dae3f9");
      pts.forEach(({value,label},i)=>{
        const x=75+step*(i+.5),h=290*value/max;
        if(h)rect(c,x-step*.31,365-h,step*.62,h,pts.length===14 && i<7?"#9eb6f7":blue,5);
        text(c,value,x,345-h,32,ink,700,"center",step*.9);
        text(c,/^\d\d-\d\d$/.test(label)?label.replace("-","/"):label,x,409,pts.length>10?22:26,"#51617b",500,"center",step*.95);
      });
    }
    c.restore();
  }
  const logo=new Image(), backdrop=new Image();
  logo.src="/assets/evsir-yellow.png";
  backdrop.src="/assets/research-bg.png";
  const brandReady=Promise.all([logo.decode(),backdrop.decode()]);
  const typeNames={company:"公司",person:"人物",product:"产品",technology:"技术",event:"事件"};
  const shades={company:ink,product:"#1b51bd",technology:"#007c85",person:"#7246b1",event:"#9e5620"};
  const coords=[[260,86],[820,507],[829,86],[260,507],[204,296],[876,296]];
  function graphPlot(c,slide,y) {
    const {root,links,points}=slide.network;

    const positions=new Map(points.map((p,i)=>[p.id,coords[i]]));
    const line=([x,y],[xx,yy],weight,color)=>{
      c.strokeStyle=color;c.lineWidth=weight;c.beginPath();c.moveTo(x,y);c.lineTo(xx,yy);c.stroke();
    };
    c.save();c.translate(0,y);
    for(const r of links)line(positions.get(r.source),positions.get(r.target),2.7,"#cad6e6");
    for(const p of points)line([540,296],positions.get(p.id),3+10*p.value/points[0].value,"#6698df");
    points.forEach(p=>{
      const [x,y]=positions.get(p.id), accent=shades[p.type]||blue;
      rect(c,x-139,y-59,278,118,"#edf3fb",13);
      rect(c,x-139,y-45,6,90,accent,3);
      text(c,p.label,x,y-6,32,ink,700,"center",247);
      text(c,(typeNames[p.type]||"实体")+" · "+p.value+" 篇",x,y+34,27,accent,600,"center");
    });
    rect(c,396,217,288,158,ink,20);
    text(c,root.name,540,286,36,"white",750,"center",265);
    text(c,typeNames[root.type]+" · "+root.mentionCount+" 篇",540,337,28,yellow,600,"center");
    c.restore();
  }
  function chart(canvas,s) {
    canvas.width=1080;canvas.height=s.network?600:474;
    const c=canvas.getContext("2d");rect(c,0,0,1080,canvas.height,"white");plot(c,s);
  }
  function paint(canvas,s,i,n) {
    canvas.width=1080;canvas.height=1440;
    const c=canvas.getContext("2d"),cover=s.kind==="cover";
    c.drawImage(backdrop,0,0,1080,1440);
    const grade=c.createLinearGradient(0,0,0,1440);
    grade.addColorStop(0,"#06152c1a");grade.addColorStop(.69,cover?"#081c41ab":"#081c4130");
    grade.addColorStop(1,"#07172fcc");rect(c,0,0,1080,1440,grade);
    // 官方透明 Logo，仅裁去透明留白，保持原始比例。
    c.drawImage(logo,131,187,1509,429,76,76,308,87.55);
    text(c,s.label,426,133,35,"#f0f6ff",550);
    text(c,number(i+1)+"   /   "+number(n),1004,133,32,"#e9effa",600,"right");
    if(cover) {
      rect(c,76,262,106,9,yellow);
      const titleBottom=paragraph(c,s.title,310,97,410,"white",800);
      const summaryY=Math.max(710,titleBottom+42);
      paragraph(c,s.text,summaryY,45,1240-summaryY,"#f1f6ff",500);
    } else if(s.points) {
      paragraph(c,s.title,206,62,185,"white",750);
      rect(c,48,408,984,840,"#ffffff",16);
      c.save();c.translate(48,425);c.scale(.91,.91);plot(c,s,0);c.restore();
      if(s.network) {
        text(c,"蓝线为中心关联，灰线为外围实体之间的同篇关联",540,997,26,"#53627a",500,"center");
      }
      paragraph(c,s.text,s.network?1026:900,40,s.network?196:295,ink,550);
    } else {
      paragraph(c,s.title,250,75,360,"white",760);
      rect(c,50,670,980,568,"#f8fbfffa",14);
      rect(c,78,703,100,9,blue);
      paragraph(c,s.text,732,47,474,ink,500);
    }
    rect(c,76,1300,928,2,"#ffffff70");
    text(c,s.source,76,1370,28,"#f3f7ff",500,"left",740);
    text(c,"evsir.vip",1004,1370,32,yellow,700,"right");
  }
  let data,index=0,request=0,forEditor=false;
  const dialog=$("seriesDialog");
  function draw() {
    const s=data.slides[index];
    paint($("slidePreview"),s,index,data.slides.length);
    $("slideSource").textContent=s.source;
    $("slideNav").replaceChildren(...data.slides.map((slide,i)=>{
      const b=document.createElement("button");
      b.className=i===index?"btn btn-sm":"btn btn-sm btn-ghost";
      b.textContent=number(i+1)+" "+slide.label;
      b.onclick=()=>choose(i);return b;
    }));
  }
  function choose(i) {
    index=i;
    $("slideTitle").value=data.slides[i].title;
    $("slideText").value=data.slides[i].text;
    draw();
  }
  function error(e) { $("seriesInfo").textContent=e.message; }
  for(const [id,key] of [["slideTitle","title"],["slideText","text"]]) {
    $(id).oninput=()=>{
      data.slides[index][key]=$(id).value;
      try {draw();$("seriesInfo").textContent="";} catch(e){error(e);}
    };
  }
  async function open(params,editorMode=false) {
    if(editorMode && dirty && !await saveAndRender())return;
    const ticket=++request;
    forEditor=editorMode;
    $("insertSlide").hidden=!editorMode;
    $("seriesInfo").textContent=params.graphOnly?"正在阅读关联报道并生成产业解读，可能需要一两分钟…":"正在整理 EVSir 报道与图表…";
    $("seriesBody").hidden=true;
    dialog.showModal();
    try {
      const [result]=await Promise.all([post("/api/series",params),brandReady]);
      if(ticket!==request)return;
      data=structuredClone(result);
      const saved = sessionStorage.getItem("series:"+JSON.stringify(params));
      if (saved) {
        const cached=JSON.parse(saved);
        if(cached.original===JSON.stringify(result)) data=cached.data;
      }
      data.original=JSON.stringify(result);
      data.cacheKey="series:"+JSON.stringify(params);
      $("seriesCaption").value=data.caption;
      $("seriesBody").hidden=false;
      $("seriesInfo").textContent="";
      choose(0);
    } catch(e){if(ticket===request)error(e);}
  }
  function png(i) {
    const canvas=document.createElement("canvas");
    paint(canvas,data.slides[i],i,data.slides.length);
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("图片导出失败")),"image/png"));
  }
  dialog.addEventListener("close",()=>{
    if(!data || $("seriesBody").hidden)return;
    const {original,cacheKey,...draft}=data;
    draft.caption=$("seriesCaption").value;
    try {sessionStorage.setItem(cacheKey,JSON.stringify({original,data:draft}));} catch {}
  });
  function download(blob,filename) {
    const a=document.createElement("a");
    a.href=URL.createObjectURL(blob);a.download=filename;a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  function name(){return data.topic.replace(/[\\/:*?"<>|]/g,"-").slice(0,40);}
  $("saveSlide").onclick=async()=>{
    try{download(await png(index),name()+"-"+number(index+1)+".png");}catch(e){error(e);}
  };
  $("insertSlide").onclick=async()=>{
    if(!forEditor)return;
    try{
      const file=new File([await png(index)],name()+"-"+number(index+1)+".png",{type:"image/png"});
      dialog.close();await importFile(file);
    }catch(e){error(e);}
  };
  $("saveSeries").onclick=async function(){
    this.disabled=true;
    const current=data;
    try{
      const files={"配文.txt":fflate.strToU8($("seriesCaption").value)};
      for(let i=0;i<current.slides.length;i++){
        $("seriesInfo").textContent="导出 "+(i+1)+" / "+current.slides.length;
        const bytes=await (await png(i)).arrayBuffer();
        if(data!==current)return;
        files[number(i+1)+".png"]=new Uint8Array(bytes);
      }
      download(new Blob([fflate.zipSync(files,{level:0})],{type:"application/zip"}),name()+"-EVSir.zip");
      $("seriesInfo").textContent="已打包 "+data.slides.length+" 张 PNG 与配文。";
    }catch(e){error(e);}finally{this.disabled=false;}
  };
  $("copySeries").onclick=async function(){
    try {await navigator.clipboard.writeText($("seriesCaption").value);btnFeedback(this,"已复制",1500);}
    catch {$("seriesCaption").select();$("seriesInfo").textContent="已选中配文，请按 ⌘C 复制。";}
  };
  $("composeSeries").onclick=()=>open({topic:$("inputTopic").value.trim(),storyId:selectedStoryId,...graphSelection,
    packFilename:currentPackFilename,selectedEvidenceIds:currentPackFilename?[...document.querySelectorAll(".evidence-check:checked")].map(e=>e.value):undefined});
  $("editorSeries").onclick=()=>open({filename:currentFilename},true);
  $("publishSeries").onclick=()=>open({filename:currentFilename});
  function hitGraph(s,x,y) {
    return s.points.find((_,i)=>Math.abs(x-coords[i][0])<139 && Math.abs(y-coords[i][1])<59);
  }
  async function insertGraph(slide) {
    await brandReady;
    const canvas=document.createElement("canvas");
    paint(canvas,slide,0,1);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    await importFile(new File([blob],slide.center+"-新闻图谱.png",{type:"image/png"}),slide.network.url);
  }
  return {open,chart,hitGraph,insertGraph};
})();
