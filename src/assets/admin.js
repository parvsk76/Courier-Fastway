// Fastway Courier - Admin dashboard (admins) + pickup screen (partners). Everything runs against /api/admin/* and /api/partner/*.
import { quoteAll, formatINR } from "./pricing.js";
import { buildGstWorkbook, buildEarningsWorkbook, gstRows } from "./gst.js";

const A = window.ADM || {};
const API = A.api || "";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inr = (p) => formatINR(Math.round(Number(p) || 0));
const inrShort = (p) => { const v = (Number(p) || 0) / 100; return Math.abs(v) >= 1e7 ? "\u20B9" + (v / 1e7).toFixed(2) + " Cr" : Math.abs(v) >= 1e5 ? "\u20B9" + (v / 1e5).toFixed(2) + " L" : "\u20B9" + v.toLocaleString("en-IN", { maximumFractionDigits: 0 }); };
const istToday = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } } };
const STAT = { booked: "Booked", assigned: "Assigned", picked_up: "Picked up", in_transit: "In transit", out_for_delivery: "Out for delivery", delivered: "Delivered", rto: "RTO", cancelled: "Cancelled" };
const statTag = (b) => b.status === "created" ? '<span class="tag warn">Unpaid</span>' : b.status === "refunded" ? '<span class="tag bad">Refunded</span>' : `<span class="tag ${b.ship_status === "delivered" ? "ok" : b.ship_status === "booked" ? "warn" : "pri"}">${esc(STAT[b.ship_status] || b.ship_status)}</span>`;

