/* Trading Journal – single file app (localStorage) */

const LS_KEY = "tj_v1";
const state = loadState();

const $ = (sel, root=document) => root.querySelector(sel);
const $$ = (sel, root=document) => Array.from(root.querySelectorAll(sel));

/* ---------- Utils ---------- */
function fmtEUR(n){
  const v = Number(n || 0);
  return v.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
}
function fmtDateTime(ts){
  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2,"0");
  const mm = String(d.getMonth()+1).padStart(2,"0");
  const yy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2,"0");
  const mi = String(d.getMinutes()).padStart(2,"0");
  return `${dd}/${mm}/${yy}, ${hh}:${mi}`;
}
function clamp(n, a, b){ return Math.max(a, Math.min(b, n)); }
function uid(){ return Math.random().toString(16).slice(2) + Date.now().toString(16); }
function byTsAsc(a,b){ return a.ts - b.ts; }

function saveState(){
  localStorage.setItem(LS_KEY, JSON.stringify(state));
  renderAll();
}
function loadState(){
  try{
    const raw = localStorage.getItem(LS_KEY);
    if(raw){
      const parsed = JSON.parse(raw);
      // normalize
      return {
        trades: Array.isArray(parsed.trades) ? parsed.trades : [],
        setups: Array.isArray(parsed.setups) ? parsed.setups : [],
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        ui: parsed.ui || {}
      };
    }
  }catch(e){}
  return { trades: [], setups: [], notes: [], ui: {} };
}

/* ---------- UI Routing ---------- */
const pages = ["dashboard","trades","playbook","report","settings"];
let currentPage = "dashboard";

function setPage(p){
  currentPage = p;
  $$(".page").forEach(el => el.style.display = (el.dataset.page===p) ? "block" : "none");
  $$(".nav-item").forEach(btn => btn.classList.toggle("active", btn.dataset.nav===p));

  // FAB behavior per page
  const fab = $("#fab");
  if(p==="trades") fab.classList.remove("hidden");
  else if(p==="dashboard") fab.classList.remove("hidden");
  else if(p==="playbook") fab.classList.remove("hidden");
  else fab.classList.remove("hidden");

  // top add button same as fab
}

function wireNav(){
  $$(".nav-item").forEach(btn=>{
    btn.addEventListener("click", ()=> setPage(btn.dataset.nav));
  });
}

/* ---------- Calendar / Month ---------- */
let viewMonth = new Date();
viewMonth.setDate(1);
let selectedDay = new Date();

function monthName(d){
  return d.toLocaleDateString("it-IT", { month:"long", year:"numeric" })
    .replace(/^\w/, c => c.toUpperCase());
}

function getMonthRange(d){
  const start = new Date(d.getFullYear(), d.getMonth(), 1);
  const end = new Date(d.getFullYear(), d.getMonth()+1, 0);
  return { start, end };
}
function sameDay(a,b){
  return a.getFullYear()===b.getFullYear() && a.getMonth()===b.getMonth() && a.getDate()===b.getDate();
}
function dayKey(d){
  const y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,"0"), dd=String(d.getDate()).padStart(2,"0");
  return `${y}-${m}-${dd}`;
}
function tradesByDayMap(monthDate){
  const {start,end} = getMonthRange(monthDate);
  const map = new Map(); // dayKey -> {pl, trades}
  state.trades.forEach(t=>{
    const d = new Date(t.ts);
    if(d>=start && d<=end){
      const k = dayKey(d);
      if(!map.has(k)) map.set(k, {pl:0, trades:0});
      const obj = map.get(k);
      obj.pl += Number(t.pl || 0);
      obj.trades += 1;
    }
  });
  return map;
}
function renderCalendar(){
  $("#monthLabel").textContent = monthName(viewMonth);
  $("#monthLabel2").textContent = monthName(viewMonth);

  const cal = $("#calendar");
  cal.innerHTML = "";

  const {start,end} = getMonthRange(viewMonth);
  const firstDow = (start.getDay()+6)%7; // Mon=0
  const daysInMonth = end.getDate();

  // build 6 weeks grid (42 cells)
  const totalCells = 42;
  const map = tradesByDayMap(viewMonth);

  for(let i=0;i<totalCells;i++){
    const cell = document.createElement("button");
    cell.className = "cal-day";
    cell.type = "button";

    const dayNum = i - firstDow + 1;
    if(dayNum < 1 || dayNum > daysInMonth){
      cell.classList.add("muted");
      cell.textContent = "";
      cell.disabled = true;
    }else{
      cell.textContent = String(dayNum);
      const d = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), dayNum);

      if(sameDay(d, selectedDay)) cell.classList.add("active");

      cell.addEventListener("click", ()=>{
        selectedDay = d;
        renderCalendar();
        renderDayStats();
      });

      // slight hint based on PL
      const k = dayKey(d);
      const rec = map.get(k);
      if(rec){
        if(rec.pl>0) cell.style.boxShadow = "inset 0 0 0 2px rgba(25,211,125,.28)";
        else if(rec.pl<0) cell.style.boxShadow = "inset 0 0 0 2px rgba(255,77,109,.28)";
      }
    }
    cal.appendChild(cell);
  }
}

