import { useState, useEffect, useCallback, useRef } from "react";

/* ═══════════════════════════════════════════════════════════════════════════
   STORAGE
═══════════════════════════════════════════════════════════════════════════ */
const KEYS = {
  products:"erp_products", parts:"erp_parts", materials:"erp_materials",
  vendors:"erp_vendors", processes:"erp_processes",
  productBOM:"erp_productBOM", partBOM:"erp_partBOM", assemblies:"erp_assemblies",
  mfgOrders:"erp_mfgOrders", jobs:"erp_jobs", inventory:"erp_inventory",
  archivedMfg:"erp_archivedMfg", archivedJobs:"erp_archivedJobs",
  seqs:"erp_seqs"
};

const SEED = {
  products:   { "PRD-001": { id:"PRD-001", name:"Tasknote", description:"Sewn-bound task notebook", unit:"PCS" } },
  parts:      {
    "PRT-001": { id:"PRT-001", name:"tn_cover",       description:"Tasknote cover",       unit:"PCS" },
    "PRT-002": { id:"PRT-002", name:"tn_first-form",  description:"Tasknote first form",  unit:"PCS" },
    "PRT-003": { id:"PRT-003", name:"tn_common-form", description:"Tasknote common form", unit:"PCS" },
  },
  materials:  {
    "MAT-001": { id:"MAT-001", name:"300gsm Black Board", grade:"300gsm", unit:"SHEETS", supplier:"" },
    "MAT-002": { id:"MAT-002", name:"90gsm NSS LG Paper",  grade:"90gsm",  unit:"SHEETS", supplier:"" },
  },
  vendors:    {
    "VND-001": { id:"VND-001", name:"Print Vendor",   contact:"", type:"Printing" },
    "VND-002": { id:"VND-002", name:"Foiling Vendor", contact:"", type:"Foiling"  },
    "VND-003": { id:"VND-003", name:"Roda",           contact:"", type:"Assembly" },
  },
  processes:  {
    "PRC-001": { id:"PRC-001", name:"Printing",            type:"Outsource" },
    "PRC-002": { id:"PRC-002", name:"Foiling",             type:"Outsource" },
    "PRC-003": { id:"PRC-003", name:"Centre Sewn Binding", type:"In-house"  },
  },
  productBOM: { "PRD-001": [ { partId:"PRT-001", qty:1 }, { partId:"PRT-002", qty:1 }, { partId:"PRT-003", qty:2 } ] },
  partBOM:    {
    "PRT-001": [ { materialId:"MAT-001", qtyPerUnit:0.083, processId:"PRC-002", vendorId:"VND-002" } ],
    "PRT-002": [ { materialId:"MAT-002", qtyPerUnit:0.5,   processId:"PRC-001", vendorId:"VND-001" } ],
    "PRT-003": [ { materialId:"MAT-002", qtyPerUnit:0.5,   processId:"PRC-001", vendorId:"VND-001" } ],
  },
  assemblies: { "PRD-001": { productId:"PRD-001", processId:"PRC-003", vendorId:"VND-003" } },
  inventory:  { "MAT-001":{ qty:0 }, "MAT-002":{ qty:0 } },
  mfgOrders:  [],
  jobs:       [],
  archivedMfg:  [],
  archivedJobs: [],
};

function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
  catch { return fallback; }
}
function save(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch {} }

function useStore(key, fallback) {
  const [state, setState] = useState(() => load(key, fallback));
  const set = useCallback(v => {
    setState(prev => { const next = typeof v === "function" ? v(prev) : v; save(key, next); return next; });
  }, [key]);
  return [state, set];
}

/* ═══════════════════════════════════════════════════════════════════════════
   GOOGLE SHEETS SYNC  (via Apps Script Web App — no Google Cloud needed)
   ───────────────────────────────────────────────────────────────────────────
   SETUP (one time, ~3 minutes):
   1. Open script.google.com → New project → paste the Code.gs file provided
   2. Deploy → New deployment → Web app → Execute as: Me → Who has access: Anyone
   3. Copy the Web App URL → paste it below as SCRIPT_URL
   ─────────────────────────────────────────────────────────────────────────
   After setup: your ERP syncs automatically to a Google Sheet every 30 seconds.
   All your data is visible in the Sheet and survives any browser/device change.
═══════════════════════════════════════════════════════════════════════════ */

// ── PASTE YOUR APPS SCRIPT WEB APP URL HERE ───────────────────────────────────
const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzKrrXH-AxkehOlr_1cVqycmVwfyjceYWgkJy3azBZ1RXEjmBKbr82EEKtZnxNCQWVd/exec";
// ─────────────────────────────────────────────────────────────────────────────

const ALL_STORE_KEYS = Object.values({
  products:"erp_products", parts:"erp_parts", materials:"erp_materials",
  vendors:"erp_vendors", processes:"erp_processes",
  productBOM:"erp_productBOM", partBOM:"erp_partBOM", assemblies:"erp_assemblies",
  mfgOrders:"erp_mfgOrders", jobs:"erp_jobs", inventory:"erp_inventory",
  archivedMfg:"erp_archivedMfg", archivedJobs:"erp_archivedJobs", seqs:"erp_seqs"
});

function collectSnapshot() {
  const snap = { _savedAt: new Date().toISOString() };
  ALL_STORE_KEYS.forEach(k => {
    try { const v = localStorage.getItem(k); if (v) snap[k] = JSON.parse(v); } catch {}
  });
  return snap;
}

function applySnapshot(snap) {
  ALL_STORE_KEYS.forEach(k => {
    if (snap[k] !== undefined) {
      try { localStorage.setItem(k, JSON.stringify(snap[k])); } catch {}
    }
  });
}

// Both save and load use GET with URL params — avoids all CORS issues.
// Apps Script doGet handles both; no preflight, no blocked headers.

async function pushToSheet(snapshot) {
  if (!SCRIPT_URL || SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") {
    throw new Error("SCRIPT_URL not set");
  }
  // Encode data as a URL param — GET requests are never blocked by CORS
  const encoded = encodeURIComponent(JSON.stringify(snapshot));
  const url = SCRIPT_URL + "?action=save&data=" + encoded;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Save failed: " + res.status);
  const json = await res.json();
  if (json.error) throw new Error(json.error);
}

async function pullFromSheet() {
  if (!SCRIPT_URL || SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE") {
    throw new Error("SCRIPT_URL not set");
  }
  const res = await fetch(SCRIPT_URL + "?action=load");
  if (!res.ok) throw new Error("Load failed: " + res.status);
  const json = await res.json();
  if (json.error) throw new Error(json.error);
  return json.data;
}

// ── Sync hook ─────────────────────────────────────────────────────────────────
function useSheetSync(getAllState) {
  const scriptMissing = !SCRIPT_URL || SCRIPT_URL === "YOUR_APPS_SCRIPT_URL_HERE";
  const [syncStatus, setSyncStatus] = useState("idle"); // idle|saving|loading|saved|error
  const [lastSaved,  setLastSaved]  = useState(() => load("erp_lastSaved", null));
  const [syncError,  setSyncError]  = useState("");
  const autoTimer = useRef(null);

  const scheduleAutoSync = useCallback(() => {
    if (scriptMissing) return;
    if (autoTimer.current) clearTimeout(autoTimer.current);
    autoTimer.current = setTimeout(() => syncToSheet(true), 30000);
  }, [scriptMissing]);

  async function syncToSheet(silent = false) {
    if (scriptMissing) {
      if (!silent) setSyncError("Paste your Apps Script URL first — click ? for instructions.");
      return;
    }
    setSyncStatus("saving");
    setSyncError("");
    try {
      await pushToSheet(getAllState());
      const ts = new Date().toISOString();
      save("erp_lastSaved", ts);
      setLastSaved(ts);
      setSyncStatus("saved");
      setTimeout(() => setSyncStatus(s => s === "saved" ? "idle" : s), 2500);
    } catch (e) {
      if (!silent) { setSyncStatus("error"); setSyncError(e.message); }
      else setSyncStatus("idle");
    }
  }

  async function restoreFromSheet(onDone) {
    if (scriptMissing) { setSyncError("Paste your Apps Script URL first."); return; }
    setSyncStatus("loading");
    setSyncError("");
    try {
      const snap = await pullFromSheet();
      if (!snap) { setSyncError("No data found in Sheet yet."); setSyncStatus("idle"); return; }
      applySnapshot(snap);
      setSyncStatus("idle");
      onDone();
    } catch (e) {
      setSyncStatus("error");
      setSyncError(e.message);
    }
  }

  return { scriptMissing, syncStatus, lastSaved, syncError,
           syncToSheet, restoreFromSheet, scheduleAutoSync };
}