async function api(path, body) {
  const r = await fetch(API + path, body === undefined ? { credentials: "include" } : { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  let j; try { j = await r.json(); } catch { j = { ok: false, error: "Server returned an unexpected reply (" + r.status + ")" }; }
  return j;
}
function toast(m) { let t = $(".toast"); if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.append(t); } t.textContent = m; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 2800); }
function download(name, bytes, type) { const u = URL.createObjectURL(new Blob([bytes], { type })); const a = document.createElement("a"); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
const XLSX_T = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/* ------------------------------------------------------------------ charts (no library: custom animated SVG) */
const PAL = ["#5b3df5", "#ff7a1a", "#12b886", "#e8368f", "#2f9bff", "#f5b700", "#8a63ff", "#00a3a3", "#ff5d5d", "#7a8699"];
const niceMax = (v) => { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)), n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
function chart(el, spec) {
  const { type, labels, series, fmt } = spec;
  el.innerHTML = "";
  if (!labels.length || !series.length || series.every((s) => s.values.every((v) => !v))) { el.innerHTML = '<div class="notice">No data for this selection yet.</div>'; return; }
  const legend = `<div class="legend">${series.map((s, i) => `<span><i style="background:${PAL[i % PAL.length]}"></i>${esc(s.name)}</span>`).join("")}</div>`;
  if (type === "donut" || type === "hbar") {
    const tot = series.map((s) => ({ name: s.name, v: s.values.reduce((a, b) => a + b, 0) })).concat([]);
    const items = series.length === 1 ? labels.map((l, i) => ({ name: l, v: series[0].values[i] })) : tot;
    const list = items.filter((x) => x.v > 0).sort((a, b) => b.v - a.v), sum = list.reduce((a, b) => a + b.v, 0);
    if (type === "hbar") {
      const mx = list[0]?.v || 1;
      el.innerHTML = list.slice(0, 12).map((x, i) => `<div class="hb"><span title="${esc(x.name)}">${esc(String(x.name).slice(0, 22))}</span><span class="t"><i style="background:${PAL[i % PAL.length]}" data-w="${(x.v / mx * 100).toFixed(1)}"></i></span><b>${fmt(x.v)}</b></div>`).join("");
      requestAnimationFrame(() => requestAnimationFrame(() => $$(".t i", el).forEach((i) => (i.style.width = i.dataset.w + "%"))));
      return;
    }
    const R = 62, C = 2 * Math.PI * R; let off = 0;
    const segs = list.map((x, i) => { const len = x.v / sum * C, s = `<circle cx="100" cy="100" r="${R}" stroke="${PAL[i % PAL.length]}" stroke-dasharray="0 ${C}" stroke-dashoffset="${-off}" data-len="${len}" data-c="${C}" transform="rotate(-90 100 100)"><title>${esc(x.name)}: ${fmt(x.v)} (${(x.v / sum * 100).toFixed(1)}%)</title></circle>`; off += len; return s; }).join("");
    el.innerHTML = `<div class="donutwrap"><svg class="donut" viewBox="0 0 200 200" width="230" height="230">${segs}<text x="100" y="96" font-size="11" fill="#7d7b95">Total</text><text x="100" y="116" font-size="15" font-weight="800" fill="#1d1b2e">${fmt(sum)}</text></svg>
      <div class="legend" style="flex-direction:column;margin:0">${list.slice(0, 10).map((x, i) => `<span><i style="background:${PAL[i % PAL.length]}"></i>${esc(x.name)} &mdash; <b>${fmt(x.v)}</b> (${(x.v / sum * 100).toFixed(0)}%)</span>`).join("")}</div></div>`;
    requestAnimationFrame(() => requestAnimationFrame(() => $$("circle", el).forEach((c) => c.setAttribute("stroke-dasharray", `${Math.max(0, +c.dataset.len - 1.5)} ${c.dataset.c}`))));
    return;
  }
  const W = 720, H = 320, pl = 62, pr = 14, pt = 14, pb = 42, iw = W - pl - pr, ih = H - pt - pb, n = labels.length;
  const stacked = type === "stacked";
  const maxv = niceMax(Math.max(...(stacked ? labels.map((_, i) => series.reduce((a, s) => a + (s.values[i] || 0), 0)) : series.flatMap((s) => s.values)), 0));
  const y = (v) => pt + ih - (v / maxv) * ih, band = iw / n, cx = (i) => pl + band * i + band / 2;
  let g = "";
  for (let k = 0; k <= 5; k++) { const v = maxv * k / 5; g += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text x="${pl - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v, true)}</text>`; }
  const step = Math.ceil(n / 12);
  const xl = labels.map((l, i) => (i % step ? "" : `<text x="${cx(i)}" y="${H - 18}" text-anchor="middle">${esc(l)}</text>`)).join("");
  let body = "";
  if (type === "bar" || stacked) {
    const m = series.length, bw = Math.min(46, (band * 0.78) / (stacked ? 1 : m));
    series.forEach((s, si) => s.values.forEach((v, i) => {
      if (!v) return;
      let base = 0; if (stacked) for (let k = 0; k < si; k++) base += series[k].values[i] || 0;
      const x = stacked ? cx(i) - bw / 2 : cx(i) - (bw * m) / 2 + bw * si, top = y(base + v), hgt = y(base) - top;
      body += `<rect class="bar" x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${Math.max(1, hgt).toFixed(1)}" rx="4" fill="${PAL[si % PAL.length]}" style="animation-delay:${(i * 25 + si * 60)}ms"/>`;
    }));
  } else {
    series.forEach((s, si) => {
      const c = PAL[si % PAL.length], pts = s.values.map((v, i) => [cx(i), y(v)]);
      const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
      if (type === "area") body += `<path class="ar" d="${d} L${pts[n - 1][0]} ${y(0)} L${pts[0][0]} ${y(0)}Z" fill="${c}"/>`;
      body += `<path class="ln" pathLength="1" d="${d}" stroke="${c}"/>` + pts.map((p, i) => `<circle class="pt" cx="${p[0]}" cy="${p[1]}" r="${n > 40 ? 0 : 3.6}" fill="#fff" stroke="${c}" stroke-width="2" style="animation-delay:${600 + i * 20}ms"/>`).join("");
    });
  }
  const hover = labels.map((_, i) => `<rect x="${pl + band * i}" y="${pt}" width="${band}" height="${ih}" fill="transparent" data-i="${i}"/>`).join("");
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img"><g class="grid">${g}</g><g class="axis">${xl}</g>${body}<line id="gl" y1="${pt}" y2="${pt + ih}" stroke="#bbb" stroke-dasharray="4 3" opacity="0"/>${hover}</svg><div class="tip"></div>${legend}`;
  const tip = $(".tip", el), gl = $("#gl", el), svg = $("svg", el);
  svg.addEventListener("mousemove", (e) => {
    const t = e.target.closest("rect[data-i]"); if (!t) return;
    const i = +t.dataset.i, box = svg.getBoundingClientRect(), k = box.width / W;
    tip.innerHTML = `<b>${esc(labels[i])}</b><br>` + series.map((s, si) => `<span style="color:${PAL[si % PAL.length]}">&#9632;</span> ${esc(s.name)}: <b>${fmt(s.values[i] || 0)}</b>`).join("<br>");
    tip.style.opacity = 1; tip.style.left = Math.min(box.width - 170, cx(i) * k + 14) + "px"; tip.style.top = "20px";
    gl.setAttribute("x1", cx(i)); gl.setAttribute("x2", cx(i)); gl.setAttribute("opacity", 1);
  });
  svg.addEventListener("mouseleave", () => { tip.style.opacity = 0; gl.setAttribute("opacity", 0); });
}

/* ------------------------------------------------------------------ state + boot */
const st = { me: null, tab: "dash", from: "", to: "", preset: "month", rows: [], settings: null, partners: [], health: null, ratesPub: null };
const root = $("#app");

async function boot() {
  const me = await api("/api/admin/me");
  if (!me.ok) { root.innerHTML = `<div class="center"><div class="login"><h1>Admin unavailable</h1><p>${esc(me.error || "The backend is not connected yet.")}</p><p>Finish the backend steps in SETUP.md (D1 database + secrets), then reload.</p></div></div>`; return; }
  const who = await api("/api/me");
  if (!who.user) return loginScreen();
  if (!me.role) { root.innerHTML = `<div class="center"><div class="login"><h1>No access</h1><p>You are signed in as <b>${esc(who.user.email)}</b>, which is not an admin or an active pickup partner.</p><button class="btn" id="so">Sign out</button></div></div>`; $("#so").onclick = signOut; return; }
  st.me = { ...me, user: who.user };
  if (me.role === "partner") return partnerView();
  setPreset("month"); shell(); show("dash");
}
const signOut = async () => { await api("/api/logout", {}); location.reload(); };
function loginScreen() {
  root.innerHTML = `<div class="center"><div class="login"><h1>${esc(A.biz)} Admin</h1><p>Sign in with your authorised Google account.</p><div class="gbtn" id="gbtn"></div><div class="notice bad" id="gerr" style="display:none"></div><p style="font-size:.8rem">Only the owner and registered pickup partners can open this area.</p></div></div>`;
  if (!A.gid) { $("#gerr").style.display = "block"; $("#gerr").textContent = "Google client ID is not set in config.py (GOOGLE_CLIENT_ID) - see SETUP.md step 4."; return; }
  const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true;
  s.onload = () => { google.accounts.id.initialize({ client_id: A.gid, callback: async (r) => { const j = await api("/api/auth/google", { credential: r.credential }); if (j.ok) location.reload(); else { $("#gerr").style.display = "block"; $("#gerr").textContent = j.error || "Sign-in failed"; } } }); google.accounts.id.renderButton($("#gbtn"), { theme: "outline", size: "large", shape: "pill", text: "continue_with" }); };
  s.onerror = () => { $("#gerr").style.display = "block"; $("#gerr").textContent = "Could not load Google sign-in."; };
  document.head.append(s);
}

const TABS = [["dash", "\u{1F4CA}", "Dashboard"], ["book", "\u{1F4E6}", "Orders"], ["walk", "\u2795", "Create order"], ["scan", "\u{1F4F7}", "Scan pickup"], ["awb", "\u{1F3F7}\uFE0F", "AWB pool"], ["dlv", "\u{1F69A}", "Delhivery API"], ["cour", "\u{1F6E3}\uFE0F", "Courier partners"], ["rates", "\u{1F4B0}", "Rates"], ["wallet", "\u{1F45B}", "Wallet"], ["part", "\u{1F91D}", "Pickup partners"], ["gst", "\u{1F9FE}", "GST & Reports"], ["inbox", "\u{1F4E5}", "Inbox"], ["set", "\u2699\uFE0F", "Settings"]];
function shell() {
  root.innerHTML = `<div class="shell"><aside class="side"><div class="brand">${esc(A.biz)}<small>Admin &middot; ${esc(A.legal)}</small></div>${TABS.map(([k, i, n]) => `<button data-t="${k}">${i} ${n}</button>`).join("")}<div class="foot">${esc(st.me.user.email)}<br><a href="${A.base || ""}/" target="_blank">View website</a> &middot; <a href="#" id="so">Sign out</a></div></aside><main id="main"></main></div><div class="drawer" id="drawer"></div>`;
  $$(".side [data-t]").forEach((b) => (b.onclick = () => show(b.dataset.t)));
  $("#so").onclick = (e) => { e.preventDefault(); signOut(); };
}
function show(t) {
  st.tab = t; $$(".side [data-t]").forEach((b) => b.classList.toggle("on", b.dataset.t === t));
  ({ dash: viewDash, book: viewBookings, walk: viewWalk, part: viewPartners, rates: viewRates, awb: viewAwb, cour: viewCouriers, wallet: viewWallet, dlv: viewDlv, scan: viewScan, gst: viewGst, inbox: viewInbox, set: viewSettings })[t]();
}
const main = () => $("#main");

/* ------------------------------------------------------------------ date ranges + data */
function setPreset(p) {
  const t = istToday(), y = +t.slice(0, 4), m = +t.slice(5, 7); st.preset = p;
  if (p === "today") [st.from, st.to] = [t, t];
  else if (p === "7d") [st.from, st.to] = [addDays(t, -6), t];
  else if (p === "30d") [st.from, st.to] = [addDays(t, -29), t];
  else if (p === "month") [st.from, st.to] = [`${t.slice(0, 7)}-01`, t];
  else if (p === "lastmonth") { const d = new Date(Date.UTC(y, m - 2, 1)); const e = new Date(Date.UTC(y, m - 1, 0)); [st.from, st.to] = [d.toISOString().slice(0, 10), e.toISOString().slice(0, 10)]; }
  else if (p === "fy") { const s = m >= 4 ? y : y - 1; [st.from, st.to] = [`${s}-04-01`, t]; }
  else if (p === "year") [st.from, st.to] = [`${y}-01-01`, t];
}
async function load(all = true) {
  const j = await api(`/api/admin/bookings?from=${st.from}&to=${st.to}&status=${all ? "all" : "paid"}`);
  if (!j.ok) { toast(j.error || "Could not load"); return []; }
  st.rows = j.bookings.map((b) => ({ ...b, date: b.invoice_date || b.bdate, gst: (b.cgst || 0) + (b.sgst || 0) + (b.igst || 0), net: (b.margin || 0) - (b.partner_commission || 0) - (b.gateway_fee || 0), paid: b.status === "paid" || b.status === "refunded" }));
  return st.rows;
}
function rangeBar(onChange) {
  const P = [["today", "Today"], ["7d", "7 days"], ["30d", "30 days"], ["month", "This month"], ["lastmonth", "Last month"], ["fy", "This FY"], ["year", "This year"], ["custom", "Custom"]];
  return `<div class="card"><div class="row"><div class="chips" id="presets">${P.map(([k, n]) => `<button class="chip ${st.preset === k ? "on" : ""}" data-p="${k}">${n}</button>`).join("")}</div><div><label>From</label><input type="date" id="rf" value="${st.from}"></div><div><label>To</label><input type="date" id="rt" value="${st.to}"></div><button class="btn sm" id="rgo">Apply</button></div></div>`;
}
function bindRange(cb) {
  $$("#presets .chip").forEach((c) => (c.onclick = () => { if (c.dataset.p !== "custom") { setPreset(c.dataset.p); cb(); } else { st.preset = "custom"; $$("#presets .chip").forEach((x) => x.classList.toggle("on", x === c)); } }));
  $("#rgo").onclick = () => { st.from = $("#rf").value || st.from; st.to = $("#rt").value || st.to; st.preset = "custom"; cb(); };
}

/* ------------------------------------------------------------------ dashboard */
const METRICS = { count: ["Bookings (count)", (r) => 1, "n"], total: ["Customer paid (incl GST)", (r) => r.total, "m"], taxable: ["Revenue (excl GST)", (r) => r.taxable, "m"], gst: ["GST collected", (r) => r.gst, "m"], cost: ["Courier cost", (r) => r.cost, "m"], margin: ["Gross margin", (r) => r.margin, "m"], com: ["Partner commission", (r) => r.partner_commission || 0, "m"], net: ["Net profit (est.)", (r) => r.net, "m"], weight: ["Weight (kg)", (r) => Number(r.weight) || 0, "n"] };
const SPLITS = { none: ["No split", null], courier: ["By courier", (r) => r.courier_name], partner: ["By partner", (r) => r.partner_name || "(unassigned)"], to_state: ["By destination state", (r) => r.to_state], from_state: ["By pickup state", (r) => r.from_state], mode: ["By mode (air/surface)", (r) => r.mode], source: ["By source (online/walk-in)", (r) => r.source], status: ["By shipment status", (r) => STAT[r.ship_status] || r.ship_status], gsttype: ["By GST type (intra/inter)", (r) => (r.tax_type === "intra" ? "CGST+SGST" : "IGST")] };
async function viewDash() {
  const cfg = store.get("ssc_chart", { metric: "taxable", split: "none", type: "area", group: "auto" });
  main().innerHTML = `<h1>Dashboard</h1><p class="sub">Business at a glance. Pick a period, then build the chart you want.</p>${rangeBar()}<div id="kp" class="kpis"></div>
  <div class="card"><div class="row"><div><label>Metric</label><select id="cm">${Object.entries(METRICS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("")}</select></div><div><label>Split</label><select id="cs">${Object.entries(SPLITS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("")}</select></div>
  <div><label>Chart</label><select id="ct">${[["area", "Area"], ["line", "Line"], ["bar", "Bars"], ["stacked", "Stacked bars"], ["donut", "Donut"], ["hbar", "Ranked bars"]].map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></div><div><label>Group by</label><select id="cg"><option value="auto">Auto</option><option value="day">Day</option><option value="month">Month</option><option value="year">Year</option></select></div></div>
  <div class="chartbox" id="cbox" style="margin-top:12px"></div></div>
  <div class="grid2"><div class="card"><h3>Revenue by courier</h3><div id="c1"></div></div><div class="card"><h3>Top destination states</h3><div id="c2"></div></div></div>
  <div class="grid2"><div class="card"><h3>Bookings by shipment status</h3><div id="c3"></div></div><div class="card"><h3>Online vs walk-in</h3><div id="c4"></div></div></div>`;
  $("#cm").value = cfg.metric; $("#cs").value = cfg.split; $("#ct").value = cfg.type; $("#cg").value = cfg.group;
  bindRange(refresh);
  ["cm", "cs", "ct", "cg"].forEach((id) => ($("#" + id).onchange = () => { store.set("ssc_chart", { metric: $("#cm").value, split: $("#cs").value, type: $("#ct").value, group: $("#cg").value }); draw(); }));
  async function refresh() { await load(true); viewDashBody(); }
  await refresh();
  function viewDashBody() { setRange(); kpis(); draw(); mini(); }
  function setRange() { $("#rf").value = st.from; $("#rt").value = st.to; $$("#presets .chip").forEach((c) => c.classList.toggle("on", c.dataset.p === st.preset)); }
  function kpis() {
    const p = st.rows.filter((r) => r.status === "paid"), s = (f) => p.reduce((a, r) => a + f(r), 0);
    const unpaid = st.rows.filter((r) => r.status === "created").length, noPartner = p.filter((r) => !r.partner_id && !["delivered", "cancelled"].includes(r.ship_status)).length, open = p.filter((r) => !["delivered", "cancelled", "rto"].includes(r.ship_status)).length;
    const cards = [["Paid bookings", p.length, "n", "#5b3df5", `${unpaid} unpaid attempts`], ["Revenue (excl GST)", s((r) => r.taxable), "m", "#12b886", "taxable value"], ["GST collected", s((r) => r.gst), "m", "#2f9bff", "to be deposited"], ["Customer paid", s((r) => r.total), "m", "#ff7a1a", "incl GST"],
      ["Gross margin", s((r) => r.margin), "m", "#8a63ff", "revenue - courier cost"], ["Net profit (est.)", s((r) => r.net), "m", "#e8368f", "after partner + gateway fee"], ["Open shipments", open, "n", "#f5b700", `${noPartner} without partner`]];
    $("#kp").innerHTML = cards.map(([t, v, k, c, sub], i) => `<div class="kpi" style="--c:${c};animation-delay:${i * 60}ms"><small>${t}</small><b data-v="${v}" data-k="${k}">0</b><i>${sub}</i></div>`).join("");
    $$("#kp b").forEach((b) => { const to = +b.dataset.v, k = b.dataset.k, t0 = performance.now(); const f = (t) => { const x = Math.min(1, (t - t0) / 800), e = 1 - (1 - x) ** 3, v = to * e; b.textContent = k === "n" ? Math.round(v).toLocaleString("en-IN") : inrShort(v); if (x < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  }
  function bucket(d, g) { return g === "year" ? d.slice(0, 4) : g === "month" ? d.slice(0, 7) : d; }
  function draw() {
    const c = { metric: $("#cm").value, split: $("#cs").value, type: $("#ct").value, group: $("#cg").value };
    const [mname, mf, mk] = METRICS[c.metric], sp = SPLITS[c.split][1], fmt = (v, axis) => (mk === "n" ? (axis ? String(Math.round(v)) : Math.round(v).toLocaleString("en-IN")) : inrShort(v));
    const base = st.rows.filter((r) => r.status === "paid" || (c.metric === "count" && r.status === "refunded"));
    let g = c.group; if (g === "auto") { const days = (Date.parse(st.to) - Date.parse(st.from)) / 864e5; g = days > 800 ? "year" : days > 100 ? "month" : "day"; }
    const asTime = c.type === "area" || c.type === "line" || c.type === "bar" || c.type === "stacked";
    if (!asTime) { // donut / ranked bars: totals per split (or per period if no split)
      const keyf = sp || ((r) => bucket(r.date, g)), m = new Map(); base.forEach((r) => m.set(keyf(r), (m.get(keyf(r)) || 0) + mf(r)));
      const labels = [...m.keys()]; return chart($("#cbox"), { type: c.type, labels, series: [{ name: mname, values: labels.map((l) => m.get(l)) }], fmt });
    }
    const keys = [...new Set(base.map((r) => bucket(r.date, g)))].sort();
    // fill gaps for day/month so the line is continuous
    const all = []; if (g === "day") { for (let d = st.from; d <= st.to && all.length < 800; d = addDays(d, 1)) all.push(d); } else if (g === "month") { let [y, m] = [+st.from.slice(0, 4), +st.from.slice(5, 7)]; while (`${y}-${String(m).padStart(2, "0")}` <= st.to.slice(0, 7)) { all.push(`${y}-${String(m).padStart(2, "0")}`); if (++m > 12) { m = 1; y++; } } } else all.push(...keys);
    const labels = all.length ? all : keys;
    let names = ["" ]; if (sp) { const t = new Map(); base.forEach((r) => t.set(sp(r), (t.get(sp(r)) || 0) + mf(r))); names = [...t.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]); if (names.length > 6) names = [...names.slice(0, 6), "Other"]; }
    const series = names.map((n) => ({ name: n || mname, values: labels.map(() => 0) }));
    base.forEach((r) => { const i = labels.indexOf(bucket(r.date, g)); if (i < 0) return; let si = 0; if (sp) { si = names.indexOf(sp(r)); if (si < 0) si = names.length - 1; } series[si].values[i] += mf(r); });
    chart($("#cbox"), { type: c.type, labels: labels.map((l) => (g === "day" ? l.slice(5) : l)), series, fmt });
  }
  function mini() {
    const p = st.rows.filter((r) => r.status === "paid"), agg = (kf, vf) => { const m = new Map(); p.forEach((r) => m.set(kf(r), (m.get(kf(r)) || 0) + vf(r))); const l = [...m.keys()]; return { labels: l, series: [{ name: "v", values: l.map((k) => m.get(k)) }] }; };
    chart($("#c1"), { type: "donut", ...agg((r) => r.courier_name, (r) => r.taxable), fmt: inrShort });
    chart($("#c2"), { type: "hbar", ...agg((r) => r.to_state, (r) => 1), fmt: (v) => Math.round(v) });
    chart($("#c3"), { type: "hbar", ...agg((r) => STAT[r.ship_status] || r.ship_status, () => 1), fmt: (v) => Math.round(v) });
    chart($("#c4"), { type: "donut", ...agg((r) => (r.source === "online" ? "Online" : "Walk-in"), () => 1), fmt: (v) => Math.round(v) });
  }
}

/* ------------------------------------------------------------------ orders (status tabs like a carrier panel) */
const OPEN_DONE = ["delivered", "cancelled", "rto"];
const ORDER_TABS = [
  ["all", "All", () => true],
  ["pending", "Pending AWB", (x) => x.status === "paid" && !x.awb && !OPEN_DONE.includes(x.ship_status)],
  ["ready", "Ready for pickup", (x) => x.status === "paid" && x.awb && ["booked", "assigned"].includes(x.ship_status)],
  ["transit", "In transit", (x) => x.status === "paid" && ["picked_up", "in_transit", "out_for_delivery"].includes(x.ship_status)],
  ["delivered", "Delivered", (x) => x.status === "paid" && x.ship_status === "delivered"],
  ["rto", "RTO", (x) => x.status === "paid" && x.ship_status === "rto"],
  ["cancelled", "Cancelled", (x) => x.status === "refunded" || x.ship_status === "cancelled"],
  ["unpaid", "Unpaid", (x) => x.status === "created"],
  ["nopartner", "No partner", (x) => x.status === "paid" && !x.partner_id && !OPEN_DONE.includes(x.ship_status)],
];
async function viewBookings() {
  let tab = st.orderTab || "all"; const picked = new Set();
  main().innerHTML = `<div class="row" style="justify-content:space-between;align-items:center"><h1>Orders</h1><div class="row"><button class="btn ghost sm" id="ocsv" type="button">Download CSV</button><button class="btn ghost sm" id="osync" type="button">Sync Delhivery status</button><button class="btn sm" id="onew" type="button">+ Create order</button></div></div>
  <p class="sub">Click an order for AWB, label, partner, status, refund and messages. Tick orders to print their labels together.</p>${rangeBar()}
  <div class="chips" id="otabs"></div>
  <div class="card"><div class="row"><div class="grow"><label>Search (several AWBs / IDs can be pasted, separated by spaces or commas)</label><input id="bq" placeholder="AWB, ref, name, phone, invoice, PIN" style="width:100%"></div><div><label>Courier</label><select id="bc"><option value="">All couriers</option></select></div></div></div>
  <p><button class="btn ghost sm" id="olab" type="button" disabled>Print labels (0)</button></p><div id="bt"></div>`;
  const shown = () => {
    const q = $("#bq").value.toLowerCase().trim(), cr = $("#bc").value, test = ORDER_TABS.find((t) => t[0] === tab)[2];
    const terms = q.split(/[\s,;]+/).filter(Boolean), many = terms.length > 1 && terms.every((t) => t.length >= 6);
    return st.rows.filter((x) => {
      if (cr && x.courier_name !== cr) return false;
      if (many) return terms.some((t) => String(x.awb || "").toLowerCase() === t || String(x.ref).toLowerCase() === t);
      if (q) return [x.ref, x.customer_name, x.customer_phone, x.receiver_name, x.awb, x.invoice_no, x.from_pin, x.to_pin, x.courier_name].join(" ").toLowerCase().includes(q);
      return test(x);                     // a search looks across every status
    });
  };
  const btnState = () => { $("#olab").textContent = `Print labels (${picked.size})`; $("#olab").disabled = !picked.size; };
  function render() {
    $("#otabs").innerHTML = ORDER_TABS.map(([k, n, f]) => `<button type="button" class="chip ${k === tab ? "on" : ""}" data-k="${k}">${n} <b>${st.rows.filter(f).length}</b></button>`).join("");
    $$("#otabs [data-k]").forEach((b) => (b.onclick = () => { tab = st.orderTab = b.dataset.k; picked.clear(); $("#bq").value = ""; render(); }));
    const r = shown();
    $("#bt").innerHTML = `<div class="tw"><table><thead><tr><th><input type="checkbox" id="oall" aria-label="Select all"></th><th>Order &amp; AWB</th><th>Date / pickup</th><th>State</th><th>Pickup &amp; delivery</th><th>Courier</th><th class="r">Amount</th><th>Partner</th></tr></thead><tbody>${r.map((x) => `<tr class="click" data-r="${esc(x.ref)}"><td><input type="checkbox" class="osel" value="${esc(x.ref)}" ${picked.has(x.ref) ? "checked" : ""} ${x.invoice_no ? "" : "disabled"}></td><td><b>${esc(x.ref)}</b><br><small>${esc(x.awb || "AWB pending")}</small></td><td>${esc(x.date)}<br><small>${esc(x.pickup_date || "")}</small></td><td>${statTag(x)}</td><td>${esc(x.customer_name)} &middot; ${esc(x.from_pin)}<br><small>&rarr; ${esc(x.receiver_name)} &middot; ${esc(x.to_pin)} ${esc(x.to_state)}</small></td><td>${esc(x.courier_name)}<br><small>${esc(x.mode || x.service_label)} &middot; ${esc(x.zone)}</small></td><td class="r">${inr(x.total)}<br><small>${esc(x.payment_mode || "")}</small></td><td>${esc(x.partner_name || "-")}</td></tr>`).join("") || '<tr><td colspan="8">No orders here for this period.</td></tr>'}</tbody></table></div><p class="sub">${r.length} shown</p>`;
    $$("#bt tr.click").forEach((tr) => (tr.onclick = (e) => { if (e.target.closest("input")) return; openBooking(st.rows.find((x) => x.ref === tr.dataset.r)); }));
    $$("#bt .osel").forEach((c) => (c.onchange = () => { c.checked ? picked.add(c.value) : picked.delete(c.value); btnState(); }));
    $("#oall").onchange = (e) => { $$("#bt .osel:not(:disabled)").forEach((c) => { c.checked = e.target.checked; c.checked ? picked.add(c.value) : picked.delete(c.value); }); btnState(); };
    btnState();
  }
  async function go() {
    await load(true); $("#rf").value = st.from; $("#rt").value = st.to;
    const cur = $("#bc").value; $("#bc").innerHTML = '<option value="">All couriers</option>' + [...new Set(st.rows.map((x) => x.courier_name))].map((n) => `<option>${esc(n)}</option>`).join(""); $("#bc").value = cur; render();
  }
  bindRange(go); $("#bq").oninput = render; $("#bc").onchange = render;
  $("#onew").onclick = () => show("walk");
  $("#olab").onclick = () => window.open(`${API}/api/admin/labels?refs=${[...picked].slice(0, 40).map(encodeURIComponent).join(",")}`, "_blank");
  $("#ocsv").onclick = () => {
    const cols = ["ref", "awb", "date", "pickup_date", "status", "ship_status", "courier_name", "service_label", "customer_name", "customer_phone", "from_pin", "receiver_name", "receiver_phone", "to_pin", "to_state", "weight", "declared", "total", "invoice_no", "partner_name"];
    const cell = (v) => { let t = String(v ?? ""); if (/^[=+\-@]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };
    const lines = [cols.join(","), ...shown().map((x) => cols.map((c) => cell(c === "total" ? (x.total / 100).toFixed(2) : x[c])).join(","))];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv" })); a.download = `orders-${st.from}-to-${st.to}.csv`; a.click();
  };
  $("#osync").onclick = async () => { const b = $("#osync"); b.disabled = true; const j = await api("/api/admin/dlv-sync", {}); toast(j.ok ? `Checked ${j.checked}, updated ${j.changed}${j.errors.length ? ", " + j.errors.length + " failed" : ""}` : j.error || "Failed"); b.disabled = false; if (j.ok) go(); };
  await go();
}
async function openBooking(b) {
  if (!st.partners.length) st.partners = (await api("/api/admin/partners")).partners || [];
  const d = $("#drawer"); d.classList.add("open");
  const det = await api("/api/admin/booking?ref=" + encodeURIComponent(b.ref));
  const wa = (t) => `https://wa.me/91${b.customer_phone}?text=${encodeURIComponent(t)}`;
  const trk = `${A.site}/track/?ref=${b.ref}`;
  d.innerHTML = `<div class="row" style="justify-content:space-between"><h2>${esc(b.ref)}</h2><button class="btn ghost sm" id="dx">Close</button></div><p>${statTag(b)} ${b.invoice_no ? `<span class="tag pri">${esc(b.invoice_no)}</span>` : ""}</p>
  <dl class="dl"><dt>Courier</dt><dd>${esc(b.courier_name)} - ${esc(b.service_label)} (${esc(b.zone)}, ${esc(b.weight)} kg)</dd><dt>Route</dt><dd>${esc(b.from_pin)} ${esc(b.from_state)} &rarr; ${esc(b.to_pin)} ${esc(b.to_state)}</dd><dt>Pickup</dt><dd>${esc(b.pickup_date)} ${esc(b.slot)}</dd>
  <dt>Sender</dt><dd>${esc(b.customer_name)}, ${esc(b.customer_phone)}, ${esc(b.customer_email)}${b.customer_gstin ? "<br>GSTIN " + esc(b.customer_gstin) : ""}<br>${esc(b.customer_address)}</dd><dt>Receiver</dt><dd>${esc(b.receiver_name)}, ${esc(b.receiver_phone)} ${esc(b.receiver_email || "")}<br>${esc(b.receiver_address)}</dd>
  <dt>Content</dt><dd>${esc(b.content_type)}, declared Rs ${esc(b.declared)}${b.ewaybill ? ", E-way bill " + esc(b.ewaybill) : ""}</dd><dt>Customer paid</dt><dd><b>${inr(b.total)}</b> (GST ${inr(b.gst || (b.cgst + b.sgst + b.igst))}) &middot; ${esc(b.payment_mode)} ${esc(b.payment_id || "")}</dd>
  <dt>Our cost</dt><dd>${inr(b.cost)} &middot; margin <b>${inr(b.margin)}</b> &middot; partner ${inr(b.partner_commission)} &middot; gateway fee (est.) ${inr(b.gateway_fee)}</dd></dl>
  ${b.status === "created" ? '<div class="notice warn">Not paid yet - status updates unlock after payment.</div>' : `<div class="card" style="margin-top:12px"><h3>Update shipment</h3><div class="row"><div><label>Status</label><select id="ds">${Object.entries(STAT).map(([k, n]) => `<option value="${k}" ${b.ship_status === k ? "selected" : ""}>${n}</option>`).join("")}</select></div><div class="grow"><label>AWB / waybill</label><input id="da" value="${esc(b.awb || "")}" style="width:100%"></div></div>
  <div class="row" style="margin-top:8px"><div class="grow"><label>Pickup partner</label><select id="dp" style="width:100%"><option value="">(none)</option>${st.partners.map((p) => `<option value="${p.id}" ${b.partner_id === p.id ? "selected" : ""}>${esc(p.name)} (${p.commission_pct}%)</option>`).join("")}</select></div><div class="grow"><label>Note to customer (optional)</label><input id="dn" style="width:100%"></div></div>
  <p><button class="btn" id="dsave">Save &amp; notify customer</button> ${b.awb ? "" : '<button class="btn ghost" id="dallot" type="button">Allot AWB automatically</button>'}</p></div>`}
  <div class="row"><a class="btn ghost sm" target="_blank" rel="noopener" href="${wa(`Hello ${b.customer_name}, update for your ${A.biz} booking ${b.ref}${b.awb ? " (AWB " + b.awb + ")" : ""}: ${STAT[b.ship_status] || ""}. Track: ${trk}`)}">WhatsApp customer</a>
  ${b.invoice_no ? `<a class="btn ghost sm" target="_blank" href="${API}/api/invoice?ref=${esc(b.ref)}&t=${esc(det.invoiceToken)}">Invoice</a> <a class="btn ghost sm" target="_blank" href="${API}/api/label?ref=${esc(b.ref)}&t=${esc(det.invoiceToken)}">Label + invoice</a>` : ""}${b.cn_no ? `<a class="btn ghost sm" target="_blank" href="${API}/api/invoice?ref=${esc(b.ref)}&t=${esc(det.invoiceToken)}&cn=1">Credit note</a>` : ""}
  ${b.status === "paid" ? '<button class="btn bad sm" id="drefund">Cancel &amp; refund</button>' : ""}</div>
  <h3>Timeline</h3><ul class="tl">${(det.events || []).map((e) => `<li><b>${esc(STAT[e.status] || e.status)}</b> <small>${esc(String(e.at).slice(0, 16).replace("T", " "))} &middot; ${esc(e.by)}</small><br>${esc(e.note)}</li>`).join("")}</ul>
  <h3>Messages sent</h3><ul class="tl">${(det.notifs || []).map((n) => `<li>${n.ok ? "\u2705" : "\u26A0\uFE0F"} ${esc(n.channel)} &rarr; ${esc(n.recipient)} <small>${esc(String(n.at).slice(0, 16).replace("T", " "))} ${esc(n.info)}</small></li>`).join("") || "<li>None logged yet</li>"}</ul>`;
  $("#dx").onclick = () => d.classList.remove("open");
  const save = $("#dsave");
  if (save) save.onclick = async () => { save.disabled = true; const j = await api("/api/admin/booking-update", { ref: b.ref, ship_status: $("#ds").value, awb: $("#da").value, partner_id: $("#dp").value ? +$("#dp").value : null, note: $("#dn").value }); toast(j.ok ? "Saved and customer notified" : j.error || "Failed"); if (j.ok) { d.classList.remove("open"); show(st.tab); } save.disabled = false; };
  const al = $("#dallot");
  if (al) al.onclick = async () => { al.disabled = true; const j = await api("/api/admin/awb-allot", { ref: b.ref }); toast(j.ok ? "AWB " + j.awb + " allotted - customer, partner and you are notified" : j.error || "Failed"); if (j.ok) { d.classList.remove("open"); show(st.tab); } al.disabled = false; };
  const rf = $("#drefund");
  if (rf) rf.onclick = async () => { const reason = prompt("Reason for cancellation/refund (shown on the credit note):", "Cancelled by customer before pickup"); if (reason === null) return; if (!confirm(`Refund ${inr(b.total)} for ${b.ref}? A credit note will be issued. This cannot be undone.`)) return; const j = await api("/api/admin/refund", { ref: b.ref, reason }); toast(j.ok ? "Refunded - credit note " + j.cn : j.error || "Failed"); if (j.ok) { d.classList.remove("open"); show(st.tab); } };
}

/* ------------------------------------------------------------------ walk-in booking */
async function viewWalk() {
  const pub = (await (await fetch(API + "/api/rates")).json().catch(() => ({}))).rates;
  if (!pub) { main().innerHTML = '<h1>Walk-in booking</h1><div class="notice bad">Could not load rates.</div>'; return; }
  main().innerHTML = `<h1>Walk-in / phone booking</h1><p class="sub">Book for a customer at your counter. It gets a proper GST invoice, partner routing and customer messages, and appears in all reports. Customer pays you directly (cash / UPI / bank).</p>
  <form id="wf" class="card"><div class="grid3"><div><label>Pickup PIN</label><input name="fromPin" maxlength="6" value="${esc(A.pin || "125033")}"></div><div><label>Delivery PIN</label><input name="toPin" maxlength="6"></div><div><label>Weight (kg)</label><input name="weight"></div>
  <div><label>L (cm)</label><input name="l"></div><div><label>B (cm)</label><input name="b"></div><div><label>H (cm)</label><input name="h"></div><div><label>Declared value (Rs)</label><input name="declared"></div><div><label>Content</label><input name="contentType" value="other"></div><div><label>E-way bill (if needed)</label><input name="ewayBill" maxlength="12"></div></div>
  <label style="margin-top:8px"><input type="checkbox" name="insurance"> Add insurance</label><h3 style="margin-top:12px">Courier</h3><div id="wo"><div class="notice">Enter PINs and weight.</div></div><input type="hidden" name="service">
  <div class="grid2"><div><h3>Sender (pays)</h3><div class="pg" style="grid-template-columns:1fr 1fr"><input name="sName" placeholder="Name"><input name="sPhone" placeholder="Mobile"><input name="sEmail" placeholder="E-mail (required)"><input name="sGstin" placeholder="GSTIN (optional)" maxlength="15"></div><textarea name="sAddr" rows="2" placeholder="Pickup address"></textarea></div>
  <div><h3>Receiver</h3><div class="pg" style="grid-template-columns:1fr 1fr"><input name="rName" placeholder="Name"><input name="rPhone" placeholder="Mobile"><input name="rEmail" placeholder="E-mail (optional)"></div><textarea name="rAddr" rows="2" placeholder="Delivery address"></textarea></div></div>
  <div class="row" style="margin-top:10px"><div><label>Pickup date</label><input type="date" name="pickupDate" value="${istToday()}"></div><div><label>Slot</label><select name="slot">${(pub.slots || A.slots || ["10:00 AM - 1:00 PM", "1:00 PM - 4:00 PM", "4:00 PM - 7:00 PM"]).map((s) => `<option>${esc(s)}</option>`).join("")}</select></div><div><label>Payment received by</label><select name="pay"><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank transfer</option></select></div><div><label>Payment reference</label><input name="payRef" placeholder="UPI txn id (optional)"></div></div>
  <p><button class="btn" type="submit" id="wsub">Create booking &amp; invoice</button></p><div id="wmsg"></div></form>`;
  const f = $("#wf"); let res = { offers: [] };
  const run = () => {
    const v = Object.fromEntries(new FormData(f).entries());
    res = quoteAll(pub, { fromPin: v.fromPin, toPin: v.toPin, weight: v.weight, l: v.l, b: v.b, h: v.h, declared: v.declared, insurance: !!v.insurance, gstin: v.sGstin }, A.state);
    let sel = f.service.value; if (!res.offers.some((o) => o.service === sel)) sel = res.offers[0]?.service || ""; f.service.value = sel;
    $("#wo").innerHTML = res.offers.length ? res.offers.map((o) => `<label class="offer ${o.service === sel ? "on" : ""}"><input type="radio" name="offer" value="${esc(o.service)}" ${o.service === sel ? "checked" : ""}><span><b>${esc(o.courierName)}</b> ${esc(o.serviceLabel)} <small>${esc(o.eta)}</small> ${o.tag ? `<span class="tag pri">${o.tag}</span>` : ""}</span><b class="p">${inr(o.total)}</b></label>`).join("") : `<div class="notice">${esc(res.skipped[0]?.reason || "Enter PINs and weight.")}</div>`;
  };
  f.addEventListener("input", (e) => { if (e.target.name === "offer") f.service.value = e.target.value; run(); }); run();
  f.onsubmit = async (e) => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(f).entries());
    if (!v.service) return toast("Choose a courier first");
    const btn = $("#wsub"); btn.disabled = true;
    const j = await api("/api/admin/manual-booking", { service: v.service, fromPin: v.fromPin, toPin: v.toPin, weight: Number(v.weight), l: +v.l || 0, b: +v.b || 0, h: +v.h || 0, declared: +v.declared || 0, insurance: !!v.insurance, contentType: v.contentType, ewayBill: v.ewayBill, ewayBillLater: !v.ewayBill, pickupDate: v.pickupDate, slot: v.slot, payment_mode: v.pay, payment_ref: v.payRef,
      sender: { name: v.sName, phone: v.sPhone, email: v.sEmail, address: v.sAddr, gstin: (v.sGstin || "").toUpperCase() }, receiver: { name: v.rName, phone: v.rPhone, email: v.rEmail, address: v.rAddr } });
    btn.disabled = false;
    $("#wmsg").innerHTML = j.ok ? `<div class="notice ok">Created <b>${esc(j.ref)}</b> &middot; invoice ${esc(j.invoice_no)} &middot; <a target="_blank" href="${API}/api/invoice?ref=${esc(j.ref)}&t=${esc(j.invoiceToken)}">Open invoice</a> &middot; <a target="_blank" href="${API}/api/label?ref=${esc(j.ref)}&t=${esc(j.invoiceToken)}">Print label</a></div>` : `<div class="notice bad">${esc(j.error || "Failed")}</div>`;
    if (j.ok) { f.reset(); run(); }
  };
}

/* ------------------------------------------------------------------ partners */
async function viewPartners() {
  const j = await api("/api/admin/partners"); st.partners = j.partners || [];
  main().innerHTML = `<h1>Local pickup partners</h1><p class="sub">Each paid booking goes to the active partner whose <b>PIN prefix</b> best matches the sender PIN (longest match wins), else a partner covering the state (use <code>*</code> for all-India fallback). Partners sign in here with their Google e-mail to update pickups.</p>
  <div class="card"><div class="tw"><table><thead><tr><th>Name</th><th>Phone</th><th>E-mail (login)</th><th>PIN prefixes</th><th>States</th><th class="r">Commission</th><th>Active</th><th></th></tr></thead><tbody>${st.partners.map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(p.phone)}</td><td>${esc(p.email)}</td><td style="white-space:normal;max-width:220px">${esc(p.pins)}</td><td>${esc(p.states)}</td><td class="r">${p.commission_pct}%</td><td>${p.active ? "Yes" : "No"}</td><td><button class="btn ghost sm" data-e="${p.id}">Edit</button></td></tr>`).join("") || '<tr><td colspan="8">No partners yet. Add yourself first (e.g. PIN prefixes 1250, 1251 for Hansi/Hisar) so local bookings reach you.</td></tr>'}</tbody></table></div></div>
  <div class="card" id="pf"></div>`;
  $$("[data-e]").forEach((b) => (b.onclick = () => form(st.partners.find((p) => p.id === +b.dataset.e))));
  form(null);
  function form(p) {
    p = p || { active: 1, commission_pct: 30 };
    $("#pf").innerHTML = `<h3>${p.id ? "Edit partner" : "Add partner"}</h3><div class="grid3"><div><label>Name / shop</label><input id="pn" value="${esc(p.name || "")}"></div><div><label>Mobile</label><input id="pp" value="${esc(p.phone || "")}"></div><div><label>Google e-mail (login + notifications)</label><input id="pe" value="${esc(p.email || "")}"></div>
    <div><label>Telegram chat ID (optional)</label><input id="pt" value="${esc(p.telegram_chat || "")}"></div><div><label>Commission % of our margin</label><input id="pc" type="number" step="0.5" min="0" max="100" value="${p.commission_pct}"></div><div><label><input type="checkbox" id="pa" ${p.active ? "checked" : ""}> Active</label></div></div>
    <label style="margin-top:8px">PIN prefixes served (comma separated, 2-6 digits)</label><textarea id="pz" rows="2">${esc(p.pins || "")}</textarea><label>States covered (comma separated, or *)</label><input id="ps" style="width:100%" value="${esc(p.states || "")}"><label>Notes</label><input id="po" style="width:100%" value="${esc(p.notes || "")}">
    <p><button class="btn" id="psv">Save partner</button> ${p.id ? '<button class="btn bad" id="pdel">Delete</button> <button class="btn ghost" id="pnew">New</button>' : ""}</p>`;
    $("#psv").onclick = async () => { const r = await api("/api/admin/partner-save", { id: p.id, name: $("#pn").value, phone: $("#pp").value, email: $("#pe").value, telegram_chat: $("#pt").value, commission_pct: $("#pc").value, active: $("#pa").checked, pins: $("#pz").value, states: $("#ps").value, notes: $("#po").value }); toast(r.ok ? "Saved" : r.error || "Failed"); if (r.ok) viewPartners(); };
    if (p.id) { $("#pdel").onclick = async () => { if (confirm("Delete this partner? Past bookings keep their partner name.")) { await api("/api/admin/partner-delete", { id: p.id }); viewPartners(); } }; $("#pnew").onclick = () => form(null); }
  }
}

/* ------------------------------------------------------------------ couriers & rates */
const ZN = ["city", "state", "metro", "national", "special"];
async function viewRates() {
  const s = await api("/api/admin/settings"); if (!s.ok) { main().innerHTML = `<div class="notice bad">${esc(s.error)}</div>`; return; }
  st.settings = s; const R = JSON.parse(JSON.stringify(s.rates));
  main().innerHTML = `<h1>Rates</h1><p class="sub">The zone rates below are <b>your buy rates</b> (what the courier / aggregator charges you, per 500 g: first slab + each additional slab). Customers pay buy rate + <b>markup %</b>, plus fuel, pickup fee and GST. Changes go live for new quotes immediately.</p>
  <div class="card"><h3>Global charges</h3><div class="row">${[["gst_percent", "GST %"], ["fuel_percent", "Fuel surcharge %"], ["pickup_fee", "Pickup fee (Rs)"], ["insurance_percent", "Insurance %"], ["insurance_min", "Insurance min (Rs)"], ["ewb_threshold", "E-way bill above (Rs)"], ["max_declared_value", "Max declared (Rs)"]].map(([k, n]) => `<div><label>${n}</label><input type="number" step="any" data-g="${k}" value="${R[k]}" style="width:120px"></div>`).join("")}</div>
  <div class="row" style="margin-top:10px"><div><label>Set markup % on ALL couriers</label><input type="number" id="mall" style="width:100px" placeholder="e.g. 12"></div><button class="btn ghost sm" id="mapply">Apply to all</button><button class="btn ghost sm" id="addoffer">+ Add courier option</button></div></div><div id="rl"></div>
  <p><button class="btn" id="rsave">Save all rates</button> <button class="btn ghost" id="rreset">Reset to built-in sample sheet</button></p>`;
  const draw = () => {
    $("#rl").innerHTML = Object.entries(R.services).map(([id, o]) => `<div class="rate ${o.active === false ? "off" : ""}" data-id="${esc(id)}"><h4><label style="margin:0"><input type="checkbox" data-f="active" ${o.active === false ? "" : "checked"}> Active</label> <span>${esc(o.courier_name)} &mdash; <input data-f="label" value="${esc(o.label)}" style="width:210px"></span> <span class="tag">${esc(id)}</span> <button class="btn bad sm" data-del="${esc(id)}">Remove</button></h4>
      <div class="row">${[["courier_name", "Courier", 130, "text"], ["mode", "Mode (air/surface)", 110, "text"], ["markup_pct", "Markup %", 80, "number"], ["min_weight", "Min kg", 70, "number"], ["max_weight", "Max kg", 70, "number"], ["divisor", "Volumetric divisor", 90, "number"], ["eta", "ETA text", 170, "text"], ["eta_days", "ETA days", 70, "number"]].map(([k, n, w, t]) => `<div><label>${n}</label><input data-f="${k}" type="${t}" step="any" value="${esc(o[k] ?? "")}" style="width:${w}px"></div>`).join("")}</div>
      <div class="zg">${ZN.map((z) => `<div><small>${z} - first / extra 500 g</small><input data-z="${z}" data-i="0" type="number" step="any" value="${o.zones[z][0]}"><input data-z="${z}" data-i="1" type="number" step="any" value="${o.zones[z][1]}"><div class="cp">customer: \u20B9${(o.zones[z][0] * (1 + (+o.markup_pct || 0) / 100)).toFixed(0)} / \u20B9${(o.zones[z][1] * (1 + (+o.markup_pct || 0) / 100)).toFixed(0)}</div></div>`).join("")}</div></div>`).join("");
    $$("#rl .rate").forEach((card) => {
      const o = R.services[card.dataset.id];
      $$("[data-f]", card).forEach((i) => (i.onchange = () => { const k = i.dataset.f; o[k] = i.type === "checkbox" ? i.checked : i.type === "number" ? Number(i.value) : i.value; if (k === "markup_pct" || k === "active") draw(); }));
      $$("[data-z]", card).forEach((i) => (i.onchange = () => { o.zones[i.dataset.z][+i.dataset.i] = Number(i.value); draw(); }));
      $("[data-del]", card).onclick = () => { if (confirm("Remove this courier option? (You can also just untick Active.)")) { delete R.services[card.dataset.id]; draw(); } };
    });
  };
  draw();
  $$("[data-g]").forEach((i) => (i.onchange = () => (R[i.dataset.g] = Number(i.value))));
  $("#mapply").onclick = () => { const v = Number($("#mall").value); if (!(v >= 0)) return toast("Enter a markup %"); Object.values(R.services).forEach((o) => (o.markup_pct = v)); draw(); };
  $("#addoffer").onclick = () => { const id = (prompt("Short id (letters, numbers, dash), e.g. dtdc-plus:") || "").toLowerCase().replace(/[^a-z0-9-]/g, ""); if (!id || R.services[id]) return; const nm = prompt("Courier company name:") || "Courier"; R.services[id] = { courier: id.split("-")[0], courier_name: nm, label: nm + " Service", mode: "surface", icon: "truck", divisor: 5000, min_weight: 0.5, max_weight: 30, eta: "3-7 working days", eta_days: 5, markup_pct: 10, active: false, zones: Object.fromEntries(ZN.map((z) => [z, [0, 0]])) }; draw(); };
  $("#rsave").onclick = async () => { const j = await api("/api/admin/settings", { rates: R }); toast(j.ok ? "Rates saved - live now" : j.error || "Failed"); };
  $("#rreset").onclick = async () => { if (confirm("Replace ALL rates with the built-in SAMPLE sheet?")) { Object.assign(R, JSON.parse(JSON.stringify(s.baked))); const j = await api("/api/admin/settings", { rates: R }); toast(j.ok ? "Reset" : "Failed"); viewRates(); } };
}

/* ------------------------------------------------------------------ GST & reports */
async function viewGst() {
  const t = istToday(), months = []; for (let i = 0; i < 18; i++) { const d = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1 - i, 1)); months.push(d.toISOString().slice(0, 7)); }
  main().innerHTML = `<h1>GST &amp; Reports</h1><p class="sub">Download the GST workbook for your CA (Sales Register, B2B and B2CS in GSTR-1 layout, Credit Notes, HSN/SAC summary, Monthly summary, Documents issued) or the Earnings report (profit per courier and partner payouts). Dates follow the <b>invoice date</b> (Indian time).</p>
  <div class="card"><div class="row"><div><label>Month</label><select id="gm"><option value="">- choose -</option>${months.map((m) => `<option>${m}</option>`).join("")}</select></div><div><label>Or FY</label><select id="gf"><option value="">-</option><option value="cur">This financial year</option><option value="prev">Last financial year</option></select></div><div><label>From</label><input type="date" id="gfrom" value="${st.from}"></div><div><label>To</label><input type="date" id="gto" value="${st.to}"></div><button class="btn ghost" id="gload">Preview</button></div></div>
  <div id="gp"></div>`;
  const setR = (a, b) => { $("#gfrom").value = a; $("#gto").value = b; };
  $("#gm").onchange = (e) => { if (!e.target.value) return; const [y, m] = e.target.value.split("-").map(Number); setR(`${e.target.value}-01`, new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)); $("#gf").value = ""; preview(); };
  $("#gf").onchange = (e) => { const y = +t.slice(0, 4), m = +t.slice(5, 7), s = (m >= 4 ? y : y - 1) - (e.target.value === "prev" ? 1 : 0); if (!e.target.value) return; setR(`${s}-04-01`, `${s + 1}-03-31`); $("#gm").value = ""; preview(); };
  $("#gload").onclick = preview;
  async function preview() {
    st.from = $("#gfrom").value; st.to = $("#gto").value; $("#gp").innerHTML = '<div class="card">Loading&hellip;</div>';
    const rows = await load(false), inv = gstRows(rows), cn = inv.filter((b) => b.cn_no);
    const sm = (k) => inv.reduce((a, b) => a + (b[k] || 0), 0);
    const meta = { legal: A.legal, name: A.biz, gstin: A.gstin, state: A.state, from: st.from, to: st.to, generated: new Date(Date.now() + 19800000).toISOString().replace("T", " ").slice(0, 16) + " IST" };
    $("#gp").innerHTML = `<div class="kpis"><div class="kpi"><small>Invoices</small><b>${inv.length}</b></div><div class="kpi" style="--c:#12b886"><small>Taxable value</small><b>${inr(sm("taxable"))}</b></div><div class="kpi" style="--c:#2f9bff"><small>CGST + SGST</small><b>${inr(sm("cgst") + sm("sgst"))}</b></div><div class="kpi" style="--c:#ff7a1a"><small>IGST</small><b>${inr(sm("igst"))}</b></div><div class="kpi" style="--c:#e03131"><small>Credit notes</small><b>${cn.length}</b></div></div>
      <div class="card"><div class="row"><button class="btn" id="dg">\u2B07 GST report (.xlsx)</button><button class="btn" id="de" style="background:#12b886">\u2B07 Earnings report (.xlsx)</button><button class="btn ghost" id="dc">\u2B07 Sales register (.csv)</button></div><p class="sub" style="margin-top:10px">Check the numbers with your CA before filing. Input tax credit on courier/aggregator bills is not included.</p></div>`;
    const nm = `${st.from}_to_${st.to}`;
    $("#dg").onclick = () => download(`GST-report-${nm}.xlsx`, buildGstWorkbook(rows, meta), XLSX_T);
    $("#de").onclick = () => download(`Earnings-report-${nm}.xlsx`, buildEarningsWorkbook(rows, meta), XLSX_T);
    $("#dc").onclick = () => { const h = ["Invoice No", "Invoice Date", "Ref", "Customer", "GSTIN", "Place of Supply", "POS Code", "Taxable", "CGST", "SGST/UTGST", "IGST", "Total", "Courier", "AWB", "Payment ID", "Credit Note"]; const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`; const L = [h.map(q).join(",")]; inv.forEach((b) => L.push([b.invoice_no, b.invoice_date, b.ref, b.customer_name, b.customer_gstin, b.pos_state, b.pos_code, b.taxable / 100, b.cgst / 100, b.sgst / 100, b.igst / 100, b.total / 100, b.courier_name, b.awb, b.payment_id, b.cn_no].map(q).join(","))); download(`Sales-register-${nm}.csv`, new TextEncoder().encode("\uFEFF" + L.join("\n")), "text/csv"); };
  }
  if ($("#gfrom").value) preview();
}

