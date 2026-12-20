import { quote, isPin, pinState, isGstin, gstinState, formatINR, zoneFor } from "./pricing.js";

const S = window.SSC || {};
document.documentElement.setAttribute("data-ready", "1");
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked - fine */ } },
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const url = (p) => (S.base || "") + p;
let RATES = null;
async function rates() {
  if (RATES) return RATES;
  RATES = await (await fetch(url("/assets/rates.json"))).json();
  return RATES;
}
function toast(msg) {
  let t = $(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = msg; t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 3200);
}

/* ------------------------------------------------------------ shell */
(function shell() {
  const btn = $(".navbtn"), nav = $("nav.main");
  if (btn && nav) {
    btn.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      btn.setAttribute("aria-expanded", open);
    });
    $$("a", nav).forEach((a) => a.addEventListener("click", () => nav.classList.remove("open")));
  }
  const io = "IntersectionObserver" in window ? new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }), { threshold: 0.12 }) : null;
  $$(".rv").forEach((el) => (io ? io.observe(el) : el.classList.add("in")));

  // table of contents highlight
  const links = $$(".toc a");
  if (links.length && "IntersectionObserver" in window) {
    const map = new Map(links.map((a) => [a.getAttribute("href").slice(1), a]));
    const o = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { links.forEach((l) => l.classList.remove("on")); map.get(e.target.id)?.classList.add("on"); }
    }), { rootMargin: "-90px 0px -70% 0px" });
    $$(".prose h2[id]").forEach((h) => o.observe(h));
  }
  // floating bits: decorative parcels in background
  const bg = $(".bg-anim");
  if (bg && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const box = '<svg viewBox="0 0 64 64"><path d="M8 22 32 12l24 10v26L32 58 8 48z" fill="#6c4dff"/><path d="M8 22l24 10 24-10M32 32v26" stroke="#fff" stroke-width="3" fill="none"/></svg>';
    for (let i = 0; i < 6; i++) {
      const d = document.createElement("div");
      d.className = "fl"; d.innerHTML = box;
      d.style.left = 8 + i * 16 + (i % 2) * 4 + "%"; d.style.animationDuration = 26 + i * 6 + "s"; d.style.animationDelay = -i * 7 + "s";
      d.style.width = 34 + (i % 3) * 14 + "px";
      bg.append(d);
    }
  }
  // cookie notice only when optional analytics is configured
  if (S.ga4) {
    const ok = store.get("ssc_cookie");
    if (!ok) {
      const c = document.createElement("div");
      c.className = "cookiebar show";
      c.innerHTML = `<span>We use optional analytics cookies to improve this site. See our <a href="${url("/policies/cookie-policy/")}">Cookie Policy</a>.</span><button class="btn primary sm" type="button">OK</button>`;
      $("button", c).onclick = () => { store.set("ssc_cookie", 1); c.remove(); loadGA(); };
      document.body.append(c);
    } else loadGA();
  }
  function loadGA() {
    const s = document.createElement("script"); s.async = true; s.src = "https://www.googletagmanager.com/gtag/js?id=" + S.ga4;
    document.head.append(s); window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); }; gtag("js", new Date()); gtag("config", S.ga4);
  }
})();