function renderDayStats(){
  const key = dayKey(selectedDay);
  const map = tradesByDayMap(viewMonth);
  const rec = map.get(key) || {pl:0,trades:0};
  $("#dayTrades").textContent = String(rec.trades);
  $("#dayPL").textContent = fmtEUR(rec.pl);
}

/* ---------- Heatmap + weekly ---------- */
function weekOfMonth(d){
  // week index starting 1
  const first = new Date(d.getFullYear(), d.getMonth(), 1);
  const offset = (first.getDay()+6)%7;
  return Math.floor((d.getDate()+offset-1)/7) + 1;
}

function renderHeatmap(){
  const hm = $("#heatmap");
  hm.innerHTML = "";

  const map = tradesByDayMap(viewMonth);
  const {start,end} = getMonthRange(viewMonth);
  const daysInMonth = end.getDate();
  const firstDow = (start.getDay()+6)%7;

  const weeks = 6;

  // Left column W1..W6
  for(let w=1; w<=weeks; w++){
    const label = document.createElement("div");
    label.className = "hm-week";
    label.textContent = `W${w}`;
    hm.appendChild(label);

    for(let dow=0; dow<7; dow++){
      const idx = (w-1)*7 + dow;
      const dayNum = idx - firstDow + 1;

      const cell = document.createElement("div");
      cell.className = "hm-cell";

      if(dayNum < 1 || dayNum > daysInMonth){
        cell.style.opacity = ".18";
        cell.textContent = "";
      }else{
        const d = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), dayNum);
        const rec = map.get(dayKey(d)) || {pl:0,trades:0};
        cell.textContent = String(dayNum);

        if(rec.trades===0){
          cell.classList.add("zero");
        }else if(rec.pl>0){
          cell.classList.add("pos");
          // intensity: more profit -> darker
          const intensity = clamp(Math.abs(rec.pl) / 200, 0.12, 0.35);
          cell.style.background = `rgba(25,211,125,${intensity})`;
          cell.style.borderColor = `rgba(25,211,125,${intensity+0.10})`;
        }else if(rec.pl<0){
          cell.classList.add("neg");
          const intensity = clamp(Math.abs(rec.pl) / 200, 0.12, 0.35);
          cell.style.background = `rgba(255,77,109,${intensity})`;
          cell.style.borderColor = `rgba(255,77,109,${intensity+0.10})`;
        }else{
          cell.classList.add("zero");
        }
      }

      hm.appendChild(cell);
    }
  }
}

function renderWeekly(){
  const grid = $("#weeklyGrid");
  grid.innerHTML = "";

  const {start,end} = getMonthRange(viewMonth);
  const weeks = new Map(); // w -> {pl, daysActive}
  for(let w=1; w<=6; w++) weeks.set(w,{pl:0,daysActive:0});

  const dayPL = new Map(); // dayKey -> pl
  state.trades.forEach(t=>{
    const d = new Date(t.ts);
    if(d>=start && d<=end){
      const k = dayKey(d);
      dayPL.set(k, (dayPL.get(k)||0) + Number(t.pl||0));
    }
  });

  for(let day=1; day<=end.getDate(); day++){
    const d = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), day);
    const w = weekOfMonth(d);
    const k = dayKey(d);
    const pl = dayPL.get(k);
    if(pl != null){
      const obj = weeks.get(w);
      obj.pl += pl;
      obj.daysActive += 1;
    }
  }

  for(let w=1; w<=6; w++){
    const wobj = weeks.get(w);
    const card = document.createElement("div");
    card.className = "week-card";
    card.innerHTML = `
      <div class="week-title">WEEK ${w}</div>
      <div class="week-value">${fmtEUR(wobj.pl)} <span style="color:rgba(232,236,245,.55);font-weight:800;font-size:14px"> • ${wobj.daysActive} days</span></div>
    `;
    grid.appendChild(card);
  }

  // month summary
  const monthPL = Array.from(weeks.values()).reduce((a,b)=>a+b.pl,0);
  const activeDays = Array.from(weeks.values()).reduce((a,b)=>a+b.daysActive,0);
  const avg = activeDays ? (monthPL/activeDays) : 0;

  $("#monthPL").textContent = fmtEUR(monthPL);
  $("#activeDays").textContent = String(activeDays);
  $("#avgPerDay").textContent = fmtEUR(avg);
  $("#monthSummary").textContent = `${fmtEUR(monthPL)} • ${activeDays} days`;
}