/* ------------------------------------------------------------------ inbox */
async function viewInbox() {
  const j = await api("/api/admin/inbox");
  main().innerHTML = `<h1>Inbox</h1><p class="sub">Contact-form messages and pickup-partner applications.</p><div class="card"><div class="tw"><table><thead><tr><th>When</th><th>Type</th><th>Name</th><th>Phone</th><th>Details</th><th>Status</th><th></th></tr></thead><tbody>${(j.items || []).map((x) => { let d = {}; try { d = JSON.parse(x.data); } catch { /* ignore */ } return `<tr><td>${esc(String(x.created).slice(0, 16).replace("T", " "))}</td><td><span class="tag ${x.kind === "partner" ? "pri" : ""}">${esc(x.kind)}</span></td><td>${esc(x.name)}<br><small>${esc(x.email)}</small></td><td>${esc(x.phone)}</td><td style="white-space:normal;max-width:380px">${esc(Object.values(d).filter(Boolean).join(" | "))}</td><td>${esc(x.status)}</td><td><button class="btn ghost sm" data-d="${x.id}">Done</button></td></tr>`; }).join("") || '<tr><td colspan="7">Nothing yet.</td></tr>'}</tbody></table></div></div>`;
  $$("[data-d]").forEach((b) => (b.onclick = async () => { await api("/api/admin/inbox-update", { id: +b.dataset.d, status: "done" }); viewInbox(); }));
}