/* ------------------------------------------------------------ Google sign-in */
const authReady = (async function auth() {
  const slot = $("#authslot");
  if (!S.apiOn || !S.gid) { if (slot) slot.remove(); return null; }
  let me = null;
  try { me = (await (await fetch(S.api + "/api/me", { credentials: "include" })).json()).user; } catch { /* offline */ }
  window.SSC_USER = me;
  const apiPost = (p, b) => fetch(S.api + p, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify(b || {}) }).then((r) => r.json());
  let gsiLoaded = null;
  const loadGsi = () => gsiLoaded ||= new Promise((res, rej) => { const sc = document.createElement("script"); sc.src = "https://accounts.google.com/gsi/client"; sc.async = true; sc.onload = res; sc.onerror = rej; document.head.append(sc); });
  async function openSignin() {
    let d = $("dialog.signin");
    if (!d) {
      d = document.createElement("dialog"); d.className = "signin"; d.setAttribute("aria-label", "Sign in");
      d.innerHTML = `<button class="x" type="button" aria-label="Close">&times;</button><svg class="ic" viewBox="0 0 64 64"><circle class="a" cx="32" cy="22" r="12"/><path class="b" d="M8 58c2-14 12-20 24-20s22 6 24 20z"/></svg>
        <h2 style="font-size:1.4rem">Sign in to ${esc(S.biz)}</h2><p style="color:var(--muted)">Use your Google account to see your bookings and autofill your details. No password needed.</p><div class="gbtn" id="gbtn"></div>
        <p class="hint">Sign-in is optional - you can always book as a guest. By continuing you agree to our <a href="${url("/policies/terms-and-conditions/")}">Terms</a> and <a href="${url("/policies/privacy-policy/")}">Privacy Policy</a>.</p><div class="err" id="gerr"></div>`;
      document.body.append(d); $(".x", d).onclick = () => d.close();
    }
    d.showModal();
    try {
      await loadGsi();
      google.accounts.id.initialize({ client_id: S.gid, ux_mode: "popup", auto_select: false, callback: async (resp) => {
        const j = await apiPost("/api/auth/google", { credential: resp.credential });
        if (j.ok) location.reload(); else $("#gerr").textContent = j.error || "Sign-in failed";
      } });
      google.accounts.id.renderButton($("#gbtn", d), { theme: "outline", size: "large", text: "continue_with", shape: "pill", width: 280, logo_alignment: "left" });
    } catch { $("#gerr").textContent = "Could not load Google sign-in. Check your connection or any content blocker."; }
  }
  if (slot) {
    if (me) {
      const first = esc((me.name || me.email).split(" ")[0]);
      slot.innerHTML = `<div class="acct"><button class="avatar" type="button" aria-haspopup="true" aria-expanded="false">${me.picture ? `<img src="${esc(me.picture)}" alt="" referrerpolicy="no-referrer" width="34" height="34">` : '<span class="ph"><svg class="ic" viewBox="0 0 64 64"><circle class="a" cx="32" cy="22" r="12"/><path class="b" d="M8 58c2-14 12-20 24-20s22 6 24 20z"/></svg></span>'}<span>${first}</span></button>
        <div class="menu" role="menu"><small>${esc(me.email)}</small><a href="${url("/account/")}" role="menuitem">My bookings</a><a href="${url("/book/")}" role="menuitem">New booking</a><button type="button" id="signout" role="menuitem">Sign out</button></div></div>`;
      const b = $(".avatar", slot), m = $(".menu", slot);
      b.onclick = (e) => { e.stopPropagation(); const o = m.classList.toggle("open"); b.setAttribute("aria-expanded", o); };
      document.addEventListener("click", () => m.classList.remove("open"));
      $("#signout").onclick = async () => { await apiPost("/api/logout"); location.href = url("/"); };
    } else {
      slot.innerHTML = '<button class="btn ghost sm" type="button" id="signin">Sign in</button>';
      $("#signin").onclick = openSignin;
    }
  }
  // account page
  const acc = $("#acc");
  if (acc) {
    if (!me) { acc.innerHTML = '<h2>Please sign in</h2><p>Sign in with Google to see your bookings.</p><button class="btn primary" type="button" id="signin2">Sign in with Google</button>'; $("#signin2").onclick = openSignin; }
    else {
      acc.innerHTML = `<h2>Hello, ${esc(me.name || me.email)}</h2><p>${esc(me.email)}</p><h2>Your bookings</h2><div id="bkl">Loading&hellip;</div>`;
      try {
        const j = await (await fetch(S.api + "/api/my-bookings", { credentials: "include" })).json();
        $("#bkl").innerHTML = j.bookings?.length ? `<div class="cmpwrap"><table class="bk"><thead><tr><th>Ref</th><th>Service</th><th>Route</th><th>Pickup</th><th>Amount</th><th>Status / AWB</th></tr></thead><tbody>${j.bookings.map((b) => `<tr><td>${esc(b.ref)}</td><td>${esc(b.service)}</td><td>${esc(b.from)} &rarr; ${esc(b.to)}</td><td>${esc(b.pickupDate)}</td><td>${formatINR(b.total || 0)}</td><td>${esc(b.status === "paid" ? "Paid" : "Awaiting payment")}${b.awb ? " &middot; " + esc(b.awb) : ""}</td></tr>`).join("")}</tbody></table></div>` : "<p>No bookings yet. <a href=\"" + url("/book/") + "\">Book your first courier</a>.</p>";
      } catch { $("#bkl").textContent = "Could not load bookings right now."; }
    }
  }
  return me;
})();

