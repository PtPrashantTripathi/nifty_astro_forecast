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
function drawPath() {
  const data = report.forecast;
  const narrow = window.matchMedia("(max-width: 550px)").matches;
  const w = narrow ? 430 : 690, h = narrow ? 245 : 205;
  const left = narrow ? 63 : 66, right = w - 32, top = 20, bottom = h - 34;
  const values = data.map(p => p.close);
  const min = Math.min(...values), max = Math.max(...values), range = Math.max(max - min, max * .0004, 1);
  const step = Math.max(1, Math.ceil(range / 3 / 5) * 5);
  let low = Math.floor((min - .08 * range) / step) * step;
  let high = Math.ceil((max + .08 * range) / step) * step;
  if (high <= low) high = low + step;
  const x = i => data.length === 1 ? (left + right) / 2 : left + i * (right-left)/(data.length-1);
  const y = price => bottom - (price-low)/(high-low) * (bottom-top);
  const chart = svg("svg", {viewBox: `0 0 ${w} ${h}`, role:"img", "aria-label":"Predicted NIFTY closing levels by trading date. Values are also listed alongside."});
  const defs = svg("defs", {}), gradient = svg("linearGradient", {id:"area", x1:"0", x2:"0", y1:"0", y2:"1"});
  gradient.append(svg("stop",{offset:"0%","stop-color":"#b6ed83","stop-opacity":".22"}),svg("stop",{offset:"100%","stop-color":"#b6ed83","stop-opacity":".01"}));
  defs.append(gradient); chart.append(defs);
  for (let v = low; v <= high + .001; v += step) {
    chart.append(svg("line",{x1:left,x2:right,y1:y(v),y2:y(v),stroke:"#5b7e70","stroke-opacity":".5","stroke-dasharray":"3 5"}));
    linkText(chart,left-9,y(v)+4,format(v,0),"end");
  }
  const points = data.map((p,i) => [x(i), y(p.close)]);
  const line = points.map(([a,b],i) => (i ? "L" : "M") + a + "," + b).join(" ");
  chart.append(svg("path",{d:line + ` L${x(data.length-1)},${bottom} L${x(0)},${bottom} Z`,fill:"url(#area)"}));
  chart.append(svg("path",{d:line, fill:"none",stroke:"#c5f18e","stroke-width":3,"stroke-linejoin":"round"}));
  data.forEach((p,i) => {
    if (i===selected) chart.append(svg("circle",{cx:x(i),cy:y(p.close),r:10,fill:"#c5f18e","fill-opacity":".22"}));
    const dot = svg("circle",{cx:x(i),cy:y(p.close),r:i===selected?5:3.8,fill:"#c5f18e",stroke:"#254b3b","stroke-width":1});
    dot.append(svg("title",{},dateText(p.date) + " · " + format(p.close)));chart.append(dot);
    linkText(chart,x(i),h-8,dateText(p.date,{day:"numeric",month:"short"}));
    const hit = svg("circle",{cx:x(i),cy:y(p.close),r:16,fill:"transparent",cursor:"pointer"});
    hit.addEventListener("click",()=>selectDay(i));chart.append(hit);
  });
  $("#pathChart").replaceChildren(chart);
}
function selectDay(i) {
  selected = i;
  const p = report.forecast[i];
  $("#selectedPrice").textContent = format(p.close);
  $("#selectedDate").textContent = dateText(p.date, {weekday:"long",day:"numeric",month:"long"}) + " · Day " + p.day;
  [...$("#sessions").children].forEach((r,n)=>r.setAttribute("aria-pressed",String(n===i)));
  drawPath();
}
function showSessions() {
  const rows = report.forecast.map((p,i)=>{
    const row=el("button",undefined,"row");row.type="button";
    const label=el("span",undefined,"daylabel");
    label.append(el("b",dateText(p.date,{weekday:"long"})),el("small",dateText(p.date,{day:"numeric",month:"short"})));
    row.append(el("span","D"+p.day,"lead"),label,el("span",format(p.close),"quote"));
    row.addEventListener("click",()=>selectDay(i));return row;
  });
  $("#sessions").replaceChildren(...rows);selectDay(0);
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
    report=next;showSessions();evidence();benchmarks();$("#forecastArea").hidden=false;$("#status").textContent=report.retrospective ? "Retrospective replay · generated "+dateText(report.generated_at.slice(0,10))+" after the target week began." : "";
    $("#training").textContent=report.training.map(r=>`Day ${r.Day} uses ${format(r.Examples,0)} completed training examples`).join(". ")+".";
  }catch(err){if(request===requestNumber){$("#forecastArea").hidden=true;$("#status").textContent="This forecast could not be loaded. Refresh to retry.";}}
}
document.querySelectorAll("[data-test]").forEach(btn=>btn.addEventListener("click",()=>{
  if(!report)return;comparison=btn.dataset.test;document.querySelectorAll("[data-test]").forEach(b=>b.setAttribute("aria-pressed",String(b===btn)));evidence();
}));
$("#period").addEventListener("change",()=>{if(report)benchmarks();});
$("#issue").addEventListener("change",e=>loadIssue(e.target.value));
window.matchMedia("(max-width:550px)").addEventListener("change",()=>{if(report)drawPath();});
(async()=>{
  try{
    const issues=await getJSON("issues.json");
    if(!issues.length)throw Error("No issues");
    for(const key of issues){const option=el("option",dateText(key.slice(0,10))+" · "+(key.endsWith("-replay")?"Retrospective replay":key.endsWith("-next-week")?"Next week":"Rolling"));option.value=key;$("#issue").append(option);}
    await loadIssue(issues[0]);
  }catch(err){$("#status").textContent="Forecasts are temporarily unavailable. Refresh to retry.";}
})();