/* ------------------------------------------------------------------ settings */
async function viewSettings() {
  const s = await api("/api/admin/settings"), h = await api("/api/admin/health");
  const sample = JSON.stringify(Object.fromEntries(Object.entries(s.rates.services).map(([k, v]) => [k, [v.zones, v.markup_pct]]))) === JSON.stringify(Object.fromEntries(Object.entries(s.baked.services).map(([k, v]) => [k, [v.zones, v.markup_pct]])));
  const ok = (v) => (v ? '<span class="tag ok">OK</span>' : '<span class="tag bad">Not set</span>');
  main().innerHTML = `<h1>Settings</h1><p class="sub">Switch booking on or off, set the banner and pickup slots, and check what is connected.</p>
  <div class="card"><h3>Accept online bookings</h3>${sample ? '<div class="notice warn"><b>Your rates are still the built-in SAMPLE rates.</b> Do not switch bookings on until you have entered your real buy rates under Couriers &amp; Rates.</div>' : ""}
  <label style="font-size:1rem;color:var(--ink)"><input type="checkbox" id="acc" ${s.accepting ? "checked" : ""}> Online booking &amp; payment is OPEN</label><p class="sub">When OFF, customers can still compare prices and use WhatsApp, but cannot pay online.</p></div>
  <div class="card"><h3>Website banner</h3><input id="ann" style="width:100%" maxlength="240" value="${esc(s.announcement)}" placeholder="e.g. Pickup closed on 25 Dec - bookings resume 26 Dec"><p class="sub">Shown at the top of every page. Leave empty to hide.</p></div>
  <div class="card"><h3>Pickup time slots</h3><textarea id="slots" rows="4">${esc((s.slots || A.slots || []).join("\n"))}</textarea><p class="sub">One per line (max 8).</p></div>
  <div class="card"><h3>Estimated payment-gateway fee %</h3><input id="gfee" type="number" step="0.01" value="${s.gateway_fee_pct}" style="width:100px"><p class="sub">Used only in the profit estimate. Check your Razorpay pricing (typically around 2% + GST on cards/UPI-linked methods; confirm in your dashboard).</p></div>
  <p><button class="btn" id="sv">Save settings</button></p>
  <div class="card"><h3>Connection check</h3><table><tbody><tr><td>Database (D1)</td><td>${ok(h.db)}</td></tr><tr><td>Google sign-in (client ID)</td><td>${ok(h.google)}</td></tr><tr><td>Session secret</td><td>${ok(h.session)}</td></tr><tr><td>Razorpay keys</td><td>${ok(h.razorpay)}</td></tr><tr><td>Razorpay webhook secret</td><td>${ok(h.webhook)}</td></tr><tr><td>E-mail provider</td><td>${h.mail === "none" ? ok(false) : '<span class="tag ok">' + esc(h.mail) + "</span>"}</td></tr><tr><td>WhatsApp Cloud API</td><td>${ok(h.whatsapp)}</td></tr><tr><td>Telegram alerts</td><td>${ok(h.telegram)}</td></tr><tr><td>Anti-spam (Turnstile)</td><td>${ok(h.turnstile)}</td></tr></tbody></table><p class="sub">Admins: ${esc((h.admins || []).join(", "))}. Add more in config.py (ADMIN_EMAILS) or the ADMIN_EMAILS secret.</p></div>
  <div class="card"><h3>What is edited where</h3><p class="sub">Live from this dashboard: rates, markup, courier on/off, partners, booking switch, banner, slots, statuses/AWB, refunds. Fixed texts (policies, guides, FAQ, contact details, logo) live in <code>config.py</code> and <code>src/content/</code> and change through <code>python3 build.py</code> + redeploy.</p></div>`;
  $("#sv").onclick = async () => { const j = await api("/api/admin/settings", { accepting: $("#acc").checked, announcement: $("#ann").value, slots: $("#slots").value.split("\n"), gateway_fee_pct: $("#gfee").value }); toast(j.ok ? "Saved" : j.error || "Failed"); };
}