/* ------------------------------------------------------------ helpers */
function breakdownHTML(q) {
  const rows = q.lines.map((l) => `<tr><td>${esc(l.label)}</td><td>${formatINR(l.paise)}</td></tr>`).join("");
  const tax = q.taxLines.map((l) => `<tr><td>${esc(l.label)}</td><td>${formatINR(l.paise)}</td></tr>`).join("");
  return `<table class="price"><tbody>${rows}
  <tr class="sub"><td>Taxable value</td><td>${formatINR(q.taxableAmount)}</td></tr>${tax}
  <tr class="tot"><td>Total payable</td><td>${formatINR(q.total)}</td></tr></tbody></table>
  <p class="hint">Weight: actual ${q.actualKg} kg &middot; volumetric ${q.volumetricKg} kg &middot; charged ${q.chargeableKg} kg.<br>
  Place of supply: <b>${esc(q.placeOfSupply)}</b> &middot; supplier state: ${esc(q.supplierState)} &rarr; ${q.taxType === "intra" ? "CGST + SGST/UTGST" : "IGST"}. ETA: ${esc(q.eta)}.</p>`;
}
function readFields(form, ids) {
  const o = {};
  ids.forEach((id) => { const el = form.elements[id]; if (el) o[id] = el.type === "checkbox" ? el.checked : el.value.trim(); });
  return o;
}
function populateServices(sel, R, selected) {
  sel.innerHTML = Object.entries(R.services).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join("");
  if (selected && R.services[selected]) sel.value = selected;
}
async function lookupPin(pin, out) {
  const st = pinState(pin);
  out.textContent = st ? `${st}` : "";
  if (!isPin(pin)) return;
  try {
    const r = await fetch("https://api.postalpincode.in/pincode/" + pin);
    const j = await r.json();
    const po = j?.[0]?.PostOffice?.[0];
    if (po) out.textContent = `${po.District}, ${po.State}`;
  } catch { /* free public API may be offline - the built-in PIN table is used */ }
}

/* ------------------------------------------------------------ quick quote (home) */
(async function quick() {
  const f = $("#quick"); if (!f) return;
  const R = await rates(); populateServices(f.svc, R);
  const out = $("#qres");
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = quote(R, { service: f.svc.value, fromPin: f.fromPin.value, toPin: f.toPin.value, weight: f.weight.value }, S.supplierState);
    if (!q.ok) { out.innerHTML = `<span style="color:var(--err)">${esc(q.errors[0])}</span>`; return; }
    out.innerHTML = `Estimate: <span class="grad-text">${formatINR(q.total)}</span> <small>incl. GST &middot; <a href="${url("/book/")}?svc=${q.service}&from=${esc(f.fromPin.value)}&to=${esc(f.toPin.value)}&w=${esc(f.weight.value)}">Book this shipment &rarr;</a></small>`;
  });
})();

/* ------------------------------------------------------------ calculator page */
(async function calc() {
  const f = $("#calc"); if (!f) return;
  const R = await rates(); populateServices(f.svc, R);
  const out = $("#calcout");
  const p = new URLSearchParams(location.search);
  if (p.get("svc")) f.svc.value = p.get("svc");
  const run = () => {
    const v = readFields(f, ["svc", "fromPin", "toPin", "weight", "l", "b", "h", "declared", "insure", "gstin"]);
    if (!v.fromPin && !v.toPin) { out.innerHTML = '<div class="notice info">Enter PIN codes and weight to see an instant, itemised estimate with GST.</div>'; return; }
    const q = quote(R, { service: v.svc, fromPin: v.fromPin, toPin: v.toPin, weight: v.weight, l: v.l, b: v.b, h: v.h, declared: v.declared, insurance: v.insure, gstin: v.gstin }, S.supplierState);
    if (!q.ok) { out.innerHTML = `<div class="notice warn">${q.errors.map(esc).join("<br>")}</div>`; return; }
    out.innerHTML = breakdownHTML(q) + (q.ewayBillNeeded ? `<div class="notice warn"><b>E-way bill:</b> declared value is above Rs ${R.ewb_threshold.toLocaleString("en-IN")}. See our <a href="${url("/e-way-bill/")}">free e-way bill guide</a>.</div>` : "") +
      `<a class="btn primary" href="${url("/book/")}?svc=${q.service}&from=${esc(v.fromPin)}&to=${esc(v.toPin)}&w=${esc(v.weight)}">Book now</a>`;
  };
  f.addEventListener("input", run); f.addEventListener("submit", (e) => { e.preventDefault(); run(); }); run();
})();