/* ---------- Charts ---------- */
let equityChart, wlChart;

function buildEquitySeries(){
  const sorted = [...state.trades].sort(byTsAsc);
  let cum = 0;
  const labels = [];
  const data = [];
  sorted.forEach(t=>{
    cum += Number(t.pl||0);
    labels.push(new Date(t.ts).toLocaleDateString("it-IT",{day:"2-digit",month:"2-digit"}));
    data.push(cum);
  });
  return {labels, data};
}

function renderCharts(){
  const eq = buildEquitySeries();
  const ctx1 = $("#equityChart").getContext("2d");

  if(equityChart) equityChart.destroy();
  equityChart = new Chart(ctx1, {
    type: "line",
    data: {
      labels: eq.labels,
      datasets: [{
        label: "Equity",
        data: eq.data,
        tension: 0.35,
        borderWidth: 3,
        pointRadius: 0,
        fill: true,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display:false }, ticks:{ color:"rgba(232,236,245,.55)" } },
        y: { grid: { color:"rgba(255,255,255,.08)" }, ticks:{ color:"rgba(232,236,245,.55)" } }
      }
    }
  });

  // win/loss
  const wins = state.trades.filter(t=>t.result==="win").length;
  const loss = state.trades.filter(t=>t.result==="loss").length;
  const be = state.trades.filter(t=>t.result==="be").length;

  const ctx2 = $("#wlChart").getContext("2d");
  if(wlChart) wlChart.destroy();
  wlChart = new Chart(ctx2,{
    type:"doughnut",
    data:{
      labels:["Vincite","Perdite","Breakeven"],
      datasets:[{
        data:[wins,loss,be],
        borderWidth: 0
      }]
    },
    options:{
      responsive:true,
      maintainAspectRatio:false,
      plugins:{
        legend:{ display:false }
      },
      cutout:"70%"
    }
  });

  // stats
  const total = state.trades.length;
  const winRate = total ? Math.round((wins/total)*100) : 0;
  $("#winRate").textContent = `${winRate}%`;
  $("#totalTrades").textContent = String(total);
}

/* ---------- Trades list ---------- */
function renderTrades(){
  $("#tradeCount").textContent = String(state.trades.length);
  $("#sTrades").textContent = String(state.trades.length);

  const q = ($("#tradeSearch").value || "").trim().toLowerCase();
  const list = $("#tradeList");
  list.innerHTML = "";

  const filtered = state.trades
    .slice()
    .sort((a,b)=>b.ts-a.ts)
    .filter(t=>{
      if(!q) return true;
      const blob = `${t.symbol} ${t.session} ${t.account} ${(t.tags||[]).join(" ")} ${t.note||""}`.toLowerCase();
      return blob.includes(q);
    });

  $("#tradeCount").textContent = String(filtered.length);

  $("#tradesEmpty").style.display = filtered.length ? "none" : "block";

  filtered.forEach(t=>{
    const el = document.createElement("div");
    el.className = "trade-item";
    const pl = Number(t.pl||0);
    const plClass = pl>0 ? "pos" : pl<0 ? "neg" : "zero";
    const dir = t.direction || "Buy";
    const resLabel = t.result==="win" ? "Vincita" : t.result==="loss" ? "Perdita" : "Breakeven";

    el.innerHTML = `
      <div class="trade-top">
        <div>
          <div class="trade-sym">${t.symbol || "—"} <span style="opacity:.6;font-weight:800">• ${dir}</span></div>
          <div class="trade-meta">${fmtDateTime(t.ts)} • ${t.session || "—"} • ${t.account || "—"}</div>
        </div>
        <div class="trade-pl ${plClass}">${fmtEUR(pl)}</div>
      </div>

      <div class="badges">
        <span class="badge">${resLabel}</span>
        <span class="badge">Rischio ${Number(t.riskPct||0).toFixed(1)}%</span>
        ${(t.tags||[]).slice(0,4).map(x=>`<span class="badge">${escapeHtml(x)}</span>`).join("")}
      </div>

      <div style="display:flex; gap:10px; margin-top:10px;">
        <button class="btn" data-edit="${t.id}">Modifica</button>
        <button class="btn danger" data-del="${t.id}">Elimina</button>
      </div>
    `;
    list.appendChild(el);
  });

  // actions
  $$("[data-del]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const id = btn.getAttribute("data-del");
      confirmModal("Eliminare questa operazione?", "Questa azione non può essere annullata.", ()=>{
        state.trades = state.trades.filter(t=>t.id!==id);
        saveState();
      });
    });
  });
  $$("[data-edit]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const id = btn.getAttribute("data-edit");
      const t = state.trades.find(x=>x.id===id);
      if(t) openTradeModal(t);
    });
  });
}