/* ------------------------------------------------------------------ partner screen */
/* ------------------------------------------------------------------ pickup scan (USB/Bluetooth scanner types into the box; phone camera optional) */
function scanBox(host, path) {
  host.innerHTML = `<div class="card"><h3>Scan pickup</h3><p class="sub" style="margin:0 0 8px">Click the box and scan the label barcode (or type the AWB / booking ID, then Enter). The parcel becomes <b>Picked up</b> and the customer is notified.</p>
  <div class="row"><div class="grow"><input id="sc" style="width:100%;font-size:1.1rem" placeholder="Scan AWB / booking ID" autocomplete="off" autocapitalize="characters"></div><button class="btn" id="scgo" type="button">Mark picked up</button><button class="btn ghost" id="sccam" type="button" style="display:none">Use camera</button></div>
  <video id="scv" playsinline muted style="display:none;width:100%;max-width:420px;border-radius:12px;margin-top:10px"></video><div id="sco" style="margin-top:10px"></div></div>`;
  const inp = $("#sc", host), out = $("#sco", host), vid = $("#scv", host); let busy = false, stream = null, timer = null;
  const stop = () => { clearInterval(timer); if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; vid.style.display = "none"; };
  const go = async (code) => {
    code = String(code || inp.value).trim(); if (!code || busy) return; busy = true;
    const j = await api(path, { code });
    out.insertAdjacentHTML("afterbegin", j.ok
      ? `<div class="notice ${j.already ? "warn" : "ok"}"><b>${j.already ? "Already scanned - status: " + esc(j.status) : "Picked up \u2713"}</b> &middot; ${esc(j.ref)} &middot; AWB ${esc(j.awb || "-")}<br>${esc(j.courier)} &middot; ${esc(j.weight)} kg &middot; ${esc(j.content)}<br>From ${esc(j.sender)} ${esc(j.senderPhone)} &rarr; ${esc(j.to)}</div>`
      : `<div class="notice bad">${esc(j.error || "Failed")} (${esc(code)})</div>`);
    inp.value = ""; busy = false; inp.focus();
  };
  inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } };
  $("#scgo", host).onclick = () => go(); inp.focus();
  if ("BarcodeDetector" in window && navigator.mediaDevices?.getUserMedia) {
    const cb = $("#sccam", host); cb.style.display = "";
    cb.onclick = async () => {
      if (stream) { stop(); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }); vid.srcObject = stream; vid.style.display = "block"; await vid.play();
        const det = new BarcodeDetector({ formats: ["code_128"] });
        timer = setInterval(async () => { try { const r = await det.detect(vid); if (r[0]) { const c = r[0].rawValue; stop(); go(c); } } catch { /* keep trying */ } }, 350);
      } catch { toast("Camera not available - use a barcode scanner or type the code"); stop(); }
    };
  }
}
async function viewScan() { main().innerHTML = `<h1>Scan pickup</h1><p class="sub">For the person collecting parcels. Works with any USB or Bluetooth barcode scanner, or the phone camera in Chrome.</p><div id="scanhost"></div>`; scanBox($("#scanhost"), "/api/admin/scan"); }