/* ------------------------------------------------------------ e-way bill helper */
(function eway() {
  const f = $("#ewcheck"); if (!f) return;
  const out = $("#ewout");
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = Number(f.value.value) || 0, kind = f.kind.value;
    let cls = "info", msg;
    if (kind === "documents") { cls = "ok"; msg = "Documents and papers with no commercial goods value generally do not need an e-way bill."; }
    else if (val > 50000) { cls = "warn"; msg = `Consignment value is above Rs 50,000, so an e-way bill is generally required before the goods move. Generate it <b>free</b> on the official portal, then enter the 12-digit number while booking. (Some states set a different limit for movement inside the state - please confirm.)`; }
    else if (val > 0) { cls = "ok"; msg = "Below Rs 50,000 an e-way bill is generally not required for this consignment, but some states and some goods (for example specified high-risk items) follow different rules. Keep the invoice with the parcel."; }
    else msg = "Enter the invoice value of the goods.";
    out.innerHTML = `<div class="notice ${cls}">${msg}</div>`;
  });
})();

/* ------------------------------------------------------------ track page */
(function track() {
  const f = $("#trackf"); if (!f) return;
  const out = $("#trackout");
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const awb = f.awb.value.replace(/\s+/g, "");
    if (!/^[A-Za-z0-9]{8,20}$/.test(awb)) { out.innerHTML = '<div class="notice bad">Please enter a valid waybill (AWB) number - 8 to 20 letters/digits.</div>'; return; }
    if (S.apiOn) {
      out.innerHTML = '<div class="notice info">Fetching latest status&hellip;</div>';
      try {
        const r = await fetch(S.api + "/api/track?awb=" + encodeURIComponent(awb));
        const j = await r.json();
        if (j.ok && j.events?.length) {
          out.innerHTML = `<div class="notice ok"><b>${esc(j.status || "In transit")}</b></div><ol>${j.events.map((x) => `<li><b>${esc(x.date || "")}</b> ${esc(x.location || "")} - ${esc(x.desc || "")}</li>`).join("")}</ol>`;
          return;
        }
      } catch { /* fall through to carrier link */ }
    }
    try { await navigator.clipboard.writeText(awb); } catch { /* ignore */ }
    out.innerHTML = `<div class="notice info">AWB <b>${esc(awb)}</b> copied. Live tracking opens on the carrier's official page - paste the number there.</div>
      <a class="btn primary" target="_blank" rel="noopener" href="${esc(S.trackUrl)}">Open Blue Dart tracking</a>`;
  });
})();