/* ═══════════════════════════════════════════════════════════════════════════
   ID GENERATORS
═══════════════════════════════════════════════════════════════════════════ */
function makeIdGen(seqsRef) {
  const mk = (prefix, key) => () => {
    const n = seqsRef.current[key] || 1;
    seqsRef.current[key] = n + 1;
    save(KEYS.seqs, seqsRef.current);
    return `${prefix}-${String(n).padStart(3,"0")}`;
  };
  return {
    product: mk("PRD","prd"), part: mk("PRT","prt"), material: mk("MAT","mat"),
    vendor: mk("VND","vnd"), process: mk("PRC","prc"),
    mfg: mk("MFG","mfg"), job: mk("JOB","job"), bat: mk("BAT","bat"),
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   STYLES
═══════════════════════════════════════════════════════════════════════════ */
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=DM+Sans:wght@300;400;500;600;700&display=swap');
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{
  --bg:#0c0e13;--surf:#13161e;--surf2:#1a1e2a;--surf3:#20253a;
  --border:#252b3b;--border2:#2e3550;
  --text:#dde3f5;--muted:#5a6380;--muted2:#8892b0;
  --accent:#5b8fff;--accent2:#a78bfa;--green:#34d399;
  --orange:#fb923c;--red:#f87171;--yellow:#fbbf24;--pink:#f472b6;
  --mono:'DM Mono',monospace;--sans:'DM Sans',sans-serif;
  --r:8px;--rs:5px;
}
body{background:var(--bg);color:var(--text);font-family:var(--sans);font-size:14px}
::-webkit-scrollbar{width:5px;height:5px}
::-webkit-scrollbar-track{background:transparent}
::-webkit-scrollbar-thumb{background:var(--border2);border-radius:3px}
.app{display:flex;height:100vh;overflow:hidden}
.sidebar{width:224px;min-width:224px;background:var(--surf);border-right:1px solid var(--border);display:flex;flex-direction:column;overflow-y:auto}
.main{flex:1;display:flex;flex-direction:column;overflow:hidden}
.content{flex:1;overflow-y:auto;padding:24px 28px}
.brand{padding:20px 18px 14px;border-bottom:1px solid var(--border)}
.brand-tag{font-family:var(--mono);font-size:10px;color:var(--accent);letter-spacing:2px;text-transform:uppercase}
.brand-name{font-size:18px;font-weight:700;color:var(--text);margin-top:3px}
.nav-sec{padding:18px 16px 5px;font-size:9px;color:var(--muted);letter-spacing:2px;text-transform:uppercase;font-family:var(--mono)}
.ni{display:flex;align-items:center;gap:10px;padding:8px 16px;cursor:pointer;font-size:13px;color:var(--muted2);font-weight:500;border-left:2px solid transparent;transition:all .15s;user-select:none}
.ni:hover{color:var(--text);background:var(--surf2)}
.ni.active{color:var(--accent);border-left-color:var(--accent);background:rgba(91,143,255,.08)}
.ni-icon{font-size:14px;width:18px;text-align:center}
.ni-badge{margin-left:auto;background:var(--accent);color:#fff;font-size:9px;font-family:var(--mono);padding:1px 5px;border-radius:10px;font-weight:600}
.ni-badge.o{background:var(--orange)}.ni-badge.g{background:var(--green)}
.topbar{padding:14px 28px;border-bottom:1px solid var(--border);background:var(--surf);display:flex;align-items:center;justify-content:space-between;flex-shrink:0}
.page-title{font-size:17px;font-weight:700}
.page-sub{font-size:11px;color:var(--muted);font-family:var(--mono);margin-top:1px}
.btn{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:var(--rs);border:none;font-size:12px;font-weight:600;cursor:pointer;font-family:var(--sans);transition:all .15s;white-space:nowrap}
.btn:disabled{opacity:.4;cursor:not-allowed}
.bp{background:var(--accent);color:#fff}.bp:hover:not(:disabled){background:#4a7ef0}
.bs{background:var(--green);color:#052e1c}.bs:hover:not(:disabled){filter:brightness(1.1)}
.bg{background:var(--surf2);color:var(--text);border:1px solid var(--border2)}.bg:hover:not(:disabled){border-color:var(--accent);color:var(--accent)}
.bd{background:transparent;color:var(--red);border:1px solid rgba(248,113,113,.3)}.bd:hover:not(:disabled){background:var(--red);color:#fff}
.ba{background:transparent;color:var(--muted);border:1px solid var(--border2)}.ba:hover:not(:disabled){color:var(--yellow);border-color:var(--yellow)}
.sm{padding:4px 10px;font-size:11px}.xs{padding:2px 7px;font-size:10px}
.badge{display:inline-block;padding:2px 8px;border-radius:20px;font-size:10px;font-weight:600;font-family:var(--mono);text-transform:uppercase;white-space:nowrap}
.b-draft{background:rgba(90,99,128,.15);color:var(--muted2)}
.b-released{background:rgba(91,143,255,.15);color:var(--accent)}
.b-progress{background:rgba(167,139,250,.15);color:var(--accent2)}
.b-hold{background:rgba(251,146,60,.15);color:var(--orange)}
.b-completed{background:rgba(52,211,153,.15);color:var(--green)}
.b-cancelled{background:rgba(248,113,113,.15);color:var(--red)}
.b-pending{background:rgba(90,99,128,.15);color:var(--muted2)}
.b-vendor{background:rgba(167,139,250,.15);color:var(--accent2)}
.b-waiting{background:rgba(251,191,36,.15);color:var(--yellow)}
.b-assembly{background:rgba(244,114,182,.15);color:var(--pink)}
.b-archived{background:rgba(90,99,128,.1);color:var(--muted)}
.stat-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:24px}
.sc{background:var(--surf);border:1px solid var(--border);border-radius:var(--r);padding:16px 18px}
.sc-label{font-size:10px;color:var(--muted);font-family:var(--mono);letter-spacing:1px;text-transform:uppercase}
.sc-val{font-size:28px;font-weight:700;margin-top:6px;font-family:var(--mono)}
.sc-sub{font-size:11px;color:var(--muted);margin-top:2px}
.panel{background:var(--surf);border:1px solid var(--border);border-radius:var(--r);overflow:hidden;margin-bottom:16px}
.ph{padding:13px 18px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between}
.pt{font-size:12px;font-weight:600;font-family:var(--mono);color:var(--muted2);letter-spacing:.5px;text-transform:uppercase}
.tw{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:12.5px}
thead th{padding:9px 14px;text-align:left;font-size:10px;font-family:var(--mono);color:var(--muted);letter-spacing:1px;text-transform:uppercase;border-bottom:1px solid var(--border);white-space:nowrap;background:var(--surf)}
tbody tr{border-bottom:1px solid var(--border);transition:background .1s}
tbody tr:last-child{border-bottom:none}
tbody tr:hover{background:var(--surf2)}
td{padding:9px 14px;vertical-align:middle}
td.mono{font-family:var(--mono);font-size:11px;color:var(--muted2)}
.tn{font-weight:500}.ts{font-size:11px;color:var(--muted);margin-top:1px}
.fg{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.fgr{display:flex;flex-direction:column;gap:5px}
.fgr.full{grid-column:1/-1}
label{font-size:10px;color:var(--muted);font-family:var(--mono);letter-spacing:.5px;text-transform:uppercase}
input,select,textarea{background:var(--surf2);border:1px solid var(--border2);color:var(--text);border-radius:var(--rs);padding:8px 11px;font-size:13px;font-family:var(--sans);outline:none;transition:border-color .15s;width:100%}
input:focus,select:focus,textarea:focus{border-color:var(--accent);background:var(--surf3)}
select option{background:var(--surf2)}
.overlay{position:fixed;inset:0;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;z-index:200;backdrop-filter:blur(6px)}
.modal{background:var(--surf);border:1px solid var(--border2);border-radius:10px;width:560px;max-width:96vw;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 32px 80px rgba(0,0,0,.6)}
.modal-lg{width:720px}
.mh{padding:18px 22px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;flex-shrink:0}
.mt-title{font-size:15px;font-weight:700}
.mb{padding:22px;overflow-y:auto;flex:1}
.mf{padding:14px 22px;border-top:1px solid var(--border);display:flex;gap:8px;justify-content:flex-end;flex-shrink:0}
.xb{background:none;border:none;color:var(--muted);cursor:pointer;font-size:20px;padding:2px 6px;border-radius:4px}
.xb:hover{color:var(--text);background:var(--surf2)}
.info-bar{background:rgba(91,143,255,.08);border:1px solid rgba(91,143,255,.2);border-radius:6px;padding:10px 14px;font-size:12px;color:var(--accent)}
.warn-bar{background:rgba(251,146,60,.08);border:1px solid rgba(251,146,60,.2);border-radius:6px;padding:10px 14px;font-size:12px;color:var(--orange)}
.ok-bar{background:rgba(52,211,153,.08);border:1px solid rgba(52,211,153,.2);border-radius:6px;padding:10px 14px;font-size:12px;color:var(--green)}
.err-bar{background:rgba(248,113,113,.08);border:1px solid rgba(248,113,113,.2);border-radius:6px;padding:10px 14px;font-size:12px;color:var(--red)}
.archive-bar{background:rgba(90,99,128,.08);border:1px solid var(--border2);border-radius:6px;padding:10px 14px;font-size:12px;color:var(--muted2)}
.pbar{height:3px;background:var(--border);border-radius:2px;overflow:hidden}
.pf{height:100%;background:var(--green);border-radius:2px;transition:width .4s}
.bom-line{display:flex;gap:8px;align-items:center;padding:8px 10px;background:var(--surf2);border:1px solid var(--border);border-radius:6px;margin-bottom:6px}
.bom-line select,.bom-line input{background:var(--surf3);border-color:var(--border);font-size:12px;padding:5px 8px}
.pipeline{display:flex;flex-direction:column;gap:6px;padding:14px}
.pjob{display:flex;align-items:center;gap:12px;background:var(--surf2);border:1px solid var(--border);border-radius:6px;padding:10px 13px}
.pjob.ja{border-color:rgba(244,114,182,.25);background:rgba(244,114,182,.04)}
.pjob.jd{opacity:.7}
.dot{width:7px;height:7px;border-radius:50%;flex-shrink:0}
.dp{background:var(--muted)}.dv{background:var(--accent2)}.di{background:var(--accent)}.dd{background:var(--green)}.dw{background:var(--yellow)}.da{background:var(--pink)}
.pi-info{flex:1}.pi-name{font-size:12px;font-weight:500}.pi-meta{font-size:10px;color:var(--muted);margin-top:2px;font-family:var(--mono)}
.chip{display:inline-flex;align-items:center;padding:2px 7px;border-radius:4px;font-size:10px;font-family:var(--mono);background:var(--surf2);border:1px solid var(--border2);color:var(--muted2)}
.empty{text-align:center;padding:52px 24px;color:var(--muted)}
.ei{font-size:40px;margin-bottom:10px}.et{font-size:14px;font-weight:600;color:var(--muted2)}.es{font-size:12px;margin-top:4px}
.sect{font-size:11px;font-weight:600;font-family:var(--mono);color:var(--muted);text-transform:uppercase;letter-spacing:1px;margin:18px 0 8px}
.itabs{display:flex;gap:2px;padding:10px 18px 0;border-bottom:1px solid var(--border)}
.itab{padding:6px 14px;cursor:pointer;font-size:12px;color:var(--muted2);border-bottom:2px solid transparent;margin-bottom:-1px;transition:all .15s;font-weight:500}
.itab.active{color:var(--accent);border-bottom-color:var(--accent)}
.itab:hover:not(.active){color:var(--text)}
.ssel{background:transparent;border:none;font-family:var(--mono);font-size:10px;font-weight:600;text-transform:uppercase;cursor:pointer;padding:2px 4px;border-radius:4px;outline:none;color:var(--muted2)}
.inv-row{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--border)}
.inv-row:last-child{border-bottom:none}
.unroll-row{background:var(--surf2);border-left:2px solid var(--accent2)}
.archived-row{opacity:0.55}
.mat-dispatch-row{display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid var(--border);font-size:12px}
.mat-dispatch-row:last-child{border-bottom:none}
.flex{display:flex}.gap8{gap:8px}.gap12{gap:12px}.ic{align-items:center}.jb{justify-content:space-between}.f1{flex:1}
.mt8{margin-top:8px}.mt14{margin-top:14px}.mt16{margin-top:16px}
.tr{color:var(--red)}.tg{color:var(--green)}.to{color:var(--orange)}.ta{color:var(--accent)}.tm{color:var(--muted)}.tmono{font-family:var(--mono);font-size:11px}
.bold{font-weight:600}
.syncbar{display:flex;align-items:center;gap:8px;padding:5px 12px;border-radius:var(--rs);border:1px solid var(--border2);background:var(--surf2);font-size:11px;font-family:var(--mono);cursor:default}
.syncbar-dot{width:7px;height:7px;border-radius:50%;flex-shrink:0;transition:background .3s}
.sd-idle{background:var(--muted)}.sd-saving{background:var(--yellow)}.sd-loading{background:var(--accent)}.sd-saved{background:var(--green)}.sd-error{background:var(--red)}
.syncbar-label{color:var(--muted2);max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.syncbar-label.saved{color:var(--green)}.syncbar-label.error{color:var(--red)}.syncbar-label.saving{color:var(--yellow)}
.syncbar-btns{display:flex;gap:3px;padding-left:8px;border-left:1px solid var(--border2)}
.syncbtn{background:none;border:none;color:var(--muted);cursor:pointer;font-size:11px;font-family:var(--mono);padding:2px 5px;border-radius:3px;transition:all .15s}
.syncbtn:hover{color:var(--text);background:var(--surf3)}
.syncbtn.primary{color:var(--accent)}.syncbtn.primary:hover{background:rgba(91,143,255,.15)}
.setup-steps{display:flex;flex-direction:column;gap:16px;margin:4px 0}
.setup-step{display:flex;gap:14px}
.step-num{width:24px;height:24px;border-radius:50%;background:rgba(91,143,255,.15);color:var(--accent);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;flex-shrink:0;margin-top:2px}
.step-body{flex:1;font-size:12px;color:var(--muted2);line-height:1.6}
.step-body strong{color:var(--text);font-weight:600}
.code-block{background:var(--surf3);border:1px solid var(--border2);border-radius:5px;padding:7px 10px;font-family:var(--mono);font-size:10px;color:var(--accent2);margin-top:6px;word-break:break-all;line-height:1.5}
`;

/* ═══════════════════════════════════════════════════════════════════════════
   HELPERS
═══════════════════════════════════════════════════════════════════════════ */
const MFG_STATUSES = ["DRAFT","RELEASED","IN PROGRESS","ON HOLD","COMPLETED","CANCELLED"];
const JOB_STATUSES = ["PENDING","AT VENDOR","IN PROGRESS","WAITING","COMPLETED"];

function bclass(s){
  return ({DRAFT:"b-draft",RELEASED:"b-released","IN PROGRESS":"b-progress","ON HOLD":"b-hold",
    COMPLETED:"b-completed",CANCELLED:"b-cancelled",PENDING:"b-pending","AT VENDOR":"b-vendor",
    WAITING:"b-waiting",ASSEMBLY:"b-assembly",ARCHIVED:"b-archived"})[s]||"b-draft";
}
const Bdg = ({s}) => <span className={`badge ${bclass(s)}`}>{s}</span>;

function dclass(s){
  return ({PENDING:"dp","AT VENDOR":"dv","IN PROGRESS":"di",COMPLETED:"dd",WAITING:"dw"})[s]||"dp";
}

function generateJobs(mfgId, productId, qty, productBOM, partBOM, assemblies, parts, materials, vendors, processes, idgen) {
  const jobs = [];
  const batMap = {};
  for (const line of (productBOM[productId]||[])) {
    for (const pb of (partBOM[line.partId]||[])) {
      if (!batMap[pb.vendorId]) batMap[pb.vendorId] = idgen.bat();
      const mat = materials[pb.materialId]; const vnd = vendors[pb.vendorId];
      const prc = processes[pb.processId]; const part = parts[line.partId];
      jobs.push({
        jobId:idgen.job(), mfgId, batId:batMap[pb.vendorId],
        partId:line.partId, partName:part?.name||line.partId,
        processId:pb.processId, processName:prc?.name||"",
        qty: qty * line.qty,
        materialId:pb.materialId, materialName:mat?.name||"",
        materialQty:+(pb.qtyPerUnit * qty * line.qty).toFixed(4),
        materialUnit:mat?.unit||"",
        vendorId:pb.vendorId, vendorName:vnd?.name||pb.vendorId,
        status:"PENDING", isAssembly:false,
        createdAt: Date.now(),
      });
    }
  }
  const asm = assemblies[productId];
  if (asm) {
    jobs.push({
      jobId:idgen.job(), mfgId, batId:idgen.bat(),
      partId:"ASSEMBLY", partName:"Assembly",
      processId:asm.processId, processName:processes[asm.processId]?.name||"",
      qty, materialId:null, materialName:"—", materialQty:null, materialUnit:"",
      vendorId:asm.vendorId, vendorName:vendors[asm.vendorId]?.name||"",
      status:"WAITING", isAssembly:true,
      createdAt: Date.now(),
    });
  }
  return jobs;
}

/* ═══════════════════════════════════════════════════════════════════════════
   APP
═══════════════════════════════════════════════════════════════════════════ */
export default function App() {
  const [products,     setProducts]     = useStore(KEYS.products,     SEED.products);
  const [parts,        setParts]        = useStore(KEYS.parts,        SEED.parts);
  const [materials,    setMaterials]    = useStore(KEYS.materials,    SEED.materials);
  const [vendors,      setVendors]      = useStore(KEYS.vendors,      SEED.vendors);
  const [processes,    setProcesses]    = useStore(KEYS.processes,    SEED.processes);
  const [productBOM,   setProductBOM]   = useStore(KEYS.productBOM,   SEED.productBOM);
  const [partBOM,      setPartBOM]      = useStore(KEYS.partBOM,      SEED.partBOM);
  const [assemblies,   setAssemblies]   = useStore(KEYS.assemblies,   SEED.assemblies);
  const [mfgOrders,    setMfgOrders]    = useStore(KEYS.mfgOrders,    SEED.mfgOrders);
  const [jobs,         setJobs]         = useStore(KEYS.jobs,         SEED.jobs);
  const [inventory,    setInventory]    = useStore(KEYS.inventory,    SEED.inventory);
  const [archivedMfg,  setArchivedMfg]  = useStore(KEYS.archivedMfg,  SEED.archivedMfg);
  const [archivedJobs, setArchivedJobs] = useStore(KEYS.archivedJobs, SEED.archivedJobs);

  const seqsRef = useRef(load(KEYS.seqs, {prd:2,prt:4,mat:3,vnd:4,prc:4,mfg:1,job:1,bat:1}));
  const idgen   = makeIdGen(seqsRef);

  const [tab,   setTab]   = useState("dashboard");
  const [modal, setModal] = useState(null);
  const openModal  = (type, data={}) => setModal({type,data});
  const closeModal = () => setModal(null);

  // ── Sheet sync ───────────────────────────────────────────────
  const getAllState = useCallback(() => collectSnapshot(), []);
  const { scriptMissing, syncStatus, lastSaved, syncError,
          syncToSheet, restoreFromSheet, scheduleAutoSync } = useSheetSync(getAllState);

  // Auto-sync 30s after any data change
  const _fp = [mfgOrders.length, jobs.length,
    Object.keys(products).length, Object.keys(parts).length,
    Object.keys(inventory).length].join(",");
  useEffect(() => { scheduleAutoSync(); }, [_fp]);

  // Auto-unlock assembly
  const partJobStatuses = jobs.filter(j=>!j.isAssembly).map(j=>j.status).join(",");
  useEffect(() => {
    setJobs(prev => prev.map(j => {
      if (!j.isAssembly || j.status !== "WAITING") return j;
      const pj = prev.filter(p => p.mfgId===j.mfgId && !p.isAssembly);
      return pj.length && pj.every(p=>p.status==="COMPLETED") ? {...j,status:"PENDING"} : j;
    }));
  }, [partJobStatuses]);

  // Auto-update MFG status
  useEffect(() => {
    setMfgOrders(prev => prev.map(m => {
      if (m.status==="CANCELLED"||m.status==="ON HOLD") return m;
      const mjs = jobs.filter(j=>j.mfgId===m.id);
      if (!mjs.length) return m;
      if (mjs.every(j=>j.status==="COMPLETED")) return {...m,status:"COMPLETED"};
      if (mjs.some(j=>j.status!=="PENDING"&&j.status!=="WAITING")) return {...m,status:"IN PROGRESS"};
      return m.status==="DRAFT" ? m : {...m,status:"RELEASED"};
    }));
  }, [jobs.map(j=>j.status).join(",")]);

  // CRUD
  const addRec    = (setSt, idFn, rec) => { const id=idFn(); setSt(p=>({...p,[id]:{...rec,id}})); };
  const editRec   = (setSt, id, data)  => setSt(p=>({...p,[id]:{...p[id],...data}}));
  const delRec    = (setSt, id)        => setSt(p=>{ const n={...p}; delete n[id]; return n; });

  const addMaterial = rec => {
    const id = idgen.material();
    setMaterials(p=>({...p,[id]:{...rec,id}}));
    setInventory(p=>({...p,[id]:{qty:0}}));
  };

  const createMfgOrder = d => {
    const id = idgen.mfg();
    const order = {...d, id, status:"RELEASED", createdAt:new Date().toISOString().split("T")[0], _ts:Date.now()};
    // Prepend so newest is first
    setMfgOrders(prev=>[order, ...prev]);
    const nj = generateJobs(id,d.productId,+d.qty,productBOM,partBOM,assemblies,parts,materials,vendors,processes,idgen);
    // Prepend jobs too
    setJobs(prev=>[...nj, ...prev]);
    closeModal();
  };

  const advanceJob = jobId => setJobs(prev=>prev.map(j=>{
    if (j.jobId!==jobId) return j;
    const next={PENDING:j.isAssembly?"IN PROGRESS":"AT VENDOR","AT VENDOR":"COMPLETED","IN PROGRESS":"COMPLETED"};
    return {...j,status:next[j.status]||j.status};
  }));

  // ── Unroll MFG Order (delete order + its jobs, restore to fresh state) ──────
  const unrollMfgOrder = (mfgId) => {
    setJobs(prev => prev.filter(j => j.mfgId !== mfgId));
    setMfgOrders(prev => prev.filter(m => m.id !== mfgId));
  };

  // ── Unroll single job (delete it from the list) ────────────────────────────
  const unrollJob = (jobId) => {
    setJobs(prev => prev.filter(j => j.jobId !== jobId));
  };

  // ── Archive MFG Order + its jobs ──────────────────────────────────────────
  const archiveMfgOrder = (mfgId) => {
    const order = mfgOrders.find(m => m.id === mfgId);
    const orderJobs = jobs.filter(j => j.mfgId === mfgId);
    if (!order) return;
    setArchivedMfg(prev => [{ ...order, archivedAt: new Date().toISOString().split("T")[0] }, ...prev]);
    setArchivedJobs(prev => [...orderJobs.map(j=>({...j, archived:true})), ...prev]);
    setMfgOrders(prev => prev.filter(m => m.id !== mfgId));
    setJobs(prev => prev.filter(j => j.mfgId !== mfgId));
  };

  // ── Archive single job ─────────────────────────────────────────────────────
  const archiveJob = (jobId) => {
    const job = jobs.find(j => j.jobId === jobId);
    if (!job) return;
    setArchivedJobs(prev => [{...job, archived:true, archivedAt:new Date().toISOString().split("T")[0]}, ...prev]);
    setJobs(prev => prev.filter(j => j.jobId !== jobId));
  };

  // ── Restore archived MFG order ─────────────────────────────────────────────
  const restoreMfgOrder = (mfgId) => {
    const order = archivedMfg.find(m => m.id === mfgId);
    const orderJobs = archivedJobs.filter(j => j.mfgId === mfgId);
    if (!order) return;
    const { archivedAt:_, ...cleanOrder } = order;
    setMfgOrders(prev => [cleanOrder, ...prev]);
    setJobs(prev => [...orderJobs.map(({archived:_, archivedAt:__, ...j})=>j), ...prev]);
    setArchivedMfg(prev => prev.filter(m => m.id !== mfgId));
    setArchivedJobs(prev => prev.filter(j => j.mfgId !== mfgId));
  };

  const ctx = {
    products,parts,materials,vendors,processes,
    productBOM,partBOM,assemblies,mfgOrders,jobs,inventory,
    archivedMfg, archivedJobs,
    setProducts,setParts,setMaterials,setVendors,setProcesses,
    setProductBOM,setPartBOM,setAssemblies,setMfgOrders,setJobs,setInventory,
    idgen, openModal, closeModal,
    addProduct:  rec => addRec(setProducts, idgen.product, rec),
    addPart:     rec => addRec(setParts,    idgen.part,    rec),
    addMaterial,
    addVendor:   rec => addRec(setVendors,  idgen.vendor,  rec),
    addProcess:  rec => addRec(setProcesses,idgen.process, rec),
    editProduct: (id,d)=>editRec(setProducts,id,d),
    editPart:    (id,d)=>editRec(setParts,id,d),
    editMaterial:(id,d)=>editRec(setMaterials,id,d),
    editVendor:  (id,d)=>editRec(setVendors,id,d),
    editProcess: (id,d)=>editRec(setProcesses,id,d),
    delProduct:  id=>delRec(setProducts,id),
    delPart:     id=>delRec(setParts,id),
    delMaterial: id=>delRec(setMaterials,id),
    delVendor:   id=>delRec(setVendors,id),
    delProcess:  id=>delRec(setProcesses,id),
    saveProductBOM: (pid,lines)=>setProductBOM(p=>({...p,[pid]:lines})),
    savePartBOM:    (pid,lines)=>setPartBOM(p=>({...p,[pid]:lines})),
    saveAssembly:   (pid,def)  =>setAssemblies(p=>({...p,[pid]:def})),
    updateMfgStatus:(id,status)=>setMfgOrders(prev=>prev.map(m=>m.id===id?{...m,status}:m)),
    advanceJob,
    updateJobStatus:(jid,status)=>setJobs(prev=>prev.map(j=>j.jobId===jid?{...j,status}:j)),
    adjustInventory:(mid,qty,mode)=>setInventory(prev=>({
      ...prev,[mid]:{qty:mode==="SET"?+qty:Math.max(0,(prev[mid]?.qty||0)+ +qty)}
    })),
    createMfgOrder,
    unrollMfgOrder, unrollJob,
    archiveMfgOrder, archiveJob,
    restoreMfgOrder,
  };

  const pendingJobs = jobs.filter(j=>["PENDING","AT VENDOR","IN PROGRESS"].includes(j.status)).length;
  const readyAsm    = jobs.filter(j=>j.isAssembly&&j.status==="PENDING").length;
  const activeOrds  = mfgOrders.filter(m=>["IN PROGRESS","RELEASED"].includes(m.status)).length;

  const NAV = [
    {id:"dashboard",icon:"◈",label:"Dashboard"},
    {sec:"Production"},
    {id:"mfg",      icon:"⊞",label:"MFG Orders",  badge:activeOrds||null, bc:""},
    {id:"jobs",     icon:"⚙",label:"Jobs",         badge:pendingJobs||null,bc:"o"},
    {id:"batches",  icon:"⊡",label:"Batches"},
    {id:"assembly", icon:"◐",label:"Assembly",     badge:readyAsm||null,  bc:"g"},
    {sec:"Inventory"},
    {id:"inventory",icon:"▣",label:"Inventory"},
    {sec:"Archive"},
    {id:"archive",  icon:"◫",label:"Archive",      badge:archivedMfg.length||null, bc:""},
    {sec:"Master Data"},
    {id:"products", icon:"◻",label:"Products"},
    {id:"parts",    icon:"◈",label:"Parts"},
    {id:"bom",      icon:"⊠",label:"BOM Builder"},
    {id:"materials",icon:"◫",label:"Materials"},
    {id:"vendors",  icon:"◧",label:"Vendors"},
    {id:"processes",icon:"◌",label:"Processes"},
  ];

  const TITLES = {
    dashboard:"Dashboard",mfg:"Manufacturing Orders",jobs:"Jobs / Work Orders",
    batches:"Batch Tracker",assembly:"Assembly",inventory:"Material Inventory",
    archive:"Archive",
    products:"Products",parts:"Parts",bom:"BOM Builder",
    materials:"Materials",vendors:"Vendors",processes:"Processes"
  };

  return <>
    <style>{CSS}</style>
    <div className="app">
      <div className="sidebar">
        <div className="brand">
          <div className="brand-tag">Production ERP</div>
          <div className="brand-name">Tasknote MFG</div>
        </div>
        <nav>
          {NAV.map((n,i)=>n.sec
            ? <div key={i} className="nav-sec">{n.sec}</div>
            : <div key={n.id} className={`ni ${tab===n.id?"active":""}`} onClick={()=>setTab(n.id)}>
                <span className="ni-icon">{n.icon}</span>{n.label}
                {n.badge?<span className={`ni-badge ${n.bc}`}>{n.badge}</span>:null}
              </div>
          )}
        </nav>
      </div>
      <div className="main">
        <div className="topbar">
          <div>
            <div className="page-title">{TITLES[tab]}</div>
            <div className="page-sub">{new Date().toLocaleDateString("en-IN",{weekday:"short",day:"numeric",month:"short",year:"numeric"})}</div>
          </div>
          <div className="flex gap8 ic">
            <SyncBar scriptMissing={scriptMissing} syncStatus={syncStatus} lastSaved={lastSaved} syncError={syncError} onSync={()=>syncToSheet()} onRestore={()=>restoreFromSheet(()=>window.location.reload())} onHelp={()=>openModal("syncSetup")}/>
            {tab==="mfg"       && <button className="btn bp" onClick={()=>openModal("newMfg")}>+ New MFG Order</button>}
            {tab==="products"  && <button className="btn bp" onClick={()=>openModal("product")}>+ Add Product</button>}
            {tab==="parts"     && <button className="btn bp" onClick={()=>openModal("part")}>+ Add Part</button>}
            {tab==="materials" && <button className="btn bp" onClick={()=>openModal("material")}>+ Add Material</button>}
            {tab==="vendors"   && <button className="btn bp" onClick={()=>openModal("vendor")}>+ Add Vendor</button>}
            {tab==="processes" && <button className="btn bp" onClick={()=>openModal("process")}>+ Add Process</button>}
            {tab==="inventory" && <button className="btn bg" onClick={()=>openModal("inventory")}>⊕ Adjust Stock</button>}
          </div>
        </div>
        <div className="content">
          {tab==="dashboard"  && <DashTab ctx={ctx} setTab={setTab}/>}
          {tab==="mfg"        && <MfgTab ctx={ctx}/>}
          {tab==="jobs"       && <JobsTab ctx={ctx}/>}
          {tab==="batches"    && <BatchTab ctx={ctx}/>}
          {tab==="assembly"   && <AsmTab ctx={ctx}/>}
          {tab==="inventory"  && <InvTab ctx={ctx}/>}
          {tab==="archive"    && <ArchiveTab ctx={ctx}/>}
          {tab==="products"   && <MasterTab ctx={ctx} type="product"/>}
          {tab==="parts"      && <MasterTab ctx={ctx} type="part"/>}
          {tab==="bom"        && <BOMTab ctx={ctx}/>}
          {tab==="materials"  && <MasterTab ctx={ctx} type="material"/>}
          {tab==="vendors"    && <MasterTab ctx={ctx} type="vendor"/>}
          {tab==="processes"  && <MasterTab ctx={ctx} type="process"/>}
        </div>
      </div>
    </div>
    {modal?.type==="newMfg"    && <NewMfgModal ctx={ctx}/>}
    {modal?.type==="product"   && <ProductModal ctx={ctx} data={modal.data}/>}
    {modal?.type==="part"      && <PartModal ctx={ctx} data={modal.data}/>}
    {modal?.type==="material"  && <MaterialModal ctx={ctx} data={modal.data}/>}
    {modal?.type==="vendor"    && <VendorModal ctx={ctx} data={modal.data}/>}
    {modal?.type==="process"   && <ProcessModal ctx={ctx} data={modal.data}/>}
    {modal?.type==="inventory" && <InvModal ctx={ctx}/>}
    {modal?.type==="productBOM"&& <ProductBOMModal ctx={ctx} data={modal.data}/>}
    {modal?.type==="partBOM"   && <PartBOMModal ctx={ctx} data={modal.data}/>}
    {modal?.type==="assembly"  && <AssemblyModal ctx={ctx} data={modal.data}/>}
    {modal?.type==="confirm"   && <ConfirmModal ctx={ctx} data={modal.data}/>}
    {modal?.type==="syncSetup" && <SyncSetupModal onClose={closeModal}/>}
  </>;
}

/* ═══════════════════════════════════════════════════════════════════════════
   CONFIRM MODAL (for destructive actions)
═══════════════════════════════════════════════════════════════════════════ */
function ConfirmModal({ctx,data}){
  const {title,message,onConfirm,danger} = data;
  return <Modal title={title||"Confirm"} onClose={ctx.closeModal}
    footer={<>
      <button className="btn bg" onClick={ctx.closeModal}>Cancel</button>
      <button className={`btn ${danger?"bd":"bp"}`} onClick={()=>{onConfirm();ctx.closeModal();}}>{danger?"Yes, delete":"Yes, confirm"}</button>
    </>}>
    <p style={{fontSize:13,color:"var(--muted2)",lineHeight:1.6}}>{message}</p>
  </Modal>;
}

/* ═══════════════════════════════════════════════════════════════════════════
   DASHBOARD
═══════════════════════════════════════════════════════════════════════════ */
function DashTab({ctx,setTab}){
  const {mfgOrders,jobs}=ctx;
  const active   = mfgOrders.filter(m=>["IN PROGRESS","RELEASED"].includes(m.status)).length;
  const readyAsm = jobs.filter(j=>j.isAssembly&&j.status==="PENDING").length;
  const completed= mfgOrders.filter(m=>m.status==="COMPLETED").length;
  // Newest first — already stored newest-first, but sort by _ts to be safe
  const recent   = [...mfgOrders].sort((a,b)=>(b._ts||0)-(a._ts||0)).slice(0,6);
  return <>
    <div className="stat-grid">
      {[
        {l:"Total Orders",val:mfgOrders.length,sub:"all time",        col:"var(--text)"},
        {l:"Active",      val:active,           sub:"in progress",    col:"var(--accent)"},
        {l:"Ready — Asm", val:readyAsm,         sub:"all parts done", col:"var(--yellow)"},
        {l:"Completed",   val:completed,        sub:"fully done",     col:"var(--green)"},
      ].map(s=><div className="sc" key={s.l}>
        <div className="sc-label">{s.l}</div>
        <div className="sc-val" style={{color:s.col}}>{s.val}</div>
        <div className="sc-sub">{s.sub}</div>
      </div>)}
    </div>
    {!recent.length
      ? <div className="panel"><div className="empty"><div className="ei">◈</div><div className="et">No orders yet</div><div className="es">Go to MFG Orders and create your first order</div></div></div>
      : <div className="panel">
          <div className="ph"><span className="pt">Recent Orders</span><button className="btn bg sm" onClick={()=>setTab("mfg")}>View all →</button></div>
          <div className="tw"><table>
            <thead><tr><th>ID</th><th>Product</th><th>Qty</th><th>Status</th><th>Progress</th><th>Due</th></tr></thead>
            <tbody>{recent.map(m=>{
              const mjs=jobs.filter(j=>j.mfgId===m.id);
              const pct=mjs.length?Math.round(mjs.filter(j=>j.status==="COMPLETED").length/mjs.length*100):0;
              return <tr key={m.id}>
                <td className="mono">{m.id}</td>
                <td><div className="tn">{m.productName}</div></td>
                <td className="mono">{m.qty}</td>
                <td><Bdg s={m.status}/></td>
                <td style={{width:130}}>
                  <div className="flex gap8 ic">
                    <div className="pbar" style={{flex:1}}><div className="pf" style={{width:pct+"%"}}/></div>
                    <span className="tmono">{pct}%</span>
                  </div>
                </td>
                <td className="mono">{m.dueDate||"—"}</td>
              </tr>;
            })}</tbody>
          </table></div>
        </div>
    }
  </>;
}

/* ═══════════════════════════════════════════════════════════════════════════
   MFG ORDERS  — newest first, unroll + archive per order
═══════════════════════════════════════════════════════════════════════════ */
function MfgTab({ctx}){
  const {mfgOrders,jobs,updateMfgStatus,unrollMfgOrder,archiveMfgOrder,openModal}=ctx;
  const [exp,setExp]=useState(null);

  if(!mfgOrders.length) return <div className="panel"><div className="empty"><div className="ei">⊞</div><div className="et">No manufacturing orders</div><div className="es">Click "+ New MFG Order" above to create one.</div></div></div>;

  // Already stored newest-first; sort by _ts as safety
  const sorted = [...mfgOrders].sort((a,b)=>(b._ts||0)-(a._ts||0));

  const handleUnroll = (mfgId) => openModal("confirm",{
    title:"Unroll MFG Order",
    message:`This will permanently delete MFG order ${mfgId} and ALL its jobs. The order will be gone — use Archive if you want to keep a record. Continue?`,
    danger:true,
    onConfirm:()=>unrollMfgOrder(mfgId)
  });

  const handleArchive = (mfgId) => openModal("confirm",{
    title:"Archive MFG Order",
    message:`Archive ${mfgId}? It will be moved to the Archive tab along with all its jobs. You can restore it later.`,
    danger:false,
    onConfirm:()=>archiveMfgOrder(mfgId)
  });

  return <div style={{display:"flex",flexDirection:"column",gap:12}}>
    {sorted.map(m=>{
      const mjs=jobs.filter(j=>j.mfgId===m.id);
      const pct=mjs.length?Math.round(mjs.filter(j=>j.status==="COMPLETED").length/mjs.length*100):0;
      const open=exp===m.id;
      return <div className="panel" key={m.id}>
        <div className="ph" style={{cursor:"pointer"}} onClick={()=>setExp(open?null:m.id)}>
          <div className="flex gap12 ic">
            <span className="tmono ta">{m.id}</span>
            <span className="bold">{m.productName}</span>
            <span className="chip">Qty {m.qty}</span>
            <Bdg s={m.status}/>
            {m.priority&&<span className="chip">{m.priority}</span>}
          </div>
          <div className="flex gap12 ic">
            <div className="flex gap8 ic" style={{width:130}}>
              <div className="pbar" style={{flex:1}}><div className="pf" style={{width:pct+"%"}}/></div>
              <span className="tmono">{pct}%</span>
            </div>
            <select className="ssel" value={m.status}
              onClick={e=>e.stopPropagation()}
              onChange={e=>{e.stopPropagation();updateMfgStatus(m.id,e.target.value)}}>
              {MFG_STATUSES.map(s=><option key={s} value={s}>{s}</option>)}
            </select>
            {/* Archive */}
            <button className="btn ba xs" title="Archive this order"
              onClick={e=>{e.stopPropagation();handleArchive(m.id);}}>⬇ Archive</button>
            {/* Unroll */}
            <button className="btn bd xs" title="Delete this order and all its jobs"
              onClick={e=>{e.stopPropagation();handleUnroll(m.id);}}>↩ Unroll</button>
            <span className="tm" style={{fontSize:12}}>{open?"▲":"▼"}</span>
          </div>
        </div>
        {open&&<>
          <div style={{padding:"7px 18px",fontSize:11,color:"var(--muted)",fontFamily:"var(--mono)",borderBottom:"1px solid var(--border)"}}>
            Created: {m.createdAt} · Due: {m.dueDate||"—"} · Assigned: {m.assignedTo||"—"} · Note: {m.note||"—"}
          </div>
          <div className="pipeline">
            <div style={{fontSize:10,color:"var(--muted)",fontFamily:"var(--mono)",marginBottom:4}}>JOB PIPELINE</div>
            {mjs.map(j=><div key={j.jobId} className={`pjob ${j.isAssembly?"ja":""} ${j.status==="COMPLETED"?"jd":""}`}>
              <div className={`dot ${dclass(j.status)}`}/>
              <div className="pi-info">
                <div className="pi-name">{j.partName} — {j.processName}</div>
                <div className="pi-meta">{j.jobId} · {j.vendorName} · Qty {j.qty}{j.materialQty?` · ${j.materialQty} ${j.materialUnit} ${j.materialName}`:""}</div>
              </div>
              <Bdg s={j.status}/>
            </div>)}
          </div>
        </>}
      </div>;
    })}
  </div>;
}

/* ═══════════════════════════════════════════════════════════════════════════
   JOBS — newest first, unroll + archive per job
═══════════════════════════════════════════════════════════════════════════ */
function JobsTab({ctx}){
  const {jobs,advanceJob,updateJobStatus,unrollJob,archiveJob,openModal}=ctx;
  const [filt,setFilt]=useState("ALL");

  // Newest first
  const sorted = [...jobs].sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
  const filtered = filt==="ALL" ? sorted : sorted.filter(j=>j.status===filt);

  const nextLabel=j=>{
    if(j.status==="PENDING"&&!j.isAssembly) return "▶ Send to Vendor";
    if(j.status==="PENDING"&&j.isAssembly)  return "▶ Start Assembly";
    if(j.status==="AT VENDOR")              return "✓ Received";
    if(j.status==="IN PROGRESS")            return "✓ Complete";
    return null;
  };

  const handleUnrollJob = (jobId) => openModal("confirm",{
    title:"Unroll Job",
    message:`Delete job ${jobId}? This removes it permanently. Use Archive if you want to keep a record.`,
    danger:true,
    onConfirm:()=>unrollJob(jobId)
  });

  const handleArchiveJob = (jobId) => openModal("confirm",{
    title:"Archive Job",
    message:`Archive job ${jobId}? It will be moved to the Archive tab.`,
    danger:false,
    onConfirm:()=>archiveJob(jobId)
  });

  return <>
    <div className="flex gap8 ic" style={{marginBottom:14,flexWrap:"wrap"}}>
      {["ALL","PENDING","AT VENDOR","IN PROGRESS","WAITING","COMPLETED"].map(s=>(
        <button key={s} className={`btn sm ${filt===s?"bp":"bg"}`} onClick={()=>setFilt(s)}>
          {s}{s==="ALL"?` (${jobs.length})`:""}</button>
      ))}
    </div>
    <div className="panel">
      {!filtered.length?<div className="empty"><div className="ei">⚙</div><div className="et">No jobs</div></div>
        :<div className="tw"><table>
          <thead><tr><th>Job</th><th>MFG</th><th>Part / Process</th><th>Qty</th><th>Material</th><th>Vendor</th><th>Status</th><th>Action</th><th></th></tr></thead>
          <tbody>{filtered.map(j=>(
            <tr key={j.jobId} style={j.isAssembly?{background:"rgba(244,114,182,.03)"}:{}}>
              <td className="mono">{j.jobId}</td>
              <td className="mono">{j.mfgId}</td>
              <td><div className="tn">{j.partName}</div><div className="ts">{j.processName}</div></td>
              <td className="mono">{j.qty}</td>
              <td style={{fontSize:12}}>{j.materialQty
                ?<><span style={{color:"var(--orange)",fontFamily:"var(--mono)"}}>{j.materialQty} {j.materialUnit}</span><br/><span className="tm">{j.materialName}</span></>
                :<span className="tm">—</span>}
              </td>
              <td style={{fontSize:12}}>{j.vendorName}</td>
              <td>
                <select className="ssel" value={j.status} onChange={e=>updateJobStatus(j.jobId,e.target.value)}>
                  {JOB_STATUSES.map(s=><option key={s} value={s}>{s}</option>)}
                </select>
              </td>
              <td>{nextLabel(j)&&j.status!=="COMPLETED"
                ?<button className="btn bg xs" onClick={()=>advanceJob(j.jobId)}>{nextLabel(j)}</button>
                :j.status==="WAITING"?<span style={{fontSize:10,color:"var(--yellow)"}}>⏳ Waiting</span>
                :j.status==="COMPLETED"?<span style={{fontSize:10,color:"var(--green)"}}>✓ Done</span>:null}
              </td>
              <td>
                <div className="flex gap8">
                  <button className="btn ba xs" title="Archive job" onClick={()=>handleArchiveJob(j.jobId)}>⬇</button>
                  <button className="btn bd xs" title="Unroll / delete job" onClick={()=>handleUnrollJob(j.jobId)}>↩</button>
                </div>
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      }
    </div>
  </>;
}

/* ═══════════════════════════════════════════════════════════════════════════
   BATCHES  — material dispatch summary per vendor
   • Pending batches: show total material to send
   • Completed batches: hide material summary (already sent), show compact record
═══════════════════════════════════════════════════════════════════════════ */
function BatchTab({ctx}){
  const {jobs}=ctx;
  const [showCompleted, setShowCompleted] = useState(false);

  // Only non-assembly jobs participate in batches
  const partJobs = jobs.filter(j=>!j.isAssembly);

  // Build batch groups
  const batMap={};
  partJobs.forEach(j=>{
    if(!batMap[j.batId]) batMap[j.batId]={batId:j.batId,vendorName:j.vendorName,vendorId:j.vendorId,mfgId:j.mfgId,jobs:[]};
    batMap[j.batId].jobs.push(j);
  });

  // Determine batch status
  const bstatus = bat => {
    if(bat.jobs.every(j=>j.status==="COMPLETED")) return "COMPLETED";
    if(bat.jobs.some(j=>j.status==="AT VENDOR"))  return "AT VENDOR";
    if(bat.jobs.some(j=>j.status==="IN PROGRESS")) return "IN PROGRESS";
    return "PENDING";
  };

  // Group batches by vendor, then split pending vs completed
  const byVendor={};
  Object.values(batMap).forEach(b=>{
    if(!byVendor[b.vendorName]) byVendor[b.vendorName]=[];
    byVendor[b.vendorName].push({...b, _status:bstatus(b)});
  });

  if(!Object.keys(byVendor).length) return <div className="panel"><div className="empty"><div className="ei">⊡</div><div className="et">No batches yet</div><div className="es">Create a MFG order to auto-generate batches.</div></div></div>;

  return <div style={{display:"flex",flexDirection:"column",gap:14}}>
    <div className="flex jb ic">
      <div className="info-bar" style={{flex:1,marginBottom:0}}>📦 Batches show the total material to send per vendor. Once completed, the dispatch summary is hidden — only the job log remains.</div>
      <button className="btn bg sm" style={{marginLeft:12,flexShrink:0}} onClick={()=>setShowCompleted(v=>!v)}>
        {showCompleted?"Hide Completed":"Show Completed"}
      </button>
    </div>

    {Object.entries(byVendor).map(([vendor, vbats])=>{
      const pendingBats   = vbats.filter(b=>b._status!=="COMPLETED");
      const completedBats = vbats.filter(b=>b._status==="COMPLETED");

      // Aggregate PENDING material across all pending batches for this vendor
      const pendingMat = {};
      pendingBats.forEach(b=>b.jobs.forEach(j=>{
        if(!j.materialQty) return;
        const k=j.materialId;
        if(!pendingMat[k]) pendingMat[k]={name:j.materialName,unit:j.materialUnit,qty:0};
        pendingMat[k].qty+=j.materialQty;
      }));

      const hasPending   = pendingBats.length > 0;
      const hasCompleted = completedBats.length > 0;
      if(!hasPending && !showCompleted) return null;

      return <div className="panel" key={vendor}>
        <div className="ph">
          <div className="flex gap12 ic">
            <span className="bold" style={{fontSize:14}}>{vendor}</span>
            {hasPending  && <span className="chip" style={{borderColor:"var(--orange)",color:"var(--orange)"}}>{pendingBats.length} open</span>}
            {hasCompleted&& <span className="chip">{completedBats.length} completed</span>}
          </div>
        </div>

        {/* ── DISPATCH SUMMARY — only shown while batches are pending ── */}
        {hasPending && Object.keys(pendingMat).length > 0 && (
          <div style={{padding:"12px 18px",borderBottom:"1px solid var(--border)",background:"rgba(91,143,255,.04)"}}>
            <div style={{fontSize:10,color:"var(--accent)",fontFamily:"var(--mono)",marginBottom:8,letterSpacing:1,textTransform:"uppercase",fontWeight:600}}>
              📦 Total Material to Dispatch to {vendor}
            </div>
            {Object.values(pendingMat).map(m=>(
              <div className="mat-dispatch-row" key={m.name}>
                <span style={{fontWeight:500}}>{m.name}</span>
                <span style={{fontFamily:"var(--mono)",color:"var(--orange)",fontWeight:700,fontSize:13}}>
                  {m.qty.toFixed(4)} {m.unit}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* ── OPEN BATCHES ── */}
        {pendingBats.map(b=>(
          <div key={b.batId} style={{padding:"10px 18px",borderBottom:"1px solid var(--border)"}}>
            <div className="flex gap8 ic" style={{marginBottom:6}}>
              <span className="tmono ta">{b.batId}</span>
              <span className="tmono">{b.mfgId}</span>
              <Bdg s={b._status}/>
            </div>
            {b.jobs.map(j=>(
              <div key={j.jobId} className="flex gap8 ic" style={{fontSize:11,marginBottom:3}}>
                <div className={`dot ${dclass(j.status)}`}/>
                <span>{j.partName}</span>
                <span className="tm">·</span>
                <span className="tm">{j.processName}</span>
                <span className="tm">·</span>
                <span style={{fontFamily:"var(--mono)",color:"var(--orange)"}}>Qty {j.qty}</span>
                {j.materialQty&&<>
                  <span className="tm">·</span>
                  <span className="tmono tm">{j.materialQty} {j.materialUnit} {j.materialName}</span>
                </>}
              </div>
            ))}
          </div>
        ))}

        {/* ── COMPLETED BATCHES — compact, no dispatch summary ── */}
        {showCompleted && completedBats.map(b=>(
          <div key={b.batId} style={{padding:"8px 18px",borderBottom:"1px solid var(--border)",opacity:0.6}}>
            <div className="flex gap8 ic">
              <span className="tmono" style={{color:"var(--muted)"}}>{b.batId}</span>
              <span className="tmono" style={{color:"var(--muted)"}}>{b.mfgId}</span>
              <Bdg s="COMPLETED"/>
              <span className="tmono tm">{b.jobs.length} jobs · {b.jobs.reduce((s,j)=>s+j.qty,0)} units</span>
            </div>
          </div>
        ))}
      </div>;
    })}
  </div>;
}

/* ═══════════════════════════════════════════════════════════════════════════
   ASSEMBLY
═══════════════════════════════════════════════════════════════════════════ */
function AsmTab({ctx}){
  const {jobs,advanceJob}=ctx;
  const asmJobs=[...jobs.filter(j=>j.isAssembly)].sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
  if(!asmJobs.length) return <div className="panel"><div className="empty"><div className="ei">◐</div><div className="et">No assembly jobs</div><div className="es">Assembly jobs appear here and unlock automatically once all part jobs are done.</div></div></div>;
  return <div style={{display:"flex",flexDirection:"column",gap:12}}>
    {asmJobs.map(j=>{
      const partJobs=jobs.filter(p=>p.mfgId===j.mfgId&&!p.isAssembly);
      const allReady=partJobs.every(p=>p.status==="COMPLETED");
      return <div className="panel" key={j.jobId}>
        <div className="ph">
          <div className="flex gap12 ic">
            <span className="tmono" style={{color:"var(--pink)"}}>{j.jobId}</span>
            <span className="bold">Assemble — {j.partName}</span>
            <span className="chip">Qty {j.qty}</span>
            <span className="chip">{j.vendorName}</span>
            <Bdg s={j.status}/>
          </div>
          <div className="flex gap8">
            {j.status==="PENDING"     && <button className="btn bs sm" onClick={()=>advanceJob(j.jobId)}>▶ Start</button>}
            {j.status==="IN PROGRESS" && <button className="btn bs sm" onClick={()=>advanceJob(j.jobId)}>✓ Complete</button>}
          </div>
        </div>
        <div style={{padding:"12px 18px"}}>
          <div style={{fontSize:10,color:"var(--muted)",fontFamily:"var(--mono)",marginBottom:8,textTransform:"uppercase",letterSpacing:1}}>Parts Status</div>
          {partJobs.map(p=><div key={p.jobId} className="flex ic gap8" style={{fontSize:12,marginBottom:5}}>
            <div className={`dot ${dclass(p.status)}`}/><span>{p.partName}</span>
            <span className="tm">({p.processName} @ {p.vendorName})</span>
            <Bdg s={p.status}/>
          </div>)}
          {!allReady&&<div className="warn-bar mt8">⏳ Waiting for all part jobs to finish.</div>}
          {allReady&&j.status==="PENDING"&&<div className="ok-bar mt8">✅ All parts in. Ready to start at {j.vendorName}!</div>}
          {j.status==="COMPLETED"&&<div className="ok-bar mt8">✅ Assembly complete!</div>}
        </div>
      </div>;
    })}
  </div>;
}

/* ═══════════════════════════════════════════════════════════════════════════
   INVENTORY
═══════════════════════════════════════════════════════════════════════════ */
function InvTab({ctx}){
  const {materials,inventory,jobs}=ctx;
  const committed={};
  jobs.forEach(j=>{ if(!j.materialId||j.status==="COMPLETED") return; committed[j.materialId]=(committed[j.materialId]||0)+(j.materialQty||0); });
  return <div className="panel">
    <div className="ph"><span className="pt">Stock Ledger</span></div>
    <div className="tw"><table>
      <thead><tr><th>ID</th><th>Material</th><th>Grade</th><th>Unit</th><th>On Hand</th><th>Committed</th><th>Available</th></tr></thead>
      <tbody>{Object.values(materials).map(m=>{
        const onHand=inventory[m.id]?.qty||0;
        const comm=+(committed[m.id]||0).toFixed(4);
        const avail=+(onHand-comm).toFixed(4);
        return <tr key={m.id}>
          <td className="mono">{m.id}</td>
          <td><div className="tn">{m.name}</div></td>
          <td className="mono">{m.grade}</td>
          <td className="mono">{m.unit}</td>
          <td className="mono tg">{onHand}</td>
          <td className="mono to">{comm}</td>
          <td className="mono" style={{color:avail<0?"var(--red)":"var(--text)",fontWeight:avail<0?600:400}}>{avail}{avail<0?" ⚠":""}</td>
        </tr>;
      })}</tbody>
    </table></div>
  </div>;
}

/* ═══════════════════════════════════════════════════════════════════════════
   ARCHIVE TAB
═══════════════════════════════════════════════════════════════════════════ */
function ArchiveTab({ctx}){
  const {archivedMfg,archivedJobs,restoreMfgOrder,openModal}=ctx;
  const [exp,setExp]=useState(null);

  if(!archivedMfg.length && !archivedJobs.filter(j=>!archivedMfg.find(m=>m.id===j.mfgId)).length)
    return <div className="panel"><div className="empty"><div className="ei">◫</div><div className="et">Archive is empty</div><div className="es">Archive MFG orders or jobs to store them here. They can be restored.</div></div></div>;

  const handleRestore = (mfgId) => openModal("confirm",{
    title:"Restore MFG Order",
    message:`Restore ${mfgId} and all its jobs back to the active orders list?`,
    danger:false,
    onConfirm:()=>restoreMfgOrder(mfgId)
  });

  return <div style={{display:"flex",flexDirection:"column",gap:10}}>
    <div className="archive-bar" style={{marginBottom:4}}>◫ Archived orders are read-only. Restore them to make changes.</div>
    {archivedMfg.map(m=>{
      const mjs=archivedJobs.filter(j=>j.mfgId===m.id);
      const open=exp===m.id;
      return <div className="panel" key={m.id} style={{opacity:0.8}}>
        <div className="ph" style={{cursor:"pointer"}} onClick={()=>setExp(open?null:m.id)}>
          <div className="flex gap12 ic">
            <span className="tmono" style={{color:"var(--muted)"}}>{m.id}</span>
            <span className="bold" style={{color:"var(--muted2)"}}>{m.productName}</span>
            <span className="chip">Qty {m.qty}</span>
            <Bdg s="ARCHIVED"/>
            <span className="tmono tm" style={{fontSize:10}}>archived {m.archivedAt}</span>
          </div>
          <div className="flex gap8 ic">
            <button className="btn bg xs" onClick={e=>{e.stopPropagation();handleRestore(m.id);}}>↑ Restore</button>
            <span className="tm" style={{fontSize:12}}>{open?"▲":"▼"}</span>
          </div>
        </div>
        {open&&<div className="pipeline">
          {mjs.map(j=><div key={j.jobId} className="pjob jd">
            <div className={`dot ${dclass(j.status)}`}/>
            <div className="pi-info">
              <div className="pi-name">{j.partName} — {j.processName}</div>
              <div className="pi-meta">{j.jobId} · {j.vendorName} · Qty {j.qty}</div>
            </div>
            <Bdg s={j.status}/>
          </div>)}
        </div>}
      </div>;
    })}

    {/* Orphaned archived jobs (jobs archived individually) */}
    {archivedJobs.filter(j=>!archivedMfg.find(m=>m.id===j.mfgId)).length > 0 && <>
      <div className="sect" style={{marginTop:16}}>Individually Archived Jobs</div>
      <div className="panel"><div className="tw"><table>
        <thead><tr><th>Job</th><th>MFG</th><th>Part</th><th>Vendor</th><th>Status</th><th>Archived</th></tr></thead>
        <tbody>{archivedJobs.filter(j=>!archivedMfg.find(m=>m.id===j.mfgId)).map(j=>(
          <tr key={j.jobId} style={{opacity:0.7}}>
            <td className="mono">{j.jobId}</td>
            <td className="mono">{j.mfgId}</td>
            <td>{j.partName}</td>
            <td>{j.vendorName}</td>
            <td><Bdg s={j.status}/></td>
            <td className="mono tm">{j.archivedAt||"—"}</td>
          </tr>
        ))}</tbody>
      </table></div></div>
    </>}
  </div>;
}

/* ═══════════════════════════════════════════════════════════════════════════
   MASTER DATA TABS
═══════════════════════════════════════════════════════════════════════════ */
const MASTER_CFG = {
  product:  { label:"Products",  cols:[{k:"id",l:"ID",mono:1},{k:"name",l:"Name"},{k:"description",l:"Description"},{k:"unit",l:"Unit",mono:1}], empty:"◻" },
  part:     { label:"Parts",     cols:[{k:"id",l:"ID",mono:1},{k:"name",l:"Name"},{k:"description",l:"Description"},{k:"unit",l:"Unit",mono:1}], empty:"◈" },
  material: { label:"Materials", cols:[{k:"id",l:"ID",mono:1},{k:"name",l:"Name"},{k:"grade",l:"Grade"},{k:"unit",l:"Unit",mono:1},{k:"supplier",l:"Supplier"}], empty:"◫" },
  vendor:   { label:"Vendors",   cols:[{k:"id",l:"ID",mono:1},{k:"name",l:"Name"},{k:"type",l:"Type"},{k:"contact",l:"Contact"}], empty:"◧" },
  process:  { label:"Processes", cols:[{k:"id",l:"ID",mono:1},{k:"name",l:"Name"},{k:"type",l:"Type"}], empty:"◌" },
};
const DATA_KEY = { product:"products", part:"parts", material:"materials", vendor:"vendors", process:"processes" };
const DEL_FN   = { product:"delProduct", part:"delPart", material:"delMaterial", vendor:"delVendor", process:"delProcess" };

function MasterTab({ctx,type}){
  const cfg = MASTER_CFG[type];
  const rows = Object.values(ctx[DATA_KEY[type]]);
  const onDel = ctx[DEL_FN[type]];
  if(!rows.length) return <div className="panel"><div className="empty"><div className="ei">{cfg.empty}</div><div className="et">No {cfg.label.toLowerCase()} yet</div><div className="es">Click the button above to add one.</div></div></div>;
  return <div className="panel"><div className="tw"><table>
    <thead><tr>{cfg.cols.map(c=><th key={c.k}>{c.l}</th>)}<th>Actions</th></tr></thead>
    <tbody>{rows.map(row=>(
      <tr key={row.id}>
        {cfg.cols.map(c=><td key={c.k} className={c.mono?"mono":""}>{row[c.k]||<span className="tm">—</span>}</td>)}
        <td><div className="flex gap8">
          <button className="btn bg xs" onClick={()=>ctx.openModal(type,{edit:row})}>Edit</button>
          <button className="btn bd xs" onClick={()=>onDel(row.id)}>✕</button>
        </div></td>
      </tr>
    ))}</tbody>
  </table></div></div>;
}

/* ═══════════════════════════════════════════════════════════════════════════
   BOM BUILDER
═══════════════════════════════════════════════════════════════════════════ */
function BOMTab({ctx}){
  const {products,parts,productBOM,partBOM,assemblies,vendors,processes,openModal}=ctx;
  const [it,setIt]=useState("product");
  return <div className="panel">
    <div className="itabs">
      {[{k:"product",l:"Product BOM"},{k:"part",l:"Part BOM"},{k:"assembly",l:"Assembly"}].map(t=>(
        <div key={t.k} className={`itab ${it===t.k?"active":""}`} onClick={()=>setIt(t.k)}>{t.l}</div>
      ))}
    </div>
    <div style={{padding:18}}>
      {it==="product"&&<>
        <div className="tmono tm" style={{marginBottom:14}}>Define which parts make up each product</div>
        {Object.values(products).map(p=>{
          const lines=productBOM[p.id]||[];
          return <div key={p.id} style={{marginBottom:16}}>
            <div className="flex jb ic" style={{marginBottom:8}}>
              <div><span className="bold">{p.name}</span><span className="tmono tm" style={{marginLeft:8}}>{p.id}</span></div>
              <button className="btn bg sm" onClick={()=>openModal("productBOM",{productId:p.id})}>{lines.length?"✏ Edit":"+ Add BOM"}</button>
            </div>
            {lines.length?<div className="tw"><table>
              <thead><tr><th>Part ID</th><th>Part Name</th><th>Qty per Unit</th></tr></thead>
              <tbody>{lines.map((l,i)=>{const pt=ctx.parts[l.partId]; return <tr key={i}><td className="mono">{l.partId}</td><td>{pt?.name||l.partId}</td><td className="mono">{l.qty}</td></tr>;})}</tbody>
            </table></div>:<div className="tm" style={{fontSize:12}}>No BOM defined</div>}
          </div>;
        })}
        {!Object.keys(products).length&&<div className="warn-bar">No products yet. Add products first.</div>}
      </>}
      {it==="part"&&<>
        <div className="tmono tm" style={{marginBottom:14}}>Material · Process · Vendor per part</div>
        {Object.values(parts).map(p=>{
          const lines=partBOM[p.id]||[];
          return <div key={p.id} style={{marginBottom:16}}>
            <div className="flex jb ic" style={{marginBottom:8}}>
              <div><span className="bold">{p.name}</span><span className="tmono tm" style={{marginLeft:8}}>{p.id}</span></div>
              <button className="btn bg sm" onClick={()=>openModal("partBOM",{partId:p.id})}>{lines.length?"✏ Edit":"+ Add BOM"}</button>
            </div>
            {lines.length?<div className="tw"><table>
              <thead><tr><th>Material</th><th>Qty/Unit</th><th>Process</th><th>Vendor</th></tr></thead>
              <tbody>{lines.map((l,i)=>{
                const mat=ctx.materials[l.materialId]; const prc=ctx.processes[l.processId]; const vnd=ctx.vendors[l.vendorId];
                return <tr key={i}><td>{mat?.name||l.materialId}</td><td className="mono">{l.qtyPerUnit}</td><td>{prc?.name||l.processId}</td><td>{vnd?.name||l.vendorId}</td></tr>;
              })}</tbody>
            </table></div>:<div className="tm" style={{fontSize:12}}>No BOM defined</div>}
          </div>;
        })}
        {!Object.keys(parts).length&&<div className="warn-bar">No parts yet. Add parts first.</div>}
      </>}
      {it==="assembly"&&<>
        <div className="tmono tm" style={{marginBottom:14}}>Assembly process and workplace per product</div>
        {Object.values(products).map(p=>{
          const asm=assemblies[p.id];
          const vnd=asm?vendors[asm.vendorId]:null;
          const prc=asm?processes[asm.processId]:null;
          return <div key={p.id} className="flex jb ic" style={{padding:"10px 0",borderBottom:"1px solid var(--border)"}}>
            <div>
              <span className="bold">{p.name}</span>
              {asm?<span style={{fontSize:12,marginLeft:12,color:"var(--muted2)"}}>{prc?.name||""} @ {vnd?.name||""}</span>
                  :<span className="tm" style={{fontSize:12,marginLeft:12}}>Not configured</span>}
            </div>
            <button className="btn bg sm" onClick={()=>openModal("assembly",{productId:p.id})}>{asm?"✏ Edit":"+ Configure"}</button>
          </div>;
        })}
        {!Object.keys(products).length&&<div className="warn-bar">No products yet.</div>}
      </>}
    </div>
  </div>;
}

/* ═══════════════════════════════════════════════════════════════════════════
   MODAL SHELL
═══════════════════════════════════════════════════════════════════════════ */
function Modal({title,children,footer,onClose,large}){
  return <div className="overlay" onClick={e=>e.target===e.currentTarget&&onClose()}>
    <div className={`modal ${large?"modal-lg":""}`}>
      <div className="mh"><span className="mt-title">{title}</span><button className="xb" onClick={onClose}>×</button></div>
      <div className="mb">{children}</div>
      {footer&&<div className="mf">{footer}</div>}
    </div>
  </div>;
}

function useForm(init){ const [f,setF]=useState(init); return [f, (k,v)=>setF(p=>({...p,[k]:v}))]; }

function ProductModal({ctx,data}){
  const e=data?.edit;
  const [f,set]=useForm(e||{name:"",description:"",unit:"PCS"});
  return <Modal title={e?"Edit Product":"New Product"} onClose={ctx.closeModal}
    footer={<><button className="btn bg" onClick={ctx.closeModal}>Cancel</button>
      <button className="btn bp" disabled={!f.name} onClick={()=>{e?ctx.editProduct(e.id,f):ctx.addProduct(f);ctx.closeModal();}}>{e?"Save":"Create"}</button></>}>
    <div className="fg">
      <div className="fgr"><label>Name</label><input value={f.name} onChange={e=>set("name",e.target.value)} placeholder="e.g. Tasknote"/></div>
      <div className="fgr"><label>Unit</label><input value={f.unit} onChange={e=>set("unit",e.target.value)} placeholder="PCS"/></div>
      <div className="fgr full"><label>Description</label><input value={f.description||""} onChange={e=>set("description",e.target.value)}/></div>
    </div>
  </Modal>;
}

function PartModal({ctx,data}){
  const e=data?.edit;
  const [f,set]=useForm(e||{name:"",description:"",unit:"PCS"});
  return <Modal title={e?"Edit Part":"New Part"} onClose={ctx.closeModal}
    footer={<><button className="btn bg" onClick={ctx.closeModal}>Cancel</button>
      <button className="btn bp" disabled={!f.name} onClick={()=>{e?ctx.editPart(e.id,f):ctx.addPart(f);ctx.closeModal();}}>{e?"Save":"Create"}</button></>}>
    <div className="fg">
      <div className="fgr"><label>Name</label><input value={f.name} onChange={e=>set("name",e.target.value)} placeholder="e.g. tn_cover"/></div>
      <div className="fgr"><label>Unit</label><input value={f.unit} onChange={e=>set("unit",e.target.value)} placeholder="PCS"/></div>
      <div className="fgr full"><label>Description</label><input value={f.description||""} onChange={e=>set("description",e.target.value)}/></div>
    </div>
  </Modal>;
}

function MaterialModal({ctx,data}){
  const e=data?.edit;
  const [f,set]=useForm(e||{name:"",grade:"",unit:"SHEETS",supplier:""});
  return <Modal title={e?"Edit Material":"New Material"} onClose={ctx.closeModal}
    footer={<><button className="btn bg" onClick={ctx.closeModal}>Cancel</button>
      <button className="btn bp" disabled={!f.name} onClick={()=>{e?ctx.editMaterial(e.id,f):ctx.addMaterial(f);ctx.closeModal();}}>{e?"Save":"Create"}</button></>}>
    <div className="fg">
      <div className="fgr"><label>Name</label><input value={f.name} onChange={e=>set("name",e.target.value)} placeholder="e.g. 300gsm Black Board"/></div>
      <div className="fgr"><label>Grade / Spec</label><input value={f.grade||""} onChange={e=>set("grade",e.target.value)} placeholder="e.g. 300gsm"/></div>
      <div className="fgr"><label>Unit</label><input value={f.unit} onChange={e=>set("unit",e.target.value)} placeholder="SHEETS / KG / MTR"/></div>
      <div className="fgr"><label>Supplier</label><input value={f.supplier||""} onChange={e=>set("supplier",e.target.value)}/></div>
    </div>
  </Modal>;
}

function VendorModal({ctx,data}){
  const e=data?.edit;
  const [f,set]=useForm(e||{name:"",type:"",contact:""});
  return <Modal title={e?"Edit Vendor":"New Vendor"} onClose={ctx.closeModal}
    footer={<><button className="btn bg" onClick={ctx.closeModal}>Cancel</button>
      <button className="btn bp" disabled={!f.name} onClick={()=>{e?ctx.editVendor(e.id,f):ctx.addVendor(f);ctx.closeModal();}}>{e?"Save":"Create"}</button></>}>
    <div className="fg">
      <div className="fgr"><label>Name</label><input value={f.name} onChange={e=>set("name",e.target.value)} placeholder="e.g. Print Vendor"/></div>
      <div className="fgr"><label>Type</label><input value={f.type||""} onChange={e=>set("type",e.target.value)} placeholder="Printing / Foiling / Assembly"/></div>
      <div className="fgr full"><label>Contact</label><input value={f.contact||""} onChange={e=>set("contact",e.target.value)} placeholder="Phone / email"/></div>
    </div>
  </Modal>;
}

function ProcessModal({ctx,data}){
  const e=data?.edit;
  const [f,set]=useForm(e||{name:"",type:"Outsource"});
  return <Modal title={e?"Edit Process":"New Process"} onClose={ctx.closeModal}
    footer={<><button className="btn bg" onClick={ctx.closeModal}>Cancel</button>
      <button className="btn bp" disabled={!f.name} onClick={()=>{e?ctx.editProcess(e.id,f):ctx.addProcess(f);ctx.closeModal();}}>{e?"Save":"Create"}</button></>}>
    <div className="fg">
      <div className="fgr"><label>Name</label><input value={f.name} onChange={e=>set("name",e.target.value)} placeholder="e.g. Centre Sewn Binding"/></div>
      <div className="fgr"><label>Type</label>
        <select value={f.type} onChange={e=>set("type",e.target.value)}>
          <option>Outsource</option><option>In-house</option>
        </select>
      </div>
    </div>
  </Modal>;
}

function InvModal({ctx}){
  const {materials,inventory,adjustInventory,closeModal}=ctx;
  const [vals,setVals]=useState(Object.fromEntries(Object.keys(materials).map(k=>[k,inventory[k]?.qty||0])));
  const [mode,setMode]=useState("SET");
  return <Modal title="Adjust Material Stock" onClose={closeModal}
    footer={<><button className="btn bg" onClick={closeModal}>Cancel</button>
      <button className="btn bp" onClick={()=>{Object.entries(vals).forEach(([id,q])=>adjustInventory(id,q,mode));closeModal();}}>Save</button></>}>
    <div className="flex gap8 ic" style={{marginBottom:16}}>
      <span style={{fontSize:12,color:"var(--muted)"}}>Mode:</span>
      {["SET","ADD"].map(m=><button key={m} className={`btn sm ${mode===m?"bp":"bg"}`} onClick={()=>setMode(m)}>{m==="SET"?"Set exact qty":"Add / subtract"}</button>)}
    </div>
    {Object.values(materials).map(m=>(
      <div className="inv-row" key={m.id}>
        <div style={{flex:1}}>
          <div style={{fontWeight:500}}>{m.name}</div>
          <div className="tmono tm">{m.id} · {m.unit} · Current: {inventory[m.id]?.qty||0}</div>
        </div>
        <input type="number" step="0.001" style={{width:110,textAlign:"right"}}
          value={vals[m.id]||0} onChange={e=>setVals(p=>({...p,[m.id]:e.target.value}))}/>
      </div>
    ))}
    {!Object.keys(materials).length&&<div className="warn-bar">No materials defined yet.</div>}
  </Modal>;
}

function NewMfgModal({ctx}){
  const {products,productBOM,partBOM,parts,materials,closeModal,createMfgOrder}=ctx;
  const pList=Object.values(products);
  const [f,set]=useForm({productId:pList[0]?.id||"",qty:"",dueDate:"",priority:"MEDIUM",assignedTo:"",note:""});

  const preview = f.productId&&+f.qty>0 ? (()=>{
    const mn={};
    (productBOM[f.productId]||[]).forEach(line=>{
      (partBOM[line.partId]||[]).forEach(p=>{
        const mat=materials[p.materialId]; if(!mat) return;
        if(!mn[p.materialId]) mn[p.materialId]={name:mat.name,unit:mat.unit,qty:0};
        mn[p.materialId].qty += p.qtyPerUnit * f.qty * line.qty;
      });
    });
    return mn;
  })() : null;

  const hasBOM = (productBOM[f.productId]||[]).length > 0;

  if(!pList.length) return <Modal title="New MFG Order" onClose={closeModal}>
    <div className="warn-bar">No products defined yet. Go to Products in Master Data first.</div>
  </Modal>;

  return <Modal title="New Manufacturing Order" onClose={closeModal}
    footer={<><button className="btn bg" onClick={closeModal}>Cancel</button>
      <button className="btn bp" disabled={!f.qty||+f.qty<1||!f.productId||!hasBOM}
        onClick={()=>createMfgOrder({...f,productName:products[f.productId]?.name||""})}>
        Create & Generate Jobs
      </button></>}>
    <div className="fg">
      <div className="fgr"><label>Product</label>
        <select value={f.productId} onChange={e=>set("productId",e.target.value)}>
          {pList.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div className="fgr"><label>Quantity</label><input type="number" min="1" placeholder="100" value={f.qty} onChange={e=>set("qty",e.target.value)}/></div>
      <div className="fgr"><label>Due Date</label><input type="date" value={f.dueDate} onChange={e=>set("dueDate",e.target.value)}/></div>
      <div className="fgr"><label>Priority</label>
        <select value={f.priority} onChange={e=>set("priority",e.target.value)}>
          <option>HIGH</option><option>MEDIUM</option><option>LOW</option>
        </select>
      </div>
      <div className="fgr"><label>Assigned To</label><input value={f.assignedTo} onChange={e=>set("assignedTo",e.target.value)} placeholder="Name"/></div>
      <div className="fgr"><label>Note</label><input value={f.note} onChange={e=>set("note",e.target.value)} placeholder="Optional"/></div>
    </div>
    {!hasBOM&&f.productId&&<div className="err-bar mt14">⚠ No Product BOM for this product. Go to BOM Builder → Product BOM first.</div>}
    {preview&&+f.qty>0&&hasBOM&&<div className="warn-bar mt14">
      <div className="bold" style={{marginBottom:8,color:"var(--text)"}}>📦 Materials required for {f.qty} units:</div>
      {Object.values(preview).map(m=><div key={m.name} className="flex jb ic" style={{fontSize:12,padding:"3px 0"}}>
        <span>{m.name}</span>
        <span style={{fontFamily:"var(--mono)",color:"var(--orange)",fontWeight:600}}>{m.qty.toFixed(4)} {m.unit}</span>
      </div>)}
      <div style={{marginTop:8,fontSize:10,color:"var(--muted)"}}>✦ Jobs auto-created per vendor. Assembly unlocks when all parts are done.</div>
    </div>}
  </Modal>;
}

function ProductBOMModal({ctx,data}){
  const {productBOM,parts,saveProductBOM,closeModal,products}=ctx;
  const {productId}=data;
  const [lines,setLines]=useState((productBOM[productId]||[]).map(l=>({...l})));
  const pl=Object.values(parts);
  return <Modal title={`Product BOM — ${products[productId]?.name}`} onClose={closeModal}
    footer={<><button className="btn bg" onClick={closeModal}>Cancel</button>
      <button className="btn bp" onClick={()=>{saveProductBOM(productId,lines);closeModal();}}>Save BOM</button></>}>
    {!pl.length&&<div className="warn-bar" style={{marginBottom:12}}>No parts defined yet.</div>}
    {lines.map((l,i)=><div className="bom-line" key={i}>
      <span style={{fontFamily:"var(--mono)",fontSize:10,color:"var(--muted)",width:20,textAlign:"center"}}>{i+1}</span>
      <select style={{flex:2}} value={l.partId} onChange={e=>setLines(p=>p.map((x,j)=>j===i?{...x,partId:e.target.value}:x))}>
        {pl.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <input type="number" min="1" style={{width:70}} value={l.qty} onChange={e=>setLines(p=>p.map((x,j)=>j===i?{...x,qty:+e.target.value}:x))} placeholder="Qty"/>
      <button className="btn bd xs" onClick={()=>setLines(p=>p.filter((_,j)=>j!==i))}>✕</button>
    </div>)}
    <button className="btn bg sm mt8" onClick={()=>setLines(p=>[...p,{partId:pl[0]?.id||"",qty:1}])}>+ Add Part</button>
  </Modal>;
}

function PartBOMModal({ctx,data}){
  const {partBOM,materials,vendors,processes,savePartBOM,closeModal,parts}=ctx;
  const {partId}=data;
  const [lines,setLines]=useState((partBOM[partId]||[]).map(l=>({...l})));
  const ml=Object.values(materials), vl=Object.values(vendors), pl=Object.values(processes);
  const upd=(i,k,v)=>setLines(p=>p.map((x,j)=>j===i?{...x,[k]:v}:x));
  return <Modal title={`Part BOM — ${parts[partId]?.name}`} onClose={closeModal} large
    footer={<><button className="btn bg" onClick={closeModal}>Cancel</button>
      <button className="btn bp" onClick={()=>{savePartBOM(partId,lines);closeModal();}}>Save BOM</button></>}>
    {lines.map((l,i)=><div className="bom-line" key={i} style={{flexWrap:"wrap",gap:6}}>
      <span style={{fontFamily:"var(--mono)",fontSize:10,color:"var(--muted)",width:20,textAlign:"center"}}>{i+1}</span>
      <select style={{flex:2,minWidth:130}} value={l.materialId} onChange={e=>upd(i,"materialId",e.target.value)}>
        {ml.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <input type="number" min="0" step="0.001" style={{width:80}} value={l.qtyPerUnit} onChange={e=>upd(i,"qtyPerUnit",e.target.value)} placeholder="Qty/Unit"/>
      <select style={{flex:1.5,minWidth:110}} value={l.processId} onChange={e=>upd(i,"processId",e.target.value)}>
        {pl.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <select style={{flex:1.5,minWidth:110}} value={l.vendorId} onChange={e=>upd(i,"vendorId",e.target.value)}>
        {vl.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
      </select>
      <button className="btn bd xs" onClick={()=>setLines(p=>p.filter((_,j)=>j!==i))}>✕</button>
    </div>)}
    <button className="btn bg sm mt8" onClick={()=>setLines(p=>[...p,{materialId:ml[0]?.id||"",qtyPerUnit:1,processId:pl[0]?.id||"",vendorId:vl[0]?.id||""}])}>+ Add Line</button>
    {(!ml.length||!vl.length||!pl.length)&&<div className="warn-bar mt8">Make sure you have Materials, Vendors, and Processes defined first.</div>}
  </Modal>;
}

function AssemblyModal({ctx,data}){
  const {assemblies,vendors,processes,saveAssembly,closeModal,products}=ctx;
  const {productId}=data;
  const cur=assemblies[productId];
  const vl=Object.values(vendors), pl=Object.values(processes);
  const [f,set]=useForm({vendorId:cur?.vendorId||vl[0]?.id||"",processId:cur?.processId||pl[0]?.id||""});
  return <Modal title={`Assembly — ${products[productId]?.name}`} onClose={closeModal}
    footer={<><button className="btn bg" onClick={closeModal}>Cancel</button>
      <button className="btn bp" onClick={()=>{saveAssembly(productId,{productId,...f});closeModal();}}>Save</button></>}>
    {(!vl.length||!pl.length)&&<div className="warn-bar" style={{marginBottom:12}}>Add Vendors and Processes first.</div>}
    <div className="fg">
      <div className="fgr"><label>Assembly Process</label>
        <select value={f.processId} onChange={e=>set("processId",e.target.value)}>
          {pl.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div className="fgr"><label>Workplace / Vendor</label>
        <select value={f.vendorId} onChange={e=>set("vendorId",e.target.value)}>
          {vl.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
      </div>
    </div>
  </Modal>;
}

/* ═══════════════════════════════════════════════════════════════════════════
   SYNC BAR — topbar component
═══════════════════════════════════════════════════════════════════════════ */
function SyncBar({ scriptMissing, syncStatus, lastSaved, syncError, onSync, onRestore, onHelp }) {
  const label = syncError
    ? syncError.slice(0, 28) + (syncError.length > 28 ? "…" : "")
    : syncStatus === "saving"  ? "Syncing…"
    : syncStatus === "loading" ? "Restoring…"
    : syncStatus === "saved"   ? "Synced ✓"
    : lastSaved
      ? "Last: " + new Date(lastSaved).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"})
      : scriptMissing ? "Not connected" : "Ready";

  const labelCls = syncError || syncStatus==="error" ? "error"
    : syncStatus === "saved" ? "saved"
    : syncStatus === "saving" ? "saving" : "";

  return (
    <div className="syncbar" title={syncError || "Google Sheets sync"}>
      <div className={`syncbar-dot sd-${syncError?"error":syncStatus}`}/>
      <span className={`syncbar-label ${labelCls}`}>{label}</span>
      <div className="syncbar-btns">
        {!scriptMissing && <>
          <button className="syncbtn primary" title="Save to Google Sheets now" onClick={onSync}
            disabled={syncStatus==="saving"||syncStatus==="loading"}>
            {syncStatus==="saving" ? "…" : "↑ Sync"}
          </button>
          <button className="syncbtn" title="Restore from Google Sheets" onClick={onRestore}
            disabled={syncStatus==="saving"||syncStatus==="loading"}>
            ↓ Restore
          </button>
        </>}
        <button className="syncbtn" title={scriptMissing ? "Setup required — click to see instructions" : "Sync setup"} onClick={onHelp}
          style={scriptMissing?{color:"var(--orange)"}:{}}>
          {scriptMissing ? "⚠ Setup" : "⚙"}
        </button>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   SYNC SETUP MODAL — step-by-step instructions
═══════════════════════════════════════════════════════════════════════════ */
function SyncSetupModal({ onClose }) {
  const connected = SCRIPT_URL && SCRIPT_URL !== "YOUR_APPS_SCRIPT_URL_HERE";
  const scriptCode = `// ── Paste this entire file as Code.gs in Google Apps Script ──

const SHEET_NAME = "ERP_Backup";

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.action === "save") {
      saveData(body.data);
      return ContentService.createTextOutput(
        JSON.stringify({ ok: true })
      ).setMimeType(ContentService.MimeType.JSON);
    }
  } catch(err) {
    return ContentService.createTextOutput(
      JSON.stringify({ error: err.message })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet(e) {
  try {
    if (e.parameter.action === "load") {
      const data = loadData();
      return ContentService.createTextOutput(
        JSON.stringify({ data: data })
      ).setMimeType(ContentService.MimeType.JSON);
    }
  } catch(err) {
    return ContentService.createTextOutput(
      JSON.stringify({ error: err.message })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

function saveData(snapshot) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  sheet.clearContents();
  sheet.getRange(1,1).setValue(JSON.stringify(snapshot));
  sheet.getRange(2,1).setValue(new Date().toISOString());
}

function loadData() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) return null;
  const val = sheet.getRange(1,1).getValue();
  if (!val) return null;
  return JSON.parse(val);
}`;

  return (
    <div className="overlay" onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div className="modal modal-lg">
        <div className="mh">
          <span className="mt-title">🔗 Connect to Google Sheets</span>
          <button className="xb" onClick={onClose}>×</button>
        </div>
        <div className="mb">
          {connected
            ? <div className="ok-bar" style={{marginBottom:16}}>✅ Connected! Your ERP syncs to Google Sheets every 30 seconds automatically.</div>
            : <div className="warn-bar" style={{marginBottom:16}}>Paste your Apps Script URL into the file to activate sync. Follow these steps:</div>
          }

          <div className="setup-steps">
            <div className="setup-step">
              <div className="step-num">1</div>
              <div className="step-body">
                <strong>Create a Google Sheet</strong><br/>
                Go to <span style={{color:"var(--accent)"}}>sheets.new</span> and create a new blank spreadsheet. Name it "Roda ERP Backup" (any name is fine).
              </div>
            </div>

            <div className="setup-step">
              <div className="step-num">2</div>
              <div className="step-body">
                <strong>Open Apps Script</strong><br/>
                In your Sheet: <strong>Extensions → Apps Script</strong>. This opens the script editor. Delete any code there.
              </div>
            </div>

            <div className="setup-step">
              <div className="step-num">3</div>
              <div className="step-body">
                <strong>Paste the Code.gs script</strong><br/>
                Download the <strong>Code.gs</strong> file provided alongside this app and paste its entire contents into the script editor. Click Save (Ctrl+S).
              </div>
            </div>

            <div className="setup-step">
              <div className="step-num">4</div>
              <div className="step-body">
                <strong>Deploy as Web App</strong><br/>
                Click <strong>Deploy → New deployment</strong><br/>
                • Type: <strong>Web app</strong><br/>
                • Execute as: <strong>Me</strong><br/>
                • Who has access: <strong>Anyone</strong><br/>
                Click <strong>Deploy</strong> → grant permissions → copy the Web App URL
              </div>
            </div>

            <div className="setup-step">
              <div className="step-num">5</div>
              <div className="step-body">
                <strong>Paste the URL into this file</strong><br/>
                Open <strong>roda_erp_final.jsx</strong> in a text editor. Find line ~90:
                <div className="code-block">const SCRIPT_URL = "YOUR_APPS_SCRIPT_URL_HERE";</div>
                Replace with your URL:
                <div className="code-block">const SCRIPT_URL = "https://script.google.com/macros/s/ABC123.../exec";</div>
                Save the file and re-upload to Claude. Done — sync activates immediately.
              </div>
            </div>
          </div>

          <div style={{marginTop:16,fontSize:11,color:"var(--muted)",lineHeight:1.6}}>
            Your data is stored in a single cell in the Sheet as JSON. You can see it in the "ERP_Backup" tab. Auto-sync runs every 30 seconds after any change. Restore pulls the latest backup back into the app on any device.
          </div>
        </div>
        <div className="mf">
          <button className="btn bg" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