async function viewAwb() {
  const j = await api("/api/admin/awb-pool"); if (!j.ok) { main().innerHTML = `<div class="notice bad">${esc(j.error)}</div>`; return; }
  const num = (c, s) => (j.counts.find((x) => x.courier === c && x.status === s) || {}).n || 0, wait = (c) => (j.waiting.find((x) => x.courier === c) || {}).n || 0;
  main().innerHTML = `<h1>AWB pool</h1><p class="sub">Paste the waybill (AWB) numbers your courier account has issued to you. After each payment the next free number of that courier is <b>allotted automatically</b>, printed on the label as a barcode, and sent to the customer, the pickup partner and you. If a pool runs out, paid bookings wait and get their number the moment you add more.</p>
  <div class="card"><div class="tw"><table><thead><tr><th>Courier</th><th class="r">Free</th><th class="r">Used</th><th class="r">Void</th><th class="r">Paid bookings waiting</th></tr></thead><tbody>${j.couriers.map((c) => `<tr><td>${esc(c.name)}</td><td class="r">${num(c.id, "free") <= 10 ? `<span class="tag bad">${num(c.id, "free")} low</span>` : num(c.id, "free")}</td><td class="r">${num(c.id, "used")}</td><td class="r">${num(c.id, "void")}</td><td class="r">${wait(c.id) ? `<b>${wait(c.id)}</b>` : 0}</td></tr>`).join("")}</tbody></table></div></div>
  <div class="card"><h3>Add AWB numbers</h3><div class="row"><div><label>Courier</label><select id="ac">${j.couriers.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></div></div>
  <label style="margin-top:8px">AWB numbers (one per line, or separated by commas / spaces)</label><textarea id="an" rows="6" style="width:100%" placeholder="e.g.&#10;1234567890&#10;1234567891"></textarea>
  <p><button class="btn" id="aadd">Add to pool</button></p><div id="amsg"></div></div>
  <div class="card"><h3>Latest numbers</h3><div class="tw"><table><thead><tr><th>AWB</th><th>Courier</th><th>Status</th><th>Booking</th><th>Date</th></tr></thead><tbody>${j.recent.map((r) => `<tr><td>${esc(r.awb)}</td><td>${esc(r.courier)}</td><td>${esc(r.status)}</td><td>${esc(r.ref || "")}</td><td>${esc(String(r.used || r.added || "").slice(0, 16).replace("T", " "))}</td></tr>`).join("") || '<tr><td colspan="5">Nothing added yet</td></tr>'}</tbody></table></div></div>`;
  $("#aadd").onclick = async () => {
    const b = $("#aadd"); b.disabled = true; const r = await api("/api/admin/awb-add", { courier: $("#ac").value, numbers: $("#an").value });
    $("#amsg").innerHTML = r.ok ? `<div class="notice ok">Added ${r.added}${r.duplicates ? `, ${r.duplicates} already existed` : ""}${r.invalid ? `, ${r.invalid} invalid skipped` : ""}${r.allotted ? `. ${r.allotted} waiting booking(s) got their AWB and were notified.` : "."}</div>` : `<div class="notice bad">${esc(r.error || "Failed")}</div>`;
    b.disabled = false; if (r.ok) { $("#an").value = ""; setTimeout(viewAwb, 1800); }
  };
}