/* ---------- Setups ---------- */
function renderSetups(){
  $("#sSetups").textContent = String(state.setups.length);
  const empty = $("#setupsEmpty");
  const list = $("#setupList");
  list.innerHTML = "";

  empty.style.display = state.setups.length ? "none" : "block";

  state.setups.slice().sort((a,b)=>b.created-a.created).forEach(s=>{
    const el = document.createElement("div");
    el.className = "setup-item";
    el.innerHTML = `
      <div class="trade-top">
        <div>
          <div class="trade-sym">${escapeHtml(s.name)}</div>
          <div class="trade-meta">${escapeHtml(s.desc || "")}</div>
        </div>
      </div>
      ${(s.rules||[]).length ? `<div class="badges">${s.rules.slice(0,6).map(r=>`<span class="badge">${escapeHtml(r)}</span>`).join("")}</div>` : ""}
      <div style="display:flex; gap:10px; margin-top:10px;">
        <button class="btn" data-edit-setup="${s.id}">Modifica</button>
        <button class="btn danger" data-del-setup="${s.id}">Elimina</button>
      </div>
    `;
    list.appendChild(el);
  });

  $$("[data-del-setup]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const id = btn.getAttribute("data-del-setup");
      confirmModal("Eliminare questo setup?", "Questa azione non può essere annullata.", ()=>{
        state.setups = state.setups.filter(s=>s.id!==id);
        saveState();
      });
    });
  });
  $$("[data-edit-setup]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const id = btn.getAttribute("data-edit-setup");
      const s = state.setups.find(x=>x.id===id);
      if(s) openSetupModal(s);
    });
  });
}

/* ---------- Report ---------- */
let reportMode = "symbol";
function renderReport(){
  const has = state.trades.length > 0;
  $("#reportEmpty").style.display = has ? "none" : "block";
  $("#reportBody").classList.toggle("hidden", !has);

  if(!has) return;

  const buckets = new Map();
  const add = (k, pl) => buckets.set(k, (buckets.get(k)||0) + pl);

  state.trades.forEach(t=>{
    const pl = Number(t.pl||0);
    if(reportMode==="symbol") add(t.symbol||"—", pl);
    if(reportMode==="session") add(t.session||"—", pl);
    if(reportMode==="day") add(new Date(t.ts).toLocaleDateString("it-IT",{weekday:"long"}), pl);
    if(reportMode==="tag") (t.tags||[]).forEach(tag=>add(tag, pl));
    if(reportMode==="setup") add(t.setup||"—", pl);
    if(reportMode==="errors") (t.errors||[]).forEach(er=>add(er, pl));
  });

  const grid = $("#reportGrid");
  grid.innerHTML = "";

  Array.from(buckets.entries())
    .sort((a,b)=>Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 30)
    .forEach(([k,v])=>{
      const el = document.createElement("div");
      el.className = "report-card";
      el.innerHTML = `
        <div class="report-k">${escapeHtml(k || "—")}</div>
        <div class="report-v" style="color:${v>0?'var(--green)':v<0?'var(--red)':'rgba(232,236,245,.92)'}">${fmtEUR(v)}</div>
      `;
      grid.appendChild(el);
    });
}

/* ---------- Settings counts ---------- */
function renderSettingsCounts(){
  $("#sTrades").textContent = String(state.trades.length);
  $("#sSetups").textContent = String(state.setups.length);
  $("#sNotes").textContent = String(state.notes.length);
}

/* ---------- Modals (FIX: overlay scuro + blocco scroll + no trasparenza) ---------- */
function openModal(html){
  const root = $("#modalRoot");
  root.innerHTML = `
    <div class="modal-overlay" id="overlay">
      <div class="modal" role="dialog" aria-modal="true">
        ${html}
      </div>
    </div>
  `;
  root.classList.remove("hidden");
  document.body.classList.add("modal-open"); // IMPORTANT FIX
  const overlay = $("#overlay");
  overlay.addEventListener("click", (e)=>{
    if(e.target === overlay) closeModal();
  });
}
function closeModal(){
  $("#modalRoot").classList.add("hidden");
  $("#modalRoot").innerHTML = "";
  document.body.classList.remove("modal-open"); // IMPORTANT FIX
}

