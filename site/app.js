"use strict";
const $ = id => document.getElementById(id);
const state = {data:null, selected:new Set(), period:120, window:36, view:"growth", benchmark:true, plot:null};
const percent = value => value == null ? "—" : (value>=0?"+":"")+(value*100).toFixed(1)+"%";
const signed = value => value == null ? "—" : (value>=0?"+":"")+value.toFixed(2);
const svg = (name,attrs={}) => {const node=document.createElementNS("http://www.w3.org/2000/svg",name); Object.entries(attrs).forEach(([key,value])=>node.setAttribute(key,value));return node;};
const el = (name, text, className) => {const node=document.createElement(name);if(text!=null)node.textContent=text;if(className)node.className=className;return node;};
const preferenceKey="asset-radar-selection-v1";
function savePreferences(){try{localStorage.setItem(preferenceKey,JSON.stringify({selected:[...state.selected],period:state.period,window:state.window,view:state.view,benchmark:state.benchmark}));}catch{}}
function readPreferences(){try{return JSON.parse(localStorage.getItem(preferenceKey)||"null");}catch{return null;}}
function validDataset(data){
  return data.schema===1&&data.mode==="live"&&Array.isArray(data.assets)&&data.assets.length>=2&&data.assets.every(asset=>typeof asset.id==="string"&&typeof asset.name==="string"&&asset.values&&Object.entries(asset.values).every(([date,value])=>/^\d{4}-(0[1-9]|1[0-2])$/.test(date)&&Number.isFinite(value)&&value>0));
}
async function loadData(initial=false){
  const response=await fetch("./data.json?t="+Date.now(),{cache:"no-store"});
  if(!response.ok)throw Error("Data is unavailable. Run the Python sync script, then serve the site folder.");
  const data=await response.json();
  if(!validDataset(data))throw Error("No valid live dataset. Run the Python sync script, then reload. Old demonstration data is not accepted.");
  state.data=data;
  if(initial){
    const preferences=readPreferences();
    state.selected=new Set(preferences?.selected?.filter(id=>data.assets.some(asset=>asset.id===id))??data.assets.map(asset=>asset.id));
    if([12,36,60,120,"all"].includes(preferences?.period))state.period=preferences.period;
    if([12,36,60].includes(preferences?.window))state.window=preferences.window;
    if(["growth","relative"].includes(preferences?.view))state.view=preferences.view;
    state.benchmark=preferences?.benchmark!==false;
  }else state.selected=new Set([...state.selected].filter(id=>data.assets.some(asset=>asset.id===id)));
  $("date-label").textContent="Updated "+new Date(data.generatedAt).toLocaleString();
  $("mode").className="mode live";
  $("mode").textContent="LIVE HISTORICAL DATA";
  $("notice").textContent="Monthly research data in "+data.currency+" · latest completed month "+data.lastCompleteMonth+". Positive Z-scores indicate unusually strong relative performance, not intrinsic overvaluation.";
  $("window").value=state.window;$("benchmark").checked=state.benchmark;
  updateButtons("period",state.period); updateButtons("view",state.view);
  renderAssets();render();
  $("sources").replaceChildren(...data.assets.map(asset=>el("p",asset.name+" ("+(asset.symbol||asset.id)+") — "+asset.source+"; "+(asset.basis||"user-provided series"))));
}
function updateButtons(group,selected){$(group).querySelectorAll("button").forEach(button=>button.classList.toggle("active",String(button.dataset[group])===String(selected)));}
function renderAssets(){
  $("assets").replaceChildren(...state.data.assets.map(asset=>{
    const row=el("label",null,"asset-row"), checkbox=el("input"), dot=el("span",null,"swatch"), name=el("span",asset.name);
    checkbox.type="checkbox";checkbox.checked=state.selected.has(asset.id);dot.style.background=asset.color;
    name.append(el("small",asset.symbol?"Proxy: "+asset.symbol:asset.id));
    checkbox.addEventListener("change",()=>{checkbox.checked?state.selected.add(asset.id):state.selected.delete(asset.id);savePreferences();render();});
    row.append(checkbox,dot,name);return row;
  }));
}
function render(){
  const assets=state.data.assets.filter(asset=>state.selected.has(asset.id));
  $("selection-count").textContent=assets.length+" / "+state.data.assets.length;
  const dates=commonMonths(assets), {benchmark,metrics}=calculate(assets,dates,state.window);
  const start=state.period==="all"?0:Math.max(0,dates.length-1-state.period);
  const visibleDates=dates.slice(start);
  const series=metrics.map(metric=>({name:metric.asset.name,color:metric.asset.color,values:state.view==="growth"?metric.values.slice(start).map(value=>100*value/metric.values[start]):metric.scores.slice(start)}));
  if(state.view==="growth"&&state.benchmark&&assets.length>1&&dates.length)series.push({name:"Equal-weight benchmark",color:"#c8d3e2",dash:true,values:benchmark.slice(start).map(value=>100*value/benchmark[start])});
  $("chart-title").textContent=state.view==="growth"?"Growth of 100":"Relative deviation";
  $("chart-subtitle").textContent=state.view==="growth"?"Monthly observations · rebased to first visible common month":"Relative return versus selected peers · historical standard deviations";
  $("chart-foot").textContent=dates.length?dates[0]+" to "+dates.at(-1)+" common history · "+state.data.currency+" · "+dates.length+" months":"Choose assets with common monthly observations.";
  $("legend").replaceChildren(...series.map(item=>{const label=el("span"),dot=el("i",null,"swatch");dot.style.background=item.color;label.append(dot,document.createTextNode(item.name));return label;}));
  renderChart(visibleDates,series);
  renderTable(metrics);
  $("method").textContent="Relative spread = "+state.window+"-month log return difference versus an equal-weight basket of the other selected assets. Z-score uses 24–120 prior spreads, never future data. Direction = change in Z-score over 3 months. "+(dates.at(-1)&&dates.at(-1)<state.data.lastCompleteMonth?"⚠ Latest common month is older than expected.":"");
  $("export").disabled=!visibleDates.length;
}
function renderTable(metrics){
  const body=$("status-body");body.replaceChildren();
  if(!metrics.length){const row=el("tr"),cell=el("td","Select assets to see their relative status.");cell.colSpan=6;row.append(cell);body.append(row);return;}
  metrics.sort((a,b)=>(b.z??-Infinity)-(a.z??-Infinity));
  metrics.forEach(metric=>{
    const {asset,z,change,year,spread}=metric;
    const row=el("tr"),name=el("td"),dot=el("i",null,"swatch");
    dot.style.background=asset.color;dot.style.marginRight="8px";name.append(dot,document.createTextNode(asset.name));
    const level=z==null?"Insufficient history":z>=2?"Very stretched":z>=1?"Above trend":z<=-2?"Very depressed":z<=-1?"Below trend":"Near average";
    const context=z==null?"neutral":z>=1?"bad":z<=-1?"good":"neutral";
    const badge=el("span",level,"status-pill "+context), status=el("td");status.append(badge);
    const direction=change==null?"—":Math.abs(change)<.15?"Stable":Math.abs(z)<Math.abs(z-change)?"Converging":"Diverging";
    row.append(name,el("td",percent(year),year>=0?"good":"bad"),el("td",percent(spread)),el("td",signed(z),context),status,el("td",direction+(change==null?"":" ("+signed(change)+")")));body.append(row);
  });
}
function renderChart(dates,series){
  const chart=$("chart");chart.replaceChildren();$("chart-tooltip").hidden=true;
  const points=series.flatMap(item=>item.values.filter(value=>value!=null&&Number.isFinite(value)));
  state.plot={dates,series};
  if(dates.length<2||!points.length){
    const msg=svg("text",{x:450,y:190,"text-anchor":"middle"});msg.textContent="Select assets with enough common historical data.";chart.append(msg);return;
  }
  const left=65,right=878,top=17,bottom=342;
  let min=Math.min(...points),max=Math.max(...points);
  if(state.view==="relative"){min=Math.min(min,-2.5);max=Math.max(max,2.5);}
  const padding=(max-min||1)*.07;min-=padding;max+=padding;
  const x=index=>left+index*(right-left)/(dates.length-1),y=value=>bottom-(value-min)/(max-min)*(bottom-top);
  for(let tick=0;tick<=5;tick++){
    const value=min+(max-min)*tick/5,position=y(value);
    chart.append(svg("line",{x1:left,x2:right,y1:position,y2:position,stroke:"#28364a","stroke-width":1}));
    const label=svg("text",{x:left-10,y:position+4,"text-anchor":"end"});label.textContent=value.toFixed(state.view==="relative"?1:0);chart.append(label);
  }
  if(state.view==="relative")[-2,-1,0,1,2].forEach(value=>chart.append(svg("line",{x1:left,x2:right,y1:y(value),y2:y(value),stroke:value===0?"#879bb9":"#56627b","stroke-dasharray":"5 5",opacity:.8})));
  const ticks=Math.min(6,dates.length-1);
  for(let tick=0;tick<=ticks;tick++){
    const index=Math.round(tick*(dates.length-1)/ticks),label=svg("text",{x:x(index),y:367,"text-anchor":tick===0?"start":tick===ticks?"end":"middle"});label.textContent=dates[index];chart.append(label);
  }
  series.forEach(item=>{
    let path="",started=false;
    item.values.forEach((value,index)=>{if(value==null){started=false;return;}path+=(started?" L":" M")+x(index).toFixed(1)+","+y(value).toFixed(1);started=true;});
    chart.append(svg("path",{d:path,stroke:item.color,"stroke-width":item.dash?2.1:2.4,fill:"none","stroke-linejoin":"round","stroke-linecap":"round",...(item.dash?{"stroke-dasharray":"6 6"}:{})}));
  });
  const guide=svg("line",{x1:left,x2:left,y1:top,y2:bottom,stroke:"#d7e3f5","stroke-dasharray":"4 4",visibility:"hidden"});chart.append(guide);
  chart.onpointermove=event=>{
    const bounds=chart.getBoundingClientRect(),px=(event.clientX-bounds.left)*900/bounds.width;
    const index=Math.max(0,Math.min(dates.length-1,Math.round((px-left)*(dates.length-1)/(right-left))));
    guide.setAttribute("x1",x(index));guide.setAttribute("x2",x(index));guide.setAttribute("visibility","visible");
    const tooltip=$("chart-tooltip");tooltip.replaceChildren(el("strong",dates[index]));
    series.forEach(item=>{const value=item.values[index];tooltip.append(el("div",item.name+": "+(value==null?"—":value.toFixed(2))));});
    tooltip.hidden=false;tooltip.style.left=Math.max(0,Math.min(bounds.width-tooltip.offsetWidth, (x(index)/900)*bounds.width+10))+"px";tooltip.style.top="12px";
  };
  chart.onpointerleave=()=>{guide.setAttribute("visibility","hidden");$("chart-tooltip").hidden=true;};
}
function exportVisible(){
  const {dates,series}=state.plot;
  const quoted=value=>'"'+String(value).replaceAll('"','""')+'"';
  const lines=[["month",...series.map(item=>item.name)].map(quoted).join(",")];
  dates.forEach((date,index)=>lines.push([date,...series.map(item=>item.values[index]?.toFixed(6)??"")].join(",")));
  const url=URL.createObjectURL(new Blob([lines.join("\n")],{type:"text/csv"})),link=el("a");link.href=url;link.download="asset-radar-"+state.view+".csv";link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function repoName(){return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(state.data?.repository||"")?state.data.repository:null;}
$("sync").addEventListener("click",()=>{
  const repo=repoName();
  $("actions-link").hidden=!repo;
  if(repo)$("actions-link").href="https://github.com/"+repo+"/actions/workflows/sync.yml";
  $("dispatch").disabled=!repo;
  $("sync-result").textContent=repo?"":"Local preview: run python scripts/sync.py, then reload data here.";
  $("sync-dialog").showModal();
});
$("reload").addEventListener("click",async()=>{try{await loadData();$("sync-result").textContent="Published dataset reloaded. Check the update timestamp.";}catch(error){$("sync-result").textContent=error.message;}});
$("dispatch").addEventListener("click",async()=>{
  const repo=repoName(),token=$("token").value.trim();$("token").value="";
  if(!repo||!token){$("sync-result").textContent="Repository and temporary token are required.";return;}
  $("dispatch").disabled=true;$("sync-result").textContent="Requesting synchronization…";
  try{
    const response=await fetch("https://api.github.com/repos/"+repo+"/actions/workflows/sync.yml/dispatches",{method:"POST",headers:{"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json","Content-Type":"application/json","X-GitHub-Api-Version":"2022-11-28"},body:JSON.stringify({ref:"main"})});
    $("sync-result").textContent=response.ok?"GitHub accepted the workflow request. Check Actions for completion; then reload published data.":"GitHub rejected the request (HTTP "+response.status+"). Check token permissions and workflow status.";
  }catch{$("sync-result").textContent="Request failed. Use the GitHub Actions link.";}
  finally{$("dispatch").disabled=false;}
});
$("sync-dialog").addEventListener("close",()=>{$("token").value="";});
$("select-all").onclick=()=>{state.selected=new Set(state.data.assets.map(asset=>asset.id));renderAssets();savePreferences();render();};
$("clear-all").onclick=()=>{state.selected.clear();renderAssets();savePreferences();render();};
$("benchmark").onchange=event=>{state.benchmark=event.target.checked;savePreferences();render();};
$("window").onchange=event=>{state.window=Number(event.target.value);savePreferences();render();};
["period","view"].forEach(group=>$(group).addEventListener("click",event=>{const button=event.target.closest("button");if(!button)return;if(!state.data)return;state[group]=group==="period"&&button.dataset[group]!=="all"?Number(button.dataset[group]):button.dataset[group];updateButtons(group,state[group]);savePreferences();render();}));
$("export").onclick=exportVisible;
loadData(true).catch(error=>{$("notice").textContent=error.message;$("mode").textContent="DATA UNAVAILABLE";["sync","select-all","clear-all","export","window","benchmark"].forEach(id=>$(id).disabled=true);});
