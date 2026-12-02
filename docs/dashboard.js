"use strict";
const $ = selector => document.querySelector(selector);
const format = (n, digits = 2) => n.toLocaleString("en-IN", {minimumFractionDigits: digits, maximumFractionDigits: digits});
const dateText = (day, options = {day: "numeric", month: "short", year: "numeric"}) =>
  new Intl.DateTimeFormat("en-GB", {...options, timeZone: "UTC"}).format(new Date(day + "T12:00:00Z"));
const svgNS = "http://www.w3.org/2000/svg";
function el(tag, value, cls) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (cls) node.className = cls;
  return node;
}
function svg(tag, attrs, value) {
  const node = document.createElementNS(svgNS, tag);
  for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, val);
  if (value !== undefined) node.textContent = value;
  return node;
}
function linkText(parent, x, y, value, anchor = "middle", color = "#c7dbce", size = 12) {
  parent.append(svg("text", {x, y, fill: color, "font-size": size, "text-anchor": anchor}, value));
}
let report, selected = 0, comparison = "12 vs 15 years", requestNumber = 0;
let review, currentIssue, reviewIssue, reviewReport, privateCloses = null, publicCloses = new Map();
const outcomeText = {win:"Beat", loss:"Behind", tie:"Tied", pending:"Pending"};
function hasClosed(day) {
  return Date.now() >= Date.parse(day + "T15:30:00+05:30");
}
function actualFor(row) {
  return hasClosed(row.date) ? (privateCloses || publicCloses).get(row.date) : undefined;
}
function readCloses(text) {
  // This file is parsed entirely in browser memory. Empty closes stay missing.
  const fields = line => {
    const found = line.match(/("(?:[^"]|"")*"|[^",]*)(?:,|$)/g) || [];
    return found.filter(v => v.length).map(v => v.replace(/,$/, "").trim().replace(/^"(.*)"$/, "$1").replace(/""/g,'"'));
  };
  const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const header = fields(lines.shift()).map(x => x.toLowerCase());
  const d = header.indexOf("date"), c = header.indexOf("close");
  if (d < 0 || c < 0 || d === c) throw Error("The CSV needs date and close columns.");
  const result = new Map();
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) continue;
    const row = fields(line), day = row[d], raw = row[c];
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
        new Date(day).toISOString().slice(0,10) !== day) throw Error("Invalid session date on line " + (i+2) + ".");
    if (raw === undefined || raw === "") continue;
    const price = Number(raw.replaceAll(",", ""));
    if (!Number.isFinite(price) || price <= 0 || result.has(day)) throw Error("Invalid or duplicate close on line " + (i+2) + ".");
    result.set(day, price);
  }
  if (!result.size) throw Error("The CSV has no closing prices.");
  return result;
}
function liveResults() {
  $("#liveAsOf").textContent = (review.through ? "Completed candles through " + dateText(review.through) : "Awaiting completed candles") +
    ". Results update on the Saturday run.";
  $("#liveRows").replaceChildren(...review.leads.map(r => {
    const tr = el("tr");
    for (const v of ["Day "+r.day, String(r.count), ...["astro_mae","last_close_mae","drift_mae"].map(k =>
      r[k] == null ? "—" : format(r[k], 2)), outcomeText[r.vs_last_close], outcomeText[r.vs_drift]]) tr.append(el("td",v));
    return tr;
  }));
}
function priorButton() {
  const keys = Object.keys(review.issues).filter(k => k !== currentIssue && review.issues[k].sessions.some(s=>s.settled));
  keys.sort((a,b) => Number(review.issues[b].live)-Number(review.issues[a].live) || b.localeCompare(a));
  const key = keys[0], btn = $("#priorIssue");
  btn.hidden = !key;
  if (key) {
    btn.textContent = (review.issues[key].live ? "Review settled issue" : "Inspect replay") + " · " + dateText(key.slice(0,10));
    btn.onclick = () => { $("#issue").value = key; loadIssue(key); $("#forecast").scrollIntoView(); };
  }
}
function drawPath(data, container, active = -1, choose) {
  const narrow = window.matchMedia("(max-width: 550px)").matches;
  const w = narrow ? 430 : 690, h = narrow ? 245 : 205;
  const left = narrow ? 63 : 66, right = w - 32, top = 20, bottom = h - 34;
  const values = data.map(p => p.close).concat(data.map(actualFor).filter(Number.isFinite));
  const min = Math.min(...values), max = Math.max(...values), range = Math.max(max - min, max * .0004, 1);
  const step = Math.max(1, Math.ceil(range / 3 / 5) * 5);
  let low = Math.floor((min - .08 * range) / step) * step;
  let high = Math.ceil((max + .08 * range) / step) * step;
  if (high <= low) high = low + step;
  const x = i => data.length === 1 ? (left + right) / 2 : left + i * (right-left)/(data.length-1);
  const y = price => bottom - (price-low)/(high-low) * (bottom-top);
  const chart = svg("svg", {viewBox: `0 0 ${w} ${h}`, role:"img", "aria-label":"Published forecasts in green and settled NIFTY closes in amber. Missing closes have no markers."});
  const fillId = container.id + "-area";
  const defs = svg("defs", {}), gradient = svg("linearGradient", {id:fillId, x1:"0", x2:"0", y1:"0", y2:"1"});
  gradient.append(svg("stop",{offset:"0%","stop-color":"#b6ed83","stop-opacity":".22"}),svg("stop",{offset:"100%","stop-color":"#b6ed83","stop-opacity":".01"}));
  defs.append(gradient); chart.append(defs);
  for (let v = low; v <= high + .001; v += step) {
    chart.append(svg("line",{x1:left,x2:right,y1:y(v),y2:y(v),stroke:"#5b7e70","stroke-opacity":".5","stroke-dasharray":"3 5"}));
    linkText(chart,left-9,y(v)+4,format(v,0),"end");
  }
  const points = data.map((p,i) => [x(i), y(p.close)]);
  const line = points.map(([a,b],i) => (i ? "L" : "M") + a + "," + b).join(" ");
  chart.append(svg("path",{d:line + ` L${x(data.length-1)},${bottom} L${x(0)},${bottom} Z`,fill:"url(#"+fillId+")"}));
  chart.append(svg("path",{d:line, fill:"none",stroke:"#c5f18e","stroke-width":3,"stroke-linejoin":"round"}));
  let actualPath = "", connected = false;
  data.forEach((p,i) => {
    const actual = actualFor(p);
    if (!Number.isFinite(actual)) {connected = false; return;}
    actualPath += (connected ? " L" : " M") + x(i) + "," + y(actual);
    connected = true;
  });
  if (actualPath) chart.append(svg("path",{d:actualPath.trim(),fill:"none",stroke:"#ffc585","stroke-width":3,"stroke-dasharray":"7 4","data-series":"actual"}));
  data.forEach((p,i) => {
    const actual = actualFor(p);
    if (Number.isFinite(actual)) {
      const point = svg("rect",{x:x(i)-4,y:y(actual)-4,width:8,height:8,fill:"#ffc585","data-actual-point":p.date});
      point.append(svg("title",{},dateText(p.date)+" · actual "+format(actual)));chart.append(point);
    }
    if (i===active) chart.append(svg("circle",{cx:x(i),cy:y(p.close),r:10,fill:"#c5f18e","fill-opacity":".22"}));
    const dot = svg("circle",{cx:x(i),cy:y(p.close),r:i===active?5:3.8,fill:"#c5f18e",stroke:"#254b3b","stroke-width":1});
    dot.append(svg("title",{},dateText(p.date) + " · " + format(p.close)));chart.append(dot);
    linkText(chart,x(i),h-8,dateText(p.date,{day:"numeric",month:"short"}));
    const hit = svg("circle",{cx:x(i),cy:y(p.close),r:16,fill:"transparent",cursor:"pointer"});
    if (choose) {hit.addEventListener("click",()=>choose(i));chart.append(hit);}
  });
  container.replaceChildren(chart);
}
function selectDay(i) {
  selected = i;
  const p = report.forecast[i];
  $("#selectedPrice").textContent = format(p.close);
  $("#selectedDate").textContent = dateText(p.date, {weekday:"long",day:"numeric",month:"long"}) + " · Day " + p.day;
  const actual = actualFor(p);
  $("#pointActual").textContent = Number.isFinite(actual) ? "Actual " + format(actual) + " · Absolute error " + format(Math.abs(p.close-actual)) : "";
  [...$("#sessions").children].forEach((r,n)=>r.setAttribute("aria-pressed",String(n===i)));
  drawPath(report.forecast, $("#pathChart"), selected, selectDay);
}
function showSessions() {
  const rows = report.forecast.map((p,i)=>{
    const row=el("button",undefined,"row");row.type="button";
    const label=el("span",undefined,"daylabel");
    label.append(el("b",dateText(p.date,{weekday:"long"})),el("small",dateText(p.date,{day:"numeric",month:"short"})));
    const quote = el("span",format(p.close),"quote");
    const actual = actualFor(p);
    const marker = review.issues[currentIssue]?.sessions.find(r=>r.date===p.date);
    let detail = "Awaiting close";
    if (Number.isFinite(actual)) detail = "Actual " + format(actual);
    else if (marker?.settled || hasClosed(p.date)) detail = privateCloses ? "No close in file" : "Awaiting published close";
    quote.append(el("small",detail));
    if (marker?.vs_last_close) label.append(el("small", "Last close: "+outcomeText[marker.vs_last_close]+" · Drift: "+outcomeText[marker.vs_drift],"rownote"));
    row.append(el("span","D"+p.day,"lead"),label,quote);
    row.addEventListener("click",()=>selectDay(i));return row;
  });
  $("#sessions").replaceChildren(...rows);selectDay(Math.min(selected, rows.length-1));
  const matches=report.forecast.filter(r=>Number.isFinite(actualFor(r)));
  const issued=review.issues[currentIssue];
  const settled=issued?.settled_count || 0;
  $("#issueProgress").textContent = settled + "/" + rows.length + " settled in the published review." +
    (issued?.astro_mae != null ? " Published astro MAE " + format(issued.astro_mae) + " points." : "") +
    (privateCloses && matches.length ? " Private CSV: " + matches.length + " matched; astro MAE " +
      format(matches.reduce((v,r)=>v+Math.abs(r.close-actualFor(r)),0)/matches.length) + " points." : "");
}
function interval(row) {
  const chart=svg("svg",{viewBox:"0 0 360 38",role:"img","aria-label":`Paired gain ${row.gain.toFixed(3)}. 95 percent interval ${row.low.toFixed(3)} to ${row.high.toFixed(3)} points.`});
  const lo=Math.min(0,row.low), hi=Math.max(0,row.high), span=hi-lo || 1;
  const x=v=>14+330*(v-lo)/span;
  chart.append(svg("line",{x1:14,x2:344,y1:20,y2:20,stroke:"#e3e9df","stroke-width":3}),
    svg("line",{x1:x(0),x2:x(0),y1:5,y2:35,stroke:"#53675a","stroke-dasharray":"3 2"}),
    svg("line",{x1:x(row.low),x2:x(row.high),y1:20,y2:20,stroke:"#589361","stroke-width":3}),
    svg("circle",{cx:x(row.gain),cy:20,r:5.5,fill:"#15573e"}));return chart;
}
function renderWeek() {
  if (!reviewReport) return;
  const r = review.issues[reviewIssue], data = reviewReport.forecast;
  const title = reviewIssue.endsWith("-next-week") ? "Weekly forecast review" : r.live ? "Live forecast review" : "Retrospective replay";
  $("#weekTitle").textContent = title + " · " + dateText(reviewReport.as_of);
  $("#weekNote").textContent = r.settled_count + " of " + data.length + " settled · " +
    (privateCloses ? "Private CSV overlay" : "Upstox · final 15-minute candle") +
    (r.live ? "." : ". This replay is excluded from live scores.");
  drawPath(data, $("#weekChart"));
  $("#weekRows").replaceChildren(...data.map(p=>{
    const a=actualFor(p), settled=Number.isFinite(a), tr=el("tr");
    [dateText(p.date,{day:"numeric",month:"short"}),format(p.close),settled?format(a):"—",
     settled?format(Math.abs(p.close-a)):"—"].forEach(v=>tr.append(el("td",v)));
    return tr;
  }));
  $("#weekReview").hidden=false;
}
function evidence() {
  const data=report.history_test.filter(r=>r.comparison===comparison);
  $("#testCaption").textContent = comparison==="12 vs 15 years" ?
    "Training in 2012–23 versus 2009–23, scored on identical 2024–25 targets." :
    "The original 2015–23 training set versus the same set with 2012–14 added. Both use the 2024–25 holdout.";
  $("#historyCards").replaceChildren(...data.map(row=>{
    const card=el("article",undefined,"e-card"), head=el("div",undefined,"headline");
    head.append(el("h3","Day "+row.day),el("span",row.origins+" paired origins","sample"));
    const values=el("div",undefined,"values");
    for (const [label,mae] of [["From "+row.short_start,row.short_mae],["From "+row.long_start,row.long_mae]]) {
      const group=el("div");group.append(el("small",label+" · MAE"),el("strong",format(mae,3))); values.append(group);
    }
    const gain=el("div",undefined,"ci");gain.append(interval(row),el("small",`Gain ${format(row.gain,3)} · 95% interval [${format(row.low,3)}, ${format(row.high,3)}]`,"sample"));
    card.append(head,values,gain);return card;
  }));
}
function benchmarks() {
  const rows=report[$("#period").value];
  const columns=Object.keys(rows[0]);
  const head=el("thead"), labels=el("tr"), body=el("tbody");
  for (const col of columns) {const c=el("th",col);c.scope="col";labels.append(c);}head.append(labels);
  for(const r of rows){const tr=el("tr");for(const k of columns)tr.append(el("td",k==="Day"||k==="Origins"?r[k]:format(r[k])));body.append(tr);}
  $("#baselines").replaceChildren(head,body);
}
async function getJSON(url) {
  const response=await fetch(url,{cache:"no-cache"});if(!response.ok)throw Error("Could not load "+url);
  return response.json();
}
async function loadIssue(issue) {
  const request=++requestNumber;
  $("#status").textContent="Loading forecast…";
  try{
    const next=await getJSON("reports/"+encodeURIComponent(issue)+".json");
    if(request!==requestNumber)return;
    report=next;currentIssue=issue;selected=0;showSessions();priorButton();evidence();benchmarks();$("#forecastArea").hidden=false;$("#status").textContent=report.retrospective ? "Retrospective replay · generated "+dateText(report.generated_at.slice(0,10))+" after the target week began." : "";
    $("#training").textContent=report.training.map(r=>`Day ${r.Day} uses ${format(r.Examples,0)} completed training examples`).join(". ")+".";
  }catch(err){if(request===requestNumber){$("#forecastArea").hidden=true;$("#status").textContent="This forecast could not be loaded. Refresh to retry.";}}
}
document.querySelectorAll("[data-test]").forEach(btn=>btn.addEventListener("click",()=>{
  if(!report)return;comparison=btn.dataset.test;document.querySelectorAll("[data-test]").forEach(b=>b.setAttribute("aria-pressed",String(b===btn)));evidence();
}));
$("#period").addEventListener("change",()=>{if(report)benchmarks();});
$("#issue").addEventListener("change",e=>loadIssue(e.target.value));
window.matchMedia("(max-width:550px)").addEventListener("change",()=>{if(report)drawPath(report.forecast, $("#pathChart"), selected, selectDay);if(reviewReport)renderWeek();});
(async()=>{
  try{
    const [issues, live, quotes]=await Promise.all([getJSON("issues.json"),getJSON("live-results.json"),
      getJSON("actuals.json").catch(()=>null)]);
    if (quotes) publicCloses=new Map(Object.entries(quotes.closes).filter(([,v])=>Number.isFinite(v)&&v>0));
    $("#quoteSource").textContent = quotes ? "Actuals from Upstox · NIFTY 50 spot · 15:15–15:30 IST." :
      "Published closes are unavailable in this view. You can use your private CSV.";
    review=live;liveResults();
    if(!issues.length)throw Error("No issues");
    for(const key of issues){const option=el("option",dateText(key.slice(0,10))+" · "+(key.endsWith("-replay")?"Retrospective replay":key.endsWith("-next-week")?"Next week":"Rolling"));option.value=key;$("#issue").append(option);}
    const settledKeys=issues.filter(k=>live.issues[k]?.settled_count>0);
    // Prefer the scheduled week just reviewed, even if its closing quotes are delayed.
    const lastWeekly=issues.find(k=>k.endsWith("-next-week") && live.issues[k]?.live &&
      live.issues[k].sessions[0]?.date <= live.through);
    reviewIssue=lastWeekly || settledKeys.find(k=>live.issues[k].live) || settledKeys[0];
    const initial = new URLSearchParams(location.search).get("issue");
    const first = issues.includes(initial) ? initial : issues[0];
    $("#issue").value=first;
    await loadIssue(first);
    if (reviewIssue) {
      reviewReport=reviewIssue===currentIssue ? report : await getJSON("reports/"+encodeURIComponent(reviewIssue)+".json");
      renderWeek();
    }
  }catch(err){$("#status").textContent="Forecasts are temporarily unavailable. Refresh to retry.";}
})();