function confirmModal(title, msg, onYes){
  openModal(`
    <div class="modal-header">
      <div class="modal-title">${escapeHtml(title)}</div>
      <button class="close-btn" id="closeModal">✕</button>
    </div>
    <div style="color:rgba(232,236,245,.70); margin-bottom: 12px;">${escapeHtml(msg)}</div>
    <div class="modal-actions">
      <button class="btn" id="noBtn">Annulla</button>
      <button class="btn danger" id="yesBtn">Elimina</button>
    </div>
  `);
  $("#closeModal").onclick = closeModal;
  $("#noBtn").onclick = closeModal;
  $("#yesBtn").onclick = ()=>{
    closeModal();
    onYes();
  };
}

/* ---------- Trade modal ---------- */
function openTradeModal(existing=null){
  const isEdit = !!existing;
  const now = new Date();
  const defaultTs = existing?.ts ?? now.getTime();

  openModal(`
    <div class="modal-header">
      <div class="modal-title">${isEdit ? "Modifica Operazione" : "Nuova Operazione"}</div>
      <button class="close-btn" id="closeModal">✕</button>
    </div>

    <div class="form-grid">
      <div class="field">
        <label>DATA *</label>
        <input id="tDate" type="datetime-local" required>
      </div>

      <div class="field">
        <label>SIMBOLO *</label>
        <input id="tSymbol" type="text" placeholder="es. EURUSD" required>
      </div>

      <div class="field">
        <label>DIREZIONE</label>
        <select id="tDir">
          <option>Buy</option>
          <option>Sell</option>
        </select>
      </div>

      <div class="field">
        <label>RISULTATO</label>
        <select id="tResult">
          <option value="win">Vincita</option>
          <option value="loss">Perdita</option>
          <option value="be">Breakeven</option>
        </select>
      </div>

      <div class="field">
        <label>PREZZO ENTRATA</label>
        <input id="tEntry" type="number" step="0.00001" placeholder="1.0850">
      </div>

      <div class="field">
        <label>PREZZO USCITA</label>
        <input id="tExit" type="number" step="0.00001" placeholder="1.0900">
      </div>

      <div class="field">
        <label>STOP LOSS</label>
        <input id="tSL" type="number" step="0.00001" placeholder="1.0820">
      </div>

      <div class="field">
        <label>TAKE PROFIT</label>
        <input id="tTP" type="number" step="0.00001" placeholder="1.0920">
      </div>

      <div class="field">
        <label>LOTTO / SIZE</label>
        <input id="tLot" type="number" step="0.01" placeholder="0.10">
      </div>

      <div class="field">
        <label>RISCHIO %</label>
        <input id="tRisk" type="number" step="0.1" placeholder="1.0">
      </div>

      <div class="field">
        <label>P&L * (€)</label>
        <input id="tPL" type="number" step="0.01" placeholder="50.00" required>
      </div>

      <div class="field">
        <label>SESSIONE</label>
        <select id="tSession">
          <option>Londra</option>
          <option>New York</option>
          <option>Asia</option>
          <option>Altro</option>
        </select>
      </div>

      <div class="field">
        <label>ACCOUNT</label>
        <select id="tAccount">
          <option>Personale</option>
          <option>Prop Firm</option>
          <option>Demo</option>
        </select>
      </div>

      <div class="field">
        <label>SETUP</label>
        <select id="tSetup">
          <option value="">—</option>
          ${state.setups.map(s=>`<option value="${escapeAttr(s.name)}">${escapeHtml(s.name)}</option>`).join("")}
        </select>
      </div>

      <div class="field" style="grid-column: 1 / -1;">
        <label>TAG (separati da virgola)</label>
        <input id="tTags" type="text" placeholder="es. setup:breakout, mistake:fomo">
      </div>

      <div class="field" style="grid-column: 1 / -1;">
        <label>NOTE</label>
        <textarea id="tNote" placeholder="Descrivi il trade..."></textarea>
      </div>
    </div>

    <div class="modal-actions">
      <button class="btn" id="cancelBtn">Annulla</button>
      <button class="btn primary" id="saveBtn">${isEdit ? "Salva" : "Salva"}</button>
    </div>
  `);

  $("#closeModal").onclick = closeModal;
  $("#cancelBtn").onclick = closeModal;

  // prefill
  $("#tDate").value = toLocalDatetimeInput(defaultTs);
  $("#tSymbol").value = existing?.symbol ?? "";
  $("#tDir").value = existing?.direction ?? "Buy";
  $("#tResult").value = existing?.result ?? "win";
  $("#tEntry").value = existing?.entry ?? "";
  $("#tExit").value = existing?.exit ?? "";
  $("#tSL").value = existing?.sl ?? "";
  $("#tTP").value = existing?.tp ?? "";
  $("#tLot").value = existing?.lot ?? "";
  $("#tRisk").value = existing?.riskPct ?? "1.0";
  $("#tPL").value = existing?.pl ?? "";
  $("#tSession").value = existing?.session ?? "Londra";
  $("#tAccount").value = existing?.account ?? "Personale";
  $("#tSetup").value = existing?.setup ?? "";
  $("#tTags").value = (existing?.tags || []).join(", ");
  $("#tNote").value = existing?.note ?? "";

  $("#saveBtn").onclick = ()=>{
    const symbol = ($("#tSymbol").value||"").trim().toUpperCase();
    const pl = Number($("#tPL").value);
    const ts = fromLocalDatetimeInput($("#tDate").value);

    if(!symbol || !Number.isFinite(pl) || !ts){
      alert("Compila almeno: Data, Simbolo, P&L");
      return;
    }

    const tags = ($("#tTags").value||"")
      .split(",")
      .map(s=>s.trim())
      .filter(Boolean);

    const obj = {
      id: existing?.id ?? uid(),
      ts,
      symbol,
      direction: $("#tDir").value,
      result: $("#tResult").value,
      entry: $("#tEntry").value,
      exit: $("#tExit").value,
      sl: $("#tSL").value,
      tp: $("#tTP").value,
      lot: $("#tLot").value,
      riskPct: Number($("#tRisk").value || 0),
      pl,
      session: $("#tSession").value,
      account: $("#tAccount").value,
      setup: $("#tSetup").value || "",
      tags,
      errors: deriveErrors(tags),
      note: $("#tNote").value || ""
    };

    if(existing){
      state.trades = state.trades.map(t=>t.id===existing.id ? obj : t);
    }else{
      state.trades.push(obj);
    }

    closeModal();
    saveState();
    setPage("trades");
  };
}