/* ------------------------------------------------------------------ courier switches */
async function viewCouriers() {
  const j = await api("/api/admin/couriers"); if (!j.ok) { main().innerHTML = `<div class="notice bad">${esc(j.error)}</div>`; return; }
  const on = new Set(j.on);
  main().innerHTML = `<h1>Courier partners</h1><p class="sub">Switch on only the companies you have a written tie-up or account with. Customers see and can book <b>only the couriers that are ON</b>; the others stay here for later. Changes apply immediately.</p>
  <div class="card"><div class="tw"><table><thead><tr><th>Courier</th><th>Rate options</th><th>Shown to customers</th><th></th></tr></thead><tbody>${j.couriers.map((c) => `<tr><td><b>${esc(c.name)}</b></td><td>${j.offers.filter((o) => o.courier === c.id && o.active).length} active</td><td>${on.has(c.id) ? '<span class="tag ok">Enabled</span>' : '<span class="tag">Disabled</span>'}</td><td><button type="button" class="btn sm ${on.has(c.id) ? "bad" : ""}" data-c="${esc(c.id)}" data-on="${on.has(c.id) ? 0 : 1}">${on.has(c.id) ? "Disable" : "Enable"}</button></td></tr>`).join("")}</tbody></table></div></div>
  <div class="notice warn">A courier with 0 rate options will not appear even when enabled - add its rates in <b>Rates</b>. Enter your real buy rates before enabling: the built-in numbers are samples.</div>`;
  $$("[data-c]", main()).forEach((b) => (b.onclick = async () => { b.disabled = true; const r = await api("/api/admin/couriers", { id: b.dataset.c, on: b.dataset.on === "1" }); toast(r.ok ? "Saved" : r.error || "Failed"); viewCouriers(); }));
}