let selectionVersion = 0;
$("#privateFile").addEventListener("change",async event=>{
  const version=++selectionVersion, file=event.target.files[0];
  if (!file) return;
  try {
    const closes=readCloses(await file.text());
    if (version!==selectionVersion) return;
    privateCloses=closes;
    $("#fileStatus").textContent=file.name+" loaded in this tab · "+closes.size.toLocaleString("en-IN")+" closes.";
    $("#clearCsv").hidden=false;
  } catch (err) {
    if (version!==selectionVersion) return;
    privateCloses=null; $("#clearCsv").hidden=true; $("#fileStatus").textContent=err.message; $("#privateFile").value="";
  }
  if (report) showSessions();
  renderWeek();
});
$("#clearCsv").addEventListener("click",()=>{
  selectionVersion++; privateCloses=null; $("#privateFile").value=""; $("#clearCsv").hidden=true; $("#fileStatus").textContent="";
  if (report) showSessions();
  renderWeek();
});

const marketPlot = $("#marketPlot"), rangeStart = $("#historyStart"), rangeEnd = $("#historyEnd");
const rangeButtons = [...document.querySelectorAll("#historyRanges [data-months]")];
let priceHistory = [], inspectSession;

function drawHistory() {
  const start = rangeStart.value, end = rangeEnd.value;
  const rows = priceHistory.filter(r => start <= r.day && r.day <= end);
  const observed = rows.filter(r => r.close !== null);
  marketPlot.replaceChildren();
  inspectSession = undefined;
  if (!observed.length) {
    $("#historyQuote").textContent = "—";
    $("#historyDate").textContent = "";
    $("#historySummary").textContent = start > end ? "The start date must be on or before the end date." : "No completed closes in this date range.";
    return;
  }
  const small = window.matchMedia("(max-width: 550px)").matches;
  const w = small ? 440 : 1050, h = small ? 245 : 240;
  const left = 56, right = w-16, top = 17, bottom = h-32;
  const prices = observed.map(r => r.close);
  const min = Math.min(...prices), max = Math.max(...prices);
  const pad = Math.max(1, (max-min)*.08);
  const lo = min-pad, hi = max+pad;
  const first = rows[0].time, last = rows.at(-1).time;
  const x = r => first === last ? (left+right)/2 : left+(right-left)*(r.time-first)/(last-first);
  const y = value => bottom-(bottom-top)*(value-lo)/(hi-lo);
  const chart = svg("svg",{viewBox:`0 0 ${w} ${h}`,role:"img","aria-label":"NIFTY 50 historical session closes in index points."});
  for (let i=0; i<=3; i++) {
    const v = lo+(hi-lo)*i/3;
    chart.append(svg("line",{x1:left,x2:right,y1:y(v),y2:y(v),stroke:"#5b7e70","stroke-dasharray":"3 5"}));
    linkText(chart,left-7,y(v)+4,format(v,0),"end");
  }
  const tickCount = Math.min(small ? 3 : 6, rows.length);
  const shortRange = last-first < 100*86400000;
  for (let i=0; i<tickCount; i++) {
    const row = rows[Math.round(i*(rows.length-1)/Math.max(1,tickCount-1))];
    const label = dateText(row.day, shortRange ? {day:"numeric",month:"short"} : {month:"short",year:"2-digit"});
    linkText(chart,x(row),h-8,label,i===0?"start":i===tickCount-1?"end":"middle");
  }
  let connected = false;
  const path = [];
  for (const row of rows) {
    if (row.close === null) {connected=false;continue;}
    path.push((connected?"L":"M")+x(row).toFixed(2)+","+y(row.close).toFixed(2));
    connected=true;
  }
  chart.append(svg("path",{d:path.join(" "),fill:"none",stroke:"#c5f18e","stroke-width":1.8,"stroke-linejoin":"round","data-series":"history"}));
  const cursor = svg("line",{y1:top,y2:bottom,stroke:"#b6cebb","stroke-dasharray":"3 4"});
  const dot = svg("circle",{r:4,fill:"#ffc585"});
  chart.append(cursor,dot);
  marketPlot.append(chart);
  let index;
  function select(i) {
    index = Math.min(rows.length-1,Math.max(0,i));
    const row=rows[index];
    cursor.setAttribute("x1",x(row));
    cursor.setAttribute("x2",x(row));
    dot.setAttribute("visibility",row.close===null?"hidden":"visible");
    if (row.close!==null) {dot.setAttribute("cx",x(row));dot.setAttribute("cy",y(row.close));}
    $("#historyQuote").textContent = row.close===null?"—":format(row.close);
    $("#historyDate").textContent = dateText(row.day)+(row.close===null?" · Missing close":" · Session close");
  }
  select(rows.lastIndexOf(observed.at(-1)));
  inspectSession = step => select(index+step);
  chart.addEventListener("pointermove",event=>{
    const rect=chart.getBoundingClientRect(), target=first+(((event.clientX-rect.left)*w/rect.width-left)/(right-left))*(last-first);
    let low=0, high=rows.length-1;
    while(low<high) {const mid=Math.floor((low+high)/2);if(rows[mid].time<target) low=mid+1;else high=mid;}
    if(low>0 && target-rows[low-1].time < rows[low].time-target) low--;
    select(low);
  });
  $("#historySummary").textContent = format(observed.length,0)+" closes · "+dateText(rows[0].day)+" – "+dateText(rows.at(-1).day);
}