function deriveErrors(tags){
  return tags
    .filter(t=>t.toLowerCase().startsWith("mistake:"))
    .map(t=>t.split(":")[1] || "—")
    .filter(Boolean);
}

/* ---------- Setup modal ---------- */
function openSetupModal(existing=null){
  const isEdit = !!existing;

  openModal(`
    <div class="modal-header">
      <div class="modal-title">${isEdit ? "Modifica Setup" : "Nuovo Setup"}</div>
      <button class="close-btn" id="closeModal">✕</button>
    </div>

    <div class="field">
      <label>NOME *</label>
      <input id="sName" type="text" placeholder="es. Liquidity Sweep">
    </div>

    <div class="field">
      <label>DESCRIZIONE</label>
      <textarea id="sDesc" placeholder="Descrivi il setup..."></textarea>
    </div>

    <div class="field">
      <label>REGOLE / CHECKLIST (una per riga)</label>
      <textarea id="sRules" placeholder="Esempio:&#10;- Direzione HTF&#10;- Sweep + displacement&#10;- Entry su retest"></textarea>
    </div>

    <div class="modal-actions">
      <button class="btn" id="cancelBtn">Annulla</button>
      <button class="btn primary" id="saveBtn">Salva</button>
    </div>
  `);

  $("#closeModal").onclick = closeModal;
  $("#cancelBtn").onclick = closeModal;

  $("#sName").value = existing?.name ?? "";
  $("#sDesc").value = existing?.desc ?? "";
  $("#sRules").value = (existing?.rules || []).map(r=>`- ${r}`).join("\n");

  $("#saveBtn").onclick = ()=>{
    const name = ($("#sName").value||"").trim();
    if(!name){
      alert("Inserisci un nome setup");
      return;
    }
    const rules = ($("#sRules").value||"")
      .split("\n")
      .map(l=>l.replace(/^-+\s*/,"").trim())
      .filter(Boolean);

    const obj = {
      id: existing?.id ?? uid(),
      name,
      desc: $("#sDesc").value || "",
      rules,
      created: existing?.created ?? Date.now()
    };

    if(existing) state.setups = state.setups.map(s=>s.id===existing.id ? obj : s);
    else state.setups.push(obj);

    closeModal();
    saveState();
    setPage("playbook");
  };
}