/* ------------------------------------------------------------------ carrier wallet ledger */
async function viewWallet() {
  const j = await api("/api/admin/wallet"); if (!j.ok) { main().innerHTML = `<div class="notice bad">${esc(j.error)}</div>`; return; }
  const name = (id) => (j.couriers.find((c) => c.id === id) || {}).name || id;
  main().innerHTML = `<h1>Wallet</h1><p class="sub">Your record of money kept with each courier. <b>This page does not move money.</b> Recharge in the courier's own panel (for Delhivery: Delhivery One), then enter the same amount here. Each AWB then deducts our estimated buy cost; a cancelled booking adds it back. Match it with the courier's statement every week.</p>
  <div class="card"><div class="tw"><table><thead><tr><th>Courier</th><th class="r">Recharged</th><th class="r">Used (estimate)</th><th class="r">Balance</th></tr></thead><tbody>${j.balances.map((b) => `<tr><td>${esc(name(b.courier))}</td><td class="r">${inr(b.recharged)}</td><td class="r">${inr(b.spent)}</td><td class="r"><b>${inr(b.balance)}</b> ${j.low && b.balance < j.low * 100 ? '<span class="tag bad">low</span>' : ""}</td></tr>`).join("") || '<tr><td colspan="4">No entries yet</td></tr>'}</tbody></table></div></div>
  <div class="card"><h3>Add money / correction</h3><div class="row"><div><label>Courier</label><select id="wc">${j.couriers.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></div><div><label>Amount (Rs, use - to correct down)</label><input id="wa" type="number" step="0.01"></div><div class="grow"><label>UTR / transaction ID / note</label><input id="wn" style="width:100%"></div><button class="btn" id="wadd" type="button">Save entry</button></div>
  <div class="row" style="margin-top:10px"><div><label>Alert me when a balance is below (Rs)</label><input id="wl" type="number" value="${esc(j.low || "")}"></div><button class="btn ghost sm" id="wls" type="button">Save alert level</button></div></div>
  <div class="card"><h3>Statement</h3><div class="tw"><table><thead><tr><th>When</th><th>Courier</th><th>Type</th><th>Booking</th><th>Note</th><th class="r">Amount</th></tr></thead><tbody>${j.entries.map((e) => `<tr><td>${esc(String(e.at).slice(0, 16).replace("T", " "))}</td><td>${esc(name(e.courier))}</td><td>${esc(e.type)}</td><td>${esc(e.ref || "-")}</td><td>${esc(e.note)}</td><td class="r">${inr(e.amount)}</td></tr>`).join("")}</tbody></table></div></div>`;
  $("#wadd").onclick = async () => { const b = $("#wadd"); b.disabled = true; const r = await api("/api/admin/wallet-add", { courier: $("#wc").value, amount: $("#wa").value, note: $("#wn").value }); toast(r.ok ? "Saved" : r.error || "Failed"); if (r.ok) viewWallet(); else b.disabled = false; };
  $("#wls").onclick = async () => { const r = await api("/api/admin/wallet-low", { low: $("#wl").value }); toast(r.ok ? "Saved" : "Failed"); if (r.ok) viewWallet(); };
}

/* ------------------------------------------------------------------ Delhivery API + serviceability */
async function viewDlv() {
  const j = await api("/api/admin/delhivery"); if (!j.ok) { main().innerHTML = `<div class="notice bad">${esc(j.error)}</div>`; return; }
  const today = istToday();
  main().innerHTML = `<h1>Delhivery API</h1><p class="sub">API token: <span class="tag ${j.token ? "ok" : "bad"}">${j.token ? "set" : "not set"}</span> &middot; Mode: <span class="tag ${j.mode === "production" ? "ok" : ""}">${esc(j.mode)}</span> &middot; The token is stored only as a Cloudflare secret, never here.</p>
  <p><button class="btn ghost sm" id="dtest" type="button">Test connection</button></p><div id="dtesto"></div>
  ${j.mode === "production" ? '<div class="notice warn">Production mode: every automatic AWB creates a <b>real, chargeable</b> Delhivery shipment - also for Razorpay test payments. Keep automatic AWB off until Razorpay is live.</div>' : ""}
  <div class="card"><h3>Check PIN serviceability</h3><div class="row"><div><label>PIN code</label><input id="sp" maxlength="6" inputmode="numeric"></div><button class="btn" id="spb" type="button">Check</button></div><div id="spo" style="margin-top:8px"></div></div>
  <div class="card"><h3>Automatic AWB</h3><label><input type="checkbox" id="da" ${j.auto ? "checked" : ""}> Create the Delhivery shipment and AWB automatically after payment</label>
  <div class="row" style="margin-top:8px"><div><label>Default pickup location (exact name registered in Delhivery)</label><input id="dw0" value="${esc(j.wh.default || "")}" placeholder="${esc(j.envWarehouse || "warehouse name")}"></div><div><label>Fallback HSN (used for "other")</label><input id="dh" value="${esc(j.hsn)}" inputmode="numeric" placeholder="ask your CA"></div></div>
  <p class="sub">HSN sent with each parcel, by content type. These are general headings - have your CA confirm them.</p>
  <div class="grid3">${Object.entries(j.hsnMap || {}).map(([k, v]) => `<div><label>${esc(k)}</label><input data-hsn="${esc(k)}" value="${esc(v)}" inputmode="numeric"></div>`).join("")}</div>
  ${j.partners.length ? `<p class="sub">Partner-wise pickup locations (only for partners whose address is registered as a warehouse in your Delhivery account):</p><div class="grid3">${j.partners.map((p) => `<div><label>${esc(p.name)}</label><input data-wh="${esc(p.id)}" value="${esc(j.wh[p.id] || "")}" placeholder="uses default"></div>`).join("")}</div>` : ""}
  <p><button class="btn" id="dsv" type="button">Save</button></p>
  <div class="notice warn">Delhivery collects from the <b>registered pickup location</b>, not from each customer's door. Your local partner first brings the parcel there.</div></div>
  <div class="card"><h3>Request a Delhivery pickup</h3><div class="row"><div><label>Location name</label><input id="pl2" value="${esc(j.wh.default || j.envWarehouse)}"></div><div><label>Date</label><input id="pd" type="date" value="${today}" min="${today}"></div><div><label>Time</label><input id="pt" type="time" value="16:00"></div><div><label>Parcels</label><input id="pc" type="number" min="1" value="1" style="width:90px"></div><button class="btn" id="pgo" type="button">Request pickup</button></div><div id="po" style="margin-top:8px"></div></div>`;
  $("#dtest").onclick = async () => { const b = $("#dtest"); b.disabled = true; const r = await api("/api/admin/dlv-test", {}); $("#dtesto").innerHTML = `<div class="notice ${r.ok ? "ok" : "bad"}">${esc(r.ok ? r.message : r.error)}</div>`; b.disabled = false; };
  $("#spb").onclick = async () => { const r = await api("/api/admin/serviceability", { pin: $("#sp").value }); $("#spo").innerHTML = r.ok ? (r.serviceable ? `<div class="notice ok">Serviceable ${esc(r.district)} &middot; Prepaid: ${r.prepaid ? "yes" : "no"} &middot; Pickup: ${r.pickup ? "yes" : "no"} ${esc(r.remarks)}</div>` : '<div class="notice bad">Delhivery does not serve this PIN.</div>') : `<div class="notice bad">${esc(r.error)}</div>`; };
  $("#dsv").onclick = async () => { const wh = { default: $("#dw0").value }; $$("[data-wh]").forEach((i) => (wh[i.dataset.wh] = i.value)); const hsnMap = {}; $$("[data-hsn]").forEach((i) => (hsnMap[i.dataset.hsn] = i.value)); const r = await api("/api/admin/delhivery", { auto: $("#da").checked, hsn: $("#dh").value, hsnMap, wh }); toast(r.ok ? "Saved" : r.error || "Failed"); };
  $("#pgo").onclick = async () => { const b = $("#pgo"); b.disabled = true; const r = await api("/api/admin/dlv-pickup", { location: $("#pl2").value, date: $("#pd").value, time: $("#pt").value, count: $("#pc").value }); $("#po").innerHTML = r.ok ? `<div class="notice ok">Pickup requested. ID ${esc(r.pickupId)}</div>` : `<div class="notice bad">${esc(r.error)}</div>`; b.disabled = false; };
}

async function partnerView() {
  root.innerHTML = `<main style="max-width:900px;margin:0 auto"><div class="row" style="justify-content:space-between"><h1>${esc(st.me.partner?.name || "Partner")} - my pickups</h1><button class="btn ghost sm" id="so">Sign out</button></div><p class="sub">Pickups assigned to you. Update the status as you go - the customer is notified automatically.</p><div id="scanhost"></div><div id="pl"></div></main>`;
  $("#so").onclick = signOut; scanBox($("#scanhost"), "/api/partner/scan");
  const j = await api("/api/partner/bookings");
  $("#pl").innerHTML = (j.bookings || []).map((b) => `<div class="card"><div class="row" style="justify-content:space-between"><b>${esc(b.ref)}</b><span class="tag pri">${esc(STAT[b.ship_status] || b.ship_status)}</span></div>
    <dl class="dl"><dt>Pickup</dt><dd>${esc(b.pickup_date)} ${esc(b.slot)}</dd><dt>Sender</dt><dd>${esc(b.customer_name)} <a href="tel:${esc(b.customer_phone)}">${esc(b.customer_phone)}</a><br>${esc(b.customer_address)} (${esc(b.from_pin)})</dd><dt>Parcel</dt><dd>${esc(b.weight)} kg, ${esc(b.content_type)}, Rs ${esc(b.declared)} &middot; ${esc(b.courier_name)} ${esc(b.service_label)}${b.ewaybill ? " &middot; EWB " + esc(b.ewaybill) : ""}</dd><dt>Deliver to</dt><dd>${esc(b.receiver_name)} ${esc(b.receiver_phone)}<br>${esc(b.receiver_address)} (${esc(b.to_pin)}, ${esc(b.to_state)})</dd>${b.notes ? `<dt>Notes</dt><dd>${esc(b.notes)}</dd>` : ""}<dt>Your commission</dt><dd>${inr(b.partner_commission)}</dd></dl>
    <div class="row"><select data-s="${esc(b.ref)}">${Object.entries(STAT).filter(([k]) => !["booked", "assigned"].includes(k)).map(([k, n]) => `<option value="${k}" ${b.ship_status === k ? "selected" : ""}>${n}</option>`).join("")}</select><input data-a="${esc(b.ref)}" placeholder="AWB (when issued)" value="${esc(b.awb || "")}"><button class="btn sm" data-u="${esc(b.ref)}">Update</button> <a class="btn ghost sm" target="_blank" href="${API}/api/label?ref=${esc(b.ref)}">Print label</a></div></div>`).join("") || '<div class="notice">No pickups assigned yet.</div>';
  $$("[data-u]").forEach((btn) => (btn.onclick = async () => { const ref = btn.dataset.u; const r = await api("/api/partner/update", { ref, ship_status: $(`[data-s="${ref}"]`).value, awb: $(`[data-a="${ref}"]`).value }); toast(r.ok ? "Updated" : r.error || "Failed"); if (r.ok) partnerView(); }));
}

boot();