function setHistoryRange(months) {
  if (!priceHistory.length) return;
  const first = priceHistory[0].day, last = priceHistory.at(-1).day;
  const end = new Date(last+"T00:00:00Z");
  const from = new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()-months+1,0));
  from.setUTCDate(Math.min(end.getUTCDate(),from.getUTCDate()));
  rangeEnd.value = last;
  const start = from.toISOString().slice(0,10);
  rangeStart.value = months && start>first ? start : first;
  rangeButtons.forEach(b=>b.setAttribute("aria-pressed",String(Number(b.dataset.months)===months)));
  drawHistory();
}
marketPlot.addEventListener("keydown",event=>{
  if (inspectSession && ["ArrowLeft","ArrowRight"].includes(event.key)) {
    event.preventDefault();inspectSession(event.key==="ArrowLeft"?-1:1);
  }
});
rangeButtons.forEach(b=>b.addEventListener("click",()=>setHistoryRange(Number(b.dataset.months))));
for (const input of [rangeStart,rangeEnd]) input.addEventListener("change",()=>{
  rangeButtons.forEach(b=>b.setAttribute("aria-pressed","false"));drawHistory();
});
window.matchMedia("(max-width: 550px)").addEventListener("change",()=>{if(priceHistory.length)drawHistory();});
getJSON("history.json").then(data=>{
  if (!data.rows.length) throw Error("Empty history");
  priceHistory=data.rows.map(([day,close])=>({day,close,time:Date.parse(day+"T00:00:00Z")}));
  for (const input of [rangeStart,rangeEnd]) {input.min=priceHistory[0].day;input.max=priceHistory.at(-1).day;}
  setHistoryRange(12);
}).catch(()=>{$("#historySummary").textContent="Price history could not be loaded. Refresh to retry.";});