/* ---------- Note modal ---------- */
function openNoteModal(){
  const key = dayKey(selectedDay);
  const existing = state.notes.find(n=>n.day===key);

  openModal(`
    <div class="modal-header">
      <div class="modal-title">Nota • ${selectedDay.toLocaleDateString("it-IT")}</div>
      <button class="close-btn" id="closeModal">✕</button>
    </div>

    <div class="field">
      <label>TESTO</label>
      <textarea id="nText" placeholder="Emozioni, errori, lezioni..."></textarea>
    </div>

    <div class="modal-actions">
      <button class="btn" id="cancelBtn">Annulla</button>
      <button class="btn danger" id="delBtn">Elimina</button>
      <button class="btn primary" id="saveBtn">Salva</button>
    </div>
  `);

  $("#closeModal").onclick = closeModal;
  $("#cancelBtn").onclick = closeModal;

  $("#nText").value = existing?.text ?? "";

  $("#delBtn").onclick = ()=>{
    state.notes = state.notes.filter(n=>n.day!==key);
    closeModal();
    saveState();
  };

  $("#saveBtn").onclick = ()=>{
    const text = $("#nText").value || "";
    const idx = state.notes.findIndex(n=>n.day===key);
    const obj = { day:key, text, updated: Date.now() };
    if(idx>=0) state.notes[idx]=obj; else state.notes.push(obj);
    closeModal();
    saveState();
  };
}

/* ---------- Import / Export ---------- */
function download(filename, content, mime="application/json"){
  const blob = new Blob([content], {type:mime});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 1000);
}
function exportJSON(){
  download(`trading-journal-backup-${Date.now()}.json`, JSON.stringify(state, null, 2));
}
function exportCSV(){
  const header = ["ts","date","symbol","direction","result","pl","riskPct","session","account","setup","tags","note"];
  const rows = state.trades.slice().sort(byTsAsc).map(t=>{
    const d = fmtDateTime(t.ts);
    return [
      t.ts,
      `"${d}"`,
      `"${(t.symbol||"").replaceAll('"','""')}"`,
      `"${(t.direction||"").replaceAll('"','""')}"`,
      `"${(t.result||"").replaceAll('"','""')}"`,
      Number(t.pl||0),
      Number(t.riskPct||0),
      `"${(t.session||"").replaceAll('"','""')}"`,
      `"${(t.account||"").replaceAll('"','""')}"`,
      `"${(t.setup||"").replaceAll('"','""')}"`,
      `"${((t.tags||[]).join("|")).replaceAll('"','""')}"`,
      `"${(t.note||"").replaceAll('"','""')}"`,
    ].join(",");
  });

  download(`trades-${Date.now()}.csv`, [header.join(","), ...rows].join("\n"), "text/csv");
}

function importFile(accept, handler){
  const input = $("#fileInput");
  input.value = "";
  input.accept = accept;
  input.onchange = async ()=>{
    const f = input.files?.[0];
    if(!f) return;
    const text = await f.text();
    handler(text);
  };
  input.click();
}

function importJSON(){
  importFile(".json,application/json", (text)=>{
    try{
      const parsed = JSON.parse(text);
      if(!parsed || typeof parsed !== "object") throw new Error("Formato non valido");
      state.trades = Array.isArray(parsed.trades) ? parsed.trades : [];
      state.setups = Array.isArray(parsed.setups) ? parsed.setups : [];
      state.notes = Array.isArray(parsed.notes) ? parsed.notes : [];
      saveState();
      alert("Backup importato!");
    }catch(e){
      alert("JSON non valido");
    }
  });
}