/* ------------------------------------------------------------ contact page */
(function contact() {
  const f = $("#contactf"); if (!f) return;
  const p = new URLSearchParams(location.search);
  if (p.get("service") && f.topic) f.topic.value = p.get("service");
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = readFields(f, ["name", "phone", "email", "topic", "msg"]);
    if (!d.name || !d.phone || !d.msg) { toast("Please fill name, phone and message"); return; }
    const text = `Hello ${S.biz}, I am ${d.name} (${d.phone}${d.email ? ", " + d.email : ""}).\nTopic: ${d.topic}\n${d.msg}`;
    if (S.apiOn) {
      try {
        const r = await fetch(S.api + "/api/contact", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(d) });
        if ((await r.json()).ok) { f.reset(); toast("Thank you - we will call you back soon."); return; }
      } catch { /* fallback */ }
    }
    window.open(`https://wa.me/${S.wa}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  });
})();

/* ------------------------------------------------------------ booking */
(async function booking() {
  const f = $("#book"); if (!f) return;
  await authReady;
  const R = await rates(); populateServices(f.svc, R);
  const p = new URLSearchParams(location.search);
  if (p.get("svc")) f.svc.value = p.get("svc");
  if (p.get("from")) f.fromPin.value = p.get("from");
  if (p.get("to")) f.toPin.value = p.get("to");
  if (p.get("w")) f.weight.value = p.get("w");
  const me = window.SSC_USER;
  if (me) { if (!f.sName.value) f.sName.value = me.name || ""; if (!f.sEmail.value) f.sEmail.value = me.email || ""; }
  const saved = store.get("ssc_sender");
  if (saved) Object.entries(saved).forEach(([k, v]) => { if (f.elements[k] && !f.elements[k].value) f.elements[k].value = v; });
  const d = new Date(); d.setHours(d.getHours() + 5.5 * 0); f.pickupDate.min = d.toISOString().slice(0, 10);
  f.pickupDate.value ||= new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const panes = $$(".pane", f), steps = $$(".stepper li");
  let cur = 0, last = null;
  const go = (n) => {
    cur = n; panes.forEach((x, i) => x.classList.toggle("on", i === n));
    steps.forEach((x, i) => { x.classList.toggle("on", i === n); x.classList.toggle("done", i < n); });
    $(".stepper").scrollIntoView({ behavior: "smooth", block: "center" });
    if (n === 3) renderReview();
  };
  const setErr = (el, msg) => { el.classList.toggle("bad", !!msg); const e = el.closest(".f")?.querySelector(".err"); if (e) e.textContent = msg || ""; return !msg; };
  const nameOk = (v) => /^[A-Za-z0-9 .,'&()\/-]{2,80}$/.test(v);

  const contentTips = {
    fragile: "Fragile goods: double-box with 5 cm cushioning on every side. Damage from weak packing is not covered.",
    medicine: "Medicines: keep the invoice/prescription copy in the parcel. Controlled drugs and cold-chain items are not accepted.",
    jewellery: "Valuables: declare the full value and choose insurance. Cash, bullion and bearer instruments are not accepted.",
    electronics: "Loose lithium batteries and power banks are restricted - please read the prohibited items policy.",
    cosmetics: "Liquids must be leak-proof and double-sealed. Aerosols, perfumes with high alcohol content and flammables are restricted.",
    food: "Only dry, packaged, non-perishable food. Perishables, fresh produce and alcohol are not accepted.",
    documents: "Documents only - no cash, cheques in bulk, or negotiable instruments inside envelopes unless declared.",
  };
  const live = () => {
    const v = readFields(f, ["svc", "fromPin", "toPin", "weight", "l", "b", "h", "declared", "insure", "sGstin"]);
    const tip = $("#ctip"); tip.innerHTML = contentTips[f.ctype.value] ? `<div class="notice info">${esc(contentTips[f.ctype.value])} <a href="${url("/policies/item-wise-shipping-policy/")}">Item-wise policy</a></div>` : "";
    ["from", "to"].forEach((k) => { const el = f[k + "Pin"]; if (el.value.length === 6 && el.dataset.last !== el.value) { el.dataset.last = el.value; lookupPin(el.value, $("#" + k + "Info")); } });
    const q = quote(R, { service: v.svc, fromPin: v.fromPin, toPin: v.toPin, weight: v.weight, l: v.l, b: v.b, h: v.h, declared: v.declared, insurance: v.insure, gstin: v.sGstin }, S.supplierState);
    last = q;
    const box = $("#sum");
    if (!q.ok) { box.innerHTML = `<div class="notice info">${q.errors.length && (v.fromPin || v.toPin || v.weight) ? q.errors.map(esc).join("<br>") : "Fill in route and weight to see your live price with GST."}</div>`; return; }
    box.innerHTML = breakdownHTML(q);
    const ew = $("#ewbox"); const need = q.ewayBillNeeded;
    ew.style.display = need ? "block" : "none";
  };
  f.addEventListener("input", live); live();

  function validate(n) {
    let ok = true;
    if (n === 0) {
      if (!last?.ok) { toast(last?.errors?.[0] || "Please complete route and weight"); return false; }
      if (last.ewayBillNeeded) {
        const has = /^\d{12}$/.test(f.ewb.value.trim());
        if (!has && !f.ewbLater.checked) { setErr(f.ewb, "Enter the 12-digit e-way bill number, or tick the box to send it before pickup."); return false; }
        setErr(f.ewb, "");
      }
    }
    if (n === 1) {
      ok = setErr(f.sName, nameOk(f.sName.value) ? "" : "Enter sender name") && ok;
      ok = setErr(f.sPhone, /^[6-9]\d{9}$/.test(f.sPhone.value.replace(/\D/g, "").slice(-10)) ? "" : "Enter a valid 10-digit mobile") && ok;
      ok = setErr(f.sEmail, /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.sEmail.value) ? "" : "Enter a valid email") && ok;
      ok = setErr(f.sAddr, f.sAddr.value.trim().length >= 10 ? "" : "Enter the full pickup address") && ok;
      if (ok) store.set("ssc_sender", { sName: f.sName.value, sPhone: f.sPhone.value, sEmail: f.sEmail.value, sAddr: f.sAddr.value });
    }
    if (n === 2) {
      ok = setErr(f.rName, nameOk(f.rName.value) ? "" : "Enter receiver name") && ok;
      ok = setErr(f.rPhone, /^[6-9]\d{9}$/.test(f.rPhone.value.replace(/\D/g, "").slice(-10)) ? "" : "Enter a valid 10-digit mobile") && ok;
      ok = setErr(f.rAddr, f.rAddr.value.trim().length >= 10 ? "" : "Enter the full delivery address") && ok;
    }
    return ok;
  }
  $$("[data-next]", f).forEach((b) => b.addEventListener("click", () => validate(cur) && go(cur + 1)));
  $$("[data-prev]", f).forEach((b) => b.addEventListener("click", () => go(cur - 1)));

  function payload() {
    const v = readFields(f, ["svc", "fromPin", "toPin", "weight", "l", "b", "h", "ctype", "declared", "insure", "ewb", "ewbLater", "sName", "sPhone", "sEmail", "sAddr", "sLandmark", "sGstin", "rName", "rPhone", "rEmail", "rAddr", "rLandmark", "pickupDate", "slot", "notes"]);
    return {
      service: v.svc, fromPin: v.fromPin, toPin: v.toPin, weight: Number(v.weight), l: Number(v.l) || 0, b: Number(v.b) || 0, h: Number(v.h) || 0,
      contentType: v.ctype, declared: Number(v.declared) || 0, insurance: !!v.insure, ewayBill: v.ewb, ewayBillLater: !!v.ewbLater,
      sender: { name: v.sName, phone: v.sPhone, email: v.sEmail, address: v.sAddr, landmark: v.sLandmark, gstin: v.sGstin.toUpperCase() },
      receiver: { name: v.rName, phone: v.rPhone, email: v.rEmail, address: v.rAddr, landmark: v.rLandmark },
      pickupDate: v.pickupDate, slot: v.slot, notes: v.notes,
    };
  }
  function summaryText(pl, q) {
    return [`*New booking request - ${S.biz}*`, `Service: ${q.serviceLabel} (${q.zone} zone)`, `Route: ${pl.fromPin} (${q.fromState}) -> ${pl.toPin} (${q.toState})`,
      `Weight: ${q.chargeableKg} kg charged | Content: ${pl.contentType} | Declared: Rs ${pl.declared}`, pl.ewayBill ? `E-way bill: ${pl.ewayBill}` : "",
      `Sender: ${pl.sender.name}, ${pl.sender.phone}, ${pl.sender.address}`, `Receiver: ${pl.receiver.name}, ${pl.receiver.phone}, ${pl.receiver.address}`,
      `Pickup: ${pl.pickupDate} ${pl.slot}`, `Estimated total (incl. GST): ${formatINR(q.total)}`].filter(Boolean).join("\n");
  }
  function renderReview() {
    const pl = payload(), q = last;
    $("#review").innerHTML = `<div class="grid g2"><div class="box"><h4>Pickup from</h4><p>${esc(pl.sender.name)}<br>${esc(pl.sender.address)}<br>PIN ${esc(pl.fromPin)} &middot; ${esc(q.fromState)}<br>${esc(pl.sender.phone)}</p></div>
      <div class="box"><h4>Deliver to</h4><p>${esc(pl.receiver.name)}<br>${esc(pl.receiver.address)}<br>PIN ${esc(pl.toPin)} &middot; ${esc(q.toState)}<br>${esc(pl.receiver.phone)}</p></div></div>
      <p><b>${esc(q.serviceLabel)}</b> &middot; ${q.chargeableKg} kg &middot; pickup ${esc(pl.pickupDate)}, ${esc(pl.slot)}</p>${breakdownHTML(q)}`;
    const online = !!(S.apiOn && S.rzp);
    $("#payBtn").style.display = online ? "" : "none";
    $("#waBtn").style.display = online ? "none" : "";
    $("#modeNote").innerHTML = online
      ? '<div class="notice info">You will pay securely through our payment gateway. Pickup is scheduled only after payment succeeds.</div>'
      : '<div class="notice warn">Online payment is not switched on yet. Send your booking request on WhatsApp and we will confirm the price and share a payment link before pickup.</div>';
  }
  $("#waBtn").addEventListener("click", () => {
    if (!consentOK()) return;
    const pl = payload(); window.open(`https://wa.me/${S.wa}?text=${encodeURIComponent(summaryText(pl, last))}`, "_blank", "noopener");
  });
  const consentOK = () => {
    if (!f.agree.checked || !f.noProhibited.checked) { toast("Please accept the terms and the prohibited-items declaration"); return false; }
    return true;
  };
  function loadRzp() {
    return new Promise((res, rej) => {
      if (window.Razorpay) return res();
      const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = res; s.onerror = () => rej(new Error("Payment script blocked")); document.head.append(s);
    });
  }
  $("#payBtn").addEventListener("click", async (e) => {
    e.preventDefault(); if (!consentOK()) return;
    const btn = e.currentTarget; btn.disabled = true; const label = btn.innerHTML; btn.textContent = "Please wait...";
    try {
      const ts = f.elements["cf-turnstile-response"]?.value;
      const r = await fetch(S.api + "/api/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...payload(), turnstile: ts }) });
      const o = await r.json();
      if (!o.ok) throw new Error(o.error || "Could not create order");
      await loadRzp();
      const rz = new window.Razorpay({
        key: o.key || S.rzp, amount: o.amount, currency: "INR", name: S.biz, description: `Courier booking ${o.ref}`, order_id: o.orderId,
        prefill: { name: f.sName.value, email: f.sEmail.value, contact: f.sPhone.value },
        theme: { color: "#6c4dff" },
        handler: async (resp) => {
          try {
            const v = await (await fetch(S.api + "/api/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ref: o.ref, ...resp }) })).json();
            if (!v.ok) throw new Error(v.error || "Verification failed");
            done(v);
          } catch (err) { $("#modeNote").innerHTML = `<div class="notice bad">Payment received but confirmation failed: ${esc(err.message)}. Please call ${esc(S.phone)} with reference <b>${esc(o.ref)}</b>.</div>`; }
        },
        modal: { ondismiss: () => { btn.disabled = false; btn.innerHTML = label; } },
      });
      rz.open();
    } catch (err) {
      $("#modeNote").innerHTML = `<div class="notice bad">${esc(err.message)}</div>`; btn.disabled = false; btn.innerHTML = label;
    }
  });
  function done(v) {
    f.innerHTML = `<div class="success"><svg class="ic" viewBox="0 0 64 64"><circle class="a" cx="32" cy="32" r="26"/><path class="tick" d="M19 33l9 9 18-20" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <h2>Booking confirmed!</h2><p>Your booking reference is <b>${esc(v.ref)}</b>.${v.awb ? ` Waybill (AWB): <b>${esc(v.awb)}</b>.` : " Your waybill number will be shared by SMS/email once the pickup is scheduled."}</p>
      <p>We have been notified and will collect your parcel in the slot you chose. Keep the invoice copy with the parcel.</p>
      <a class="btn primary" href="${url("/track/")}">Track shipment</a></div>`;
    $(".stepper").style.display = "none"; window.scrollTo({ top: 0, behavior: "smooth" });
  }
})();