/* CSV basic import (simple) */
function importCSV(){
  importFile(".csv,text/csv", (text)=>{
    const lines = text.split(/\r?\n/).filter(Boolean);
    if(lines.length < 2){ alert("CSV vuoto"); return; }
    const header = lines[0].split(",").map(s=>s.trim().toLowerCase());
    const idx = (name)=> header.indexOf(name);

    const iSymbol = idx("symbol");
    const iPL = idx("pl");
    const iTs = idx("ts");
    const iDate = idx("date");
    if(iSymbol<0 || iPL<0){
      alert("CSV: mancano colonne symbol e pl");
      return;
    }

    const imported = [];
    for(let i=1;i<lines.length;i++){
      const parts = splitCSVLine(lines[i]);
      const symbol = (parts[iSymbol]||"").replaceAll('"','').trim().toUpperCase();
      const pl = Number((parts[iPL]||"").replaceAll('"','').trim());
      if(!symbol || !Number.isFinite(pl)) continue;

      let ts = Date.now();
      if(iTs>=0 && parts[iTs]) ts = Number(parts[iTs]);
      else if(iDate>=0 && parts[iDate]) {
        const d = parts[iDate].replaceAll('"','').trim();
        ts = Date.parse(d) || Date.now();
      }

      imported.push({
        id: uid(),
        ts,
        symbol,
        direction: "Buy",
        result: pl>0 ? "win" : pl<0 ? "loss" : "be",
        pl,
        riskPct: 0,
        session: "Londra",
        account: "Personale",
        setup: "",
        tags: [],
        errors: [],
        note: ""
      });
    }

    if(!imported.length){
      alert("Nessuna riga importata");
      return;
    }
    state.trades.push(...imported);
    saveState();
    alert(`Importate ${imported.length} operazioni!`);
  });
}

function splitCSVLine(line){
  // small CSV parser for quotes
  const out = [];
  let cur = "";
  let inQ = false;
  for(let i=0;i<line.length;i++){
    const ch = line[i];
    if(ch === '"' && line[i+1] === '"'){ cur += '"'; i++; continue; }
    if(ch === '"'){ inQ = !inQ; continue; }
    if(ch === "," && !inQ){ out.push(cur); cur=""; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

/* ---------- Render All ---------- */
function renderAll(){
  renderCalendar();
  renderDayStats();
  renderHeatmap();
  renderWeekly();
  renderTrades();
  renderSetups();
  renderReport();
  renderSettingsCounts();
  renderCharts();
}

/* ---------- Wire events ---------- */
function wireEvents(){
  $("#prevMonthBtn").onclick = ()=>{
    viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth()-1, 1);
    // keep selected day within month
    selectedDay = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1);
    renderAll();
  };
  $("#nextMonthBtn").onclick = ()=>{
    viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth()+1, 1);
    selectedDay = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1);
    renderAll();
  };

  $("#addNoteBtn").onclick = openNoteModal;
  $("#tradeSearch").addEventListener("input", renderTrades);

  $("#newTradeBtn").onclick = ()=> openTradeModal(null);
  $("#btnAddTop").onclick = ()=> fabAction();
  $("#fab").onclick = ()=> fabAction();

  $("#newSetupBtn").onclick = ()=> openSetupModal(null);
  $("#newSetupBtn2").onclick = ()=> openSetupModal(null);

  // report tabs
  $$(".tab").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      $$(".tab").forEach(b=>b.classList.remove("active"));
      btn.classList.add("active");
      reportMode = btn.dataset.report;
      renderReport();
    });
  });

  // settings
  $("#exportJsonBtn").onclick = exportJSON;
  $("#exportCsvBtn").onclick = exportCSV;
  $("#importJsonBtn").onclick = importJSON;
  $("#importCsvBtn").onclick = importCSV;

  $("#wipeBtn").onclick = ()=>{
    confirmModal("Cancellare tutti i dati?", "Perderai operazioni, setup e note.", ()=>{
      state.trades = [];
      state.setups = [];
      state.notes = [];
      saveState();
    });
  };

  // simple search button focus
  $("#btnSearch").onclick = ()=>{
    setPage("trades");
    setTimeout(()=> $("#tradeSearch").focus(), 120);
  };
}

function fabAction(){
  if(currentPage === "playbook") openSetupModal(null);
  else if(currentPage === "settings") exportJSON();
  else openTradeModal(null); // default
}

/* ---------- Escape ---------- */
function escapeHtml(s){
  return String(s ?? "")
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#039;");
}
function escapeAttr(s){ return escapeHtml(s).replaceAll('"',"&quot;"); }

/* ---------- datetime-local helpers ---------- */
function toLocalDatetimeInput(ts){
  const d = new Date(ts);
  const pad = (n)=>String(n).padStart(2,"0");
  const yyyy=d.getFullYear();
  const mm=pad(d.getMonth()+1);
  const dd=pad(d.getDate());
  const hh=pad(d.getHours());
  const mi=pad(d.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}
function fromLocalDatetimeInput(v){
  if(!v) return null;
  const ts = new Date(v).getTime();
  return Number.isFinite(ts) ? ts : null;
}

/* ---------- Init ---------- */
function init(){
  wireNav();
  wireEvents();
  setPage("dashboard");
  renderAll();

  // register SW
  if("serviceWorker" in navigator){
    navigator.serviceWorker.register("./sw.js").catch(()=>{});
  }
}
init();