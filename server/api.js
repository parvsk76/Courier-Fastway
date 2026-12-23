// Fastway Courier - backend: Cloudflare Pages worker (advanced mode) + D1 database. Same domain as the site.
// Public : /api/rates /api/order /api/verify /api/razorpay-webhook /api/contact /api/partner-apply /api/track /api/invoice /api/label
//          /api/auth/google /api/auth/login /api/auth/code /api/auth/set-password /api/me /api/logout /api/my-bookings
// Admin  : /api/admin/*  (Google-verified e-mails listed in ADMIN_EMAILS only)      Partner: /api/partner/*  (active partner e-mails)
// Secrets live in Cloudflare Pages > Settings > Variables and Secrets - see SETUP.md. Nothing secret is in the website.
// RATES (full sheet incl. buy rates) and CONF (business details) are injected by build.py into dist/_worker.js.
import { quote, isPin, pinState, stateCode } from "./pricing.js";

const json = (o, status = 200, h = {}) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", ...h } });
const enc = new TextEncoder();
let CTX = null;
const bg = async (p) => { if (CTX && CTX.waitUntil) CTX.waitUntil(p.catch(() => {})); else await p.catch(() => {}); };

const allowedOrigins = (env, req) => [new URL(req.url).origin, ...(env.ALLOWED_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean)];
function cors(env, req) {
  const origin = req.headers.get("origin") || "";
  const h = { vary: "origin", "cache-control": "no-store" };
  if (origin && allowedOrigins(env, req).includes(origin)) Object.assign(h, { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type" });
  return h;
}
const originOk = (env, req) => { const o = req.headers.get("origin"); return !o || allowedOrigins(env, req).includes(o); };

// ---------------------------------------------------------------- Google sign-in + sessions
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64uDec = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const jsonDec = (s) => JSON.parse(new TextDecoder().decode(b64uDec(s)));

/** Verifies a Google ID token (RS256) as Google documents: signature via Google's public keys, iss, aud, exp, email_verified. */
export async function verifyGoogleIdToken(token, clientId, getJwks, nowSec = Math.floor(Date.now() / 1000)) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new Error("bad token");
  const header = jsonDec(parts[0]), p = jsonDec(parts[1]);
  if (header.alg !== "RS256") throw new Error("bad alg");
  const jwk = ((await getJwks()).keys || []).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("unknown key");
  const key = await crypto.subtle.importKey("jwk", { ...jwk, ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64uDec(parts[2]), enc.encode(parts[0] + "." + parts[1]));
  if (!ok) throw new Error("bad signature");
  if (!["accounts.google.com", "https://accounts.google.com"].includes(p.iss)) throw new Error("bad issuer");
  if (!clientId || p.aud !== clientId) throw new Error("bad audience");
  if (!(p.exp > nowSec)) throw new Error("expired");
  if (p.email_verified !== true && p.email_verified !== "true") throw new Error("email not verified");
  return { sub: p.sub, email: String(p.email).toLowerCase(), name: p.name || "", picture: p.picture || "" };
}
const googleJwks = async () => (await fetch("https://www.googleapis.com/oauth2/v3/certs", { cf: { cacheTtl: 3600, cacheEverything: true } })).json();

async function hmacHex(secret, msg) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const safeEq = (a, b) => a.length === b.length && [...a].reduce((r, c, i) => r | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;
async function signSession(env, user) {
  const payload = b64u(enc.encode(JSON.stringify({ ...user, exp: Date.now() + 30 * 86400000 })));
  return payload + "." + (await hmacHex(env.SESSION_SECRET, payload));
}
async function getSession(env, req) {
  const m = (req.headers.get("cookie") || "").match(/(?:^|;\s*)ssc_sess=([^;]+)/);
  if (!m || !env.SESSION_SECRET) return null;
  const [payload, sig] = m[1].split(".");
  if (!payload || !sig || !safeEq(await hmacHex(env.SESSION_SECRET, payload), sig)) return null;
  try { const u = jsonDec(payload); return u.exp > Date.now() ? u : null; } catch { return null; }
}
const cookie = (val, maxAge, req) => `ssc_sess=${val}; Path=/; HttpOnly; ${new URL(req.url).protocol === "https:" ? "Secure; " : ""}SameSite=Lax; Max-Age=${maxAge}`;

const clean = (s, n = 300) => String(s ?? "").replace(/[<>]/g, "").trim().slice(0, n);
const nz = (v) => (v === undefined ? null : v);
const rupees = (p) => "Rs " + (Number(p || 0) / 100).toFixed(2);
const digits10 = (s) => String(s || "").replace(/\D/g, "").slice(-10);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// IST (UTC+5:30) date helpers - GST dates and financial years follow Indian time
const istDate = (d = new Date()) => new Date(d.getTime() + 19800000).toISOString().slice(0, 10);
const fyOf = (dateStr) => { const y = +dateStr.slice(0, 4), m = +dateStr.slice(5, 7); const s = m >= 4 ? y : y - 1; return String(s).slice(2) + "-" + String(s + 1).slice(2); };

const STATUS_LABEL = { created: "Awaiting payment", booked: "Booked - pickup being arranged", assigned: "Pickup partner assigned", picked_up: "Picked up", in_transit: "In transit", out_for_delivery: "Out for delivery", delivered: "Delivered", rto: "Returning to sender (RTO)", cancelled: "Cancelled" };

// ---------------------------------------------------------------- database (Cloudflare D1, binding name: DB)
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS bookings(ref TEXT PRIMARY KEY, order_id TEXT, status TEXT, ship_status TEXT, source TEXT, created TEXT, bdate TEXT, paid_at TEXT, pickup_date TEXT, slot TEXT,
    user_email TEXT, offer TEXT, courier TEXT, courier_name TEXT, service_label TEXT, mode TEXT, zone TEXT, from_pin TEXT, to_pin TEXT, from_state TEXT, to_state TEXT, weight REAL, content_type TEXT, declared INTEGER,
    customer_name TEXT, customer_gstin TEXT, customer_phone TEXT, customer_email TEXT, customer_address TEXT, receiver_name TEXT, receiver_phone TEXT, receiver_email TEXT, receiver_address TEXT,
    taxable INTEGER, cgst INTEGER, sgst INTEGER, igst INTEGER, total INTEGER, cost INTEGER, margin INTEGER, partner_commission INTEGER, gateway_fee INTEGER,
    pos_state TEXT, pos_code TEXT, tax_type TEXT, gst_rate REAL, invoice_no TEXT, invoice_date TEXT, payment_id TEXT, payment_mode TEXT, awb TEXT, partner_id INTEGER, partner_name TEXT,
    refund INTEGER DEFAULT 0, cn_no TEXT, cn_date TEXT, ewaybill TEXT, notes TEXT, data TEXT, updated TEXT)`,
  `CREATE INDEX IF NOT EXISTS ix_b_inv ON bookings(invoice_date)`,
  `CREATE INDEX IF NOT EXISTS ix_b_order ON bookings(order_id)`,
  `CREATE INDEX IF NOT EXISTS ix_b_user ON bookings(user_email)`,
  `CREATE TABLE IF NOT EXISTS partners(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, phone TEXT, email TEXT, telegram_chat TEXT, pins TEXT, states TEXT, commission_pct REAL DEFAULT 0, active INTEGER DEFAULT 1, notes TEXT, created TEXT)`,
  `CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT)`,
  `CREATE TABLE IF NOT EXISTS counters(k TEXT PRIMARY KEY, n INTEGER)`,
  `CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT, at TEXT, status TEXT, note TEXT, by TEXT)`,
  `CREATE INDEX IF NOT EXISTS ix_e_ref ON events(ref)`,
  `CREATE TABLE IF NOT EXISTS inbox(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, created TEXT, status TEXT, name TEXT, phone TEXT, email TEXT, data TEXT)`,
  `CREATE TABLE IF NOT EXISTS awb_pool(awb TEXT PRIMARY KEY, courier TEXT, status TEXT, ref TEXT, added TEXT, used TEXT)`,
  `CREATE INDEX IF NOT EXISTS ix_awb ON awb_pool(courier,status)`,
  `CREATE TABLE IF NOT EXISTS wallet(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, courier TEXT, type TEXT, amount INTEGER, ref TEXT, note TEXT, by TEXT)`,
  `CREATE INDEX IF NOT EXISTS ix_w ON wallet(courier,ref)`,
  `CREATE TABLE IF NOT EXISTS users(email TEXT PRIMARY KEY, name TEXT, pass TEXT, sv INTEGER, created TEXT)`,
  `CREATE TABLE IF NOT EXISTS auth_codes(email TEXT PRIMARY KEY, code TEXT, exp INTEGER, tries INTEGER)`,
  `CREATE TABLE IF NOT EXISTS auth_limit(key TEXT PRIMARY KEY, n INTEGER, until INTEGER)`,
  `CREATE TABLE IF NOT EXISTS notif_log(id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT, at TEXT, channel TEXT, recipient TEXT, ok INTEGER, info TEXT)`,
];
let schemaReady = false;
async function ensureDb(env) {
  if (!env.DB) throw Object.assign(new Error("D1 database not bound"), { code: "NO_DB" });
  if (schemaReady) return;
  await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
  schemaReady = true;
}
const q1 = (env, sql, ...b) => env.DB.prepare(sql).bind(...b.map(nz)).first();
const qa = async (env, sql, ...b) => (await env.DB.prepare(sql).bind(...b.map(nz)).all()).results || [];
const qr = (env, sql, ...b) => env.DB.prepare(sql).bind(...b.map(nz)).run();
async function insertRow(env, table, obj) {
  const k = Object.keys(obj);
  return qr(env, `INSERT INTO ${table}(${k.join(",")}) VALUES(${k.map(() => "?").join(",")})`, ...k.map((x) => obj[x]));
}
async function updateRow(env, table, keyCol, keyVal, obj) {
  const k = Object.keys(obj);
  return qr(env, `UPDATE ${table} SET ${k.map((x) => x + "=?").join(",")} WHERE ${keyCol}=?`, ...k.map((x) => obj[x]), keyVal);
}
async function nextCounter(env, key) {
  const r = await q1(env, "INSERT INTO counters(k,n) VALUES(?,1) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n", key);
  return r.n;
}
async function addEvent(env, ref, status, note, by) {
  await qr(env, "INSERT INTO events(ref,at,status,note,by) VALUES(?,?,?,?,?)", ref, new Date().toISOString(), status, note || "", by || "system");
}

// ---------------------------------------------------------------- settings + rates (editable live from the Admin dashboard)
async function getSettings(env) {
  const s = {}; for (const r of await qa(env, "SELECT k,v FROM settings")) s[r.k] = r.v; return s;
}
const setSetting = (env, k, v) => qr(env, "INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, String(v));
/** Which courier companies customers can see. Admin > Couriers toggles these; unticked couriers stay in Admin only. */
function couriersOn(s) {
  if (s.couriers_on) { try { const a = JSON.parse(s.couriers_on); if (Array.isArray(a)) return a; } catch { /* use default */ } }
  return RATES.couriers_on || [];
}
function fullRates(s) {
  let r = JSON.parse(JSON.stringify(RATES));
  if (s.rates) { try { const o = JSON.parse(s.rates); r = { ...r, ...o, services: o.services || r.services }; } catch { /* keep baked rates */ } }
  r.supplier_state = CONF.state;
  r.couriers_on = couriersOn(s);
  return r;
}
/** Customer-facing rate sheet: zone rates already include our markup; buy rates and markup % are never exposed. */
function publicRates(r) {
  const { couriers_on: on = [], ...base } = r;
  const out = { ...base, services: {} };
  for (const [id, s] of Object.entries(r.services)) {
    if (s.active === false || !on.includes(s.courier)) continue;
    const m = 1 + (Number(s.markup_pct) || 0) / 100, z = {};
    for (const [k, [a, b]] of Object.entries(s.zones)) z[k] = [Math.round(a * m * 100) / 100, Math.round(b * m * 100) / 100];
    const { markup_pct, note, ...rest } = s;
    out.services[id] = { ...rest, markup_pct: 0, zones: z };
  }
  return out;
}

// ---------------------------------------------------------------- notifications (WhatsApp + e-mail to customers, Telegram/e-mail to owner and partners)
async function logNotif(env, ref, channel, to, ok, info) {
  try { await qr(env, "INSERT INTO notif_log(ref,at,channel,recipient,ok,info) VALUES(?,?,?,?,?,?)", ref || "", new Date().toISOString(), channel, String(to).slice(0, 80), ok ? 1 : 0, String(info || "").slice(0, 200)); } catch { /* logging must never break a booking */ }
}
async function sendMail(env, to, subject, text, ref) {
  if (!to) return false;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#222">${esc(text).replace(/\n/g, "<br>")}<hr style="border:none;border-top:1px solid #eee;margin:18px 0"><small style="color:#777">${esc(CONF.name)} - operated by ${esc(CONF.legal)}, ${esc(CONF.address)}. Support: ${esc(CONF.email)} / ${esc(CONF.phone)}</small></div>`;
  const from = env.MAIL_FROM || CONF.email;
  try {
    let r;
    if (env.BREVO_API_KEY) {
      r = await fetch("https://api.brevo.com/v3/smtp/email", { method: "POST", headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ sender: { name: CONF.name, email: from }, to: [{ email: to }], replyTo: { email: CONF.email }, subject, htmlContent: html, textContent: text }) });
    } else if (env.RESEND_API_KEY) {
      r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ from: env.MAIL_FROM ? `${CONF.name} <${env.MAIL_FROM}>` : "onboarding@resend.dev", to: [to], reply_to: CONF.email, subject, html, text }) });
    } else { await logNotif(env, ref, "email", to, false, "no mail provider configured"); return false; }
    await logNotif(env, ref, "email", to, r.ok, r.ok ? "sent" : "HTTP " + r.status);
    return r.ok;
  } catch (e) { await logNotif(env, ref, "email", to, false, String(e.message || e)); return false; }
}
// WhatsApp Business Cloud API (Meta). Business-initiated messages MUST use a template approved in Meta Business Manager - see SETUP.md.
async function sendWhatsApp(env, phone, template, params, ref) {
  const p = digits10(phone);
  if (p.length !== 10) return false;
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID) { await logNotif(env, ref, "whatsapp", p, false, "WhatsApp Cloud API not configured"); return false; }
  try {
    const r = await fetch(`https://graph.facebook.com/v21.0/${env.WHATSAPP_PHONE_ID}/messages`, { method: "POST", headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: "91" + p, type: "template", template: { name: template, language: { code: env.WHATSAPP_LANG || "en" }, components: [{ type: "body", parameters: params.map((t) => ({ type: "text", text: String(t).slice(0, 200) })) }] } }) });
    const j = await r.json().catch(() => ({}));
    await logNotif(env, ref, "whatsapp", p, r.ok, r.ok ? "sent" : (j?.error?.message || "HTTP " + r.status));
    return r.ok;
  } catch (e) { await logNotif(env, ref, "whatsapp", p, false, String(e.message || e)); return false; }
}
async function sendTelegram(env, chat, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !chat) return false;
  try { const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, text: text.slice(0, 3900) }) }); return r.ok; } catch { return false; }
}
async function notifyOwner(env, subject, text, ref) {
  const jobs = [sendTelegram(env, env.TELEGRAM_CHAT_ID, subject + "\n" + text)];
  for (const a of adminList(env)) jobs.push(sendMail(env, a, subject, text, ref));
  await Promise.allSettled(jobs);
}
const adminList = (env) => [...new Set([...(CONF.admins || []), ...String(env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)])];
const isAdmin = (env, email) => !!email && adminList(env).includes(String(email).toLowerCase());

async function invToken(env, ref) { return env.SESSION_SECRET ? (await hmacHex(env.SESSION_SECRET, "inv:" + ref)).slice(0, 24) : ""; }
const trackLink = (ref) => `${CONF.site}/track/?ref=${encodeURIComponent(ref)}`;

function bookingText(b, paid) {
  return [`${paid ? "PAID BOOKING" : "New booking"} ${b.ref}  (${b.source})`, `Courier: ${b.courier_name} - ${b.service_label} | ${b.zone} zone | ${b.weight} kg`,
    `Route: ${b.from_pin} (${b.from_state}) -> ${b.to_pin} (${b.to_state})`, `Content: ${b.content_type} | Declared: Rs ${b.declared}`,
    b.ewaybill ? `E-way bill: ${b.ewaybill}` : "", `Pickup: ${b.pickup_date} ${b.slot}`, `Sender: ${b.customer_name} ${b.customer_phone} ${b.customer_email}${b.customer_gstin ? " GSTIN " + b.customer_gstin : ""}`,
    `  ${b.customer_address}`, `Receiver: ${b.receiver_name} ${b.receiver_phone}`, `  ${b.receiver_address}`, b.notes ? `Notes: ${b.notes}` : "",
    `Customer paid: ${rupees(b.total)} (GST ${rupees((b.cgst || 0) + (b.sgst || 0) + (b.igst || 0))}; ${b.pos_state})`, `Our cost: ${rupees(b.cost)} | Margin: ${rupees(b.margin)} | Partner commission: ${rupees(b.partner_commission)}`,
    b.awb ? `AWB: ${b.awb}` : "AWB: NOT ALLOTTED - upload AWB numbers in Admin > AWB pool (or type one in the booking)", b.invoice_no ? `Invoice: ${b.invoice_no}` : "", b.partner_name ? `Assigned to: ${b.partner_name}` : "NO LOCAL PARTNER MATCHED - assign one in Admin > Bookings", b.payment_id ? `Payment: ${b.payment_id}` : ""].filter(Boolean).join("\n");
}
async function notifyAfterPaid(env, b, partner) {
  const tok = await invToken(env, b.ref);
  const inv = `${CONF.site}/api/invoice?ref=${b.ref}&t=${tok}`;
  const jobs = [notifyOwner(env, `PAID BOOKING ${b.ref} - ${b.courier_name} ${rupees(b.total)}`, bookingText(b, true), b.ref)];
  if (partner) {
    const pt = `NEW PICKUP ${b.ref}\nCourier: ${b.courier_name} (${b.service_label})\nPickup: ${b.pickup_date} ${b.slot}\nFrom: ${b.customer_name}, ${b.customer_phone}\n${b.customer_address}, PIN ${b.from_pin}\nTo: ${b.to_state} (${b.to_pin})\nWeight (declared): ${b.weight} kg | Content: ${b.content_type} | Declared value: Rs ${b.declared}\n${b.ewaybill ? "E-way bill: " + b.ewaybill + "\n" : ""}${b.notes ? "Notes: " + b.notes + "\n" : ""}${b.awb ? "AWB: " + b.awb + "\n" : "AWB: not allotted yet - the admin will add it\n"}Label (print and paste on the parcel): ${inv.replace("/api/invoice", "/api/label")}\nAt pickup: scan the label barcode in ${CONF.site}/admin/ -> Scan pickup (customer is told automatically).\nCheck the parcel is packed, weigh it, check for prohibited items, then update status in ${CONF.site}/admin/ (sign in with ${partner.email || "your registered Google account"}).`;
    jobs.push(sendTelegram(env, partner.telegram_chat, pt), sendMail(env, partner.email, `New pickup ${b.ref} - ${b.pickup_date}`, pt, b.ref), sendWhatsApp(env, partner.phone, env.WA_TPL_PARTNER || "pickup_assigned", [partner.name, b.ref, b.pickup_date + " " + b.slot, b.customer_phone], b.ref));
  }
  const cust = `Hello ${b.customer_name},\n\nYour booking ${b.ref} is confirmed and paid (${rupees(b.total)}).\nCarrier: ${b.courier_name} - ${b.service_label}\nPickup: ${b.pickup_date}, ${b.slot}\n${partner ? `Local pickup partner: ${partner.name}, ${partner.phone}\n` : "Our team will confirm your pickup person shortly.\n"}\n${b.awb ? `Waybill (AWB): ${b.awb} (${b.courier_name})\n` : ""}Track your parcel: ${trackLink(b.ref)}\n(Use the last 4 digits of your mobile number when asked.)\nTax invoice: ${inv}\nShipping label (print and paste on the parcel): ${inv.replace('/api/invoice','/api/label')}\n\nPlease pack the parcel securely and keep the invoice copy with it.\nThank you for choosing ${CONF.name}.`;
  jobs.push(sendMail(env, b.customer_email, `Booking confirmed ${b.ref} - ${CONF.name}`, cust, b.ref),
    sendWhatsApp(env, b.customer_phone, env.WA_TPL_CONFIRM || "booking_confirmed", [b.customer_name, b.ref, b.courier_name, b.pickup_date + " " + b.slot, trackLink(b.ref)], b.ref));
  if (b.receiver_email || b.receiver_phone) {
    const rec = `Hello ${b.receiver_name},\n\nA parcel from ${b.customer_name} is being sent to you via ${b.courier_name} (booking ${b.ref}).\nTrack it here: ${trackLink(b.ref)}  (enter the last 4 digits of your mobile number).\n\n${CONF.name}, ${CONF.phone}`;
    jobs.push(sendMail(env, b.receiver_email, `A parcel is on its way to you - ${b.ref}`, rec, b.ref),
      sendWhatsApp(env, b.receiver_phone, env.WA_TPL_RECEIVER || "parcel_on_the_way", [b.receiver_name, b.customer_name, b.ref, trackLink(b.ref)], b.ref));
  }
  await Promise.allSettled(jobs);
}
async function notifyStatus(env, b, status, note) {
  if (!["picked_up", "in_transit", "out_for_delivery", "delivered", "rto", "cancelled", "in_transit_awb"].includes(status)) return;
  const lab = STATUS_LABEL[status] || "Waybill number issued";
  const txt = `Hello ${b.customer_name},\n\nUpdate for booking ${b.ref}: ${lab}.${b.awb ? `\nWaybill (AWB): ${b.awb} (${b.courier_name})` : ""}${note ? "\n" + note : ""}\n\nTrack: ${trackLink(b.ref)}\n\n${CONF.name}, ${CONF.phone}`;
  const jobs = [sendMail(env, b.customer_email, `${lab} - ${b.ref}`, txt, b.ref), sendWhatsApp(env, b.customer_phone, env.WA_TPL_UPDATE || "shipment_update", [b.customer_name, b.ref, lab, trackLink(b.ref)], b.ref)];
  if (["out_for_delivery", "delivered"].includes(status)) {
    jobs.push(sendMail(env, b.receiver_email, `${lab} - ${b.ref}`, txt.replace(`Hello ${b.customer_name}`, `Hello ${b.receiver_name}`), b.ref),
      sendWhatsApp(env, b.receiver_phone, env.WA_TPL_UPDATE || "shipment_update", [b.receiver_name, b.ref, lab, trackLink(b.ref)], b.ref));
  }
  await Promise.allSettled(jobs);
}

// ---------------------------------------------------------------- Blue Dart (OPTIONAL, off by default - needs credentials issued to YOUR account)
async function bdToken(env) {
  const r = await fetch(`${env.BLUEDART_BASE || "https://apigateway.bluedart.com"}/in/transportation/token/v1/login`, { headers: { ClientID: env.BLUEDART_CLIENT_ID, clientSecret: env.BLUEDART_CLIENT_SECRET } });
  const j = await r.json(); if (!j.JWTToken) throw new Error("Blue Dart auth failed"); return j.JWTToken;
}
async function bdTrack(env, awb) {
  const base = env.BLUEDART_BASE || "https://apigateway.bluedart.com"; const jwt = await bdToken(env);
  const u = `${base}/in/transportation/tracking/v1?handler=tnt&action=custawbquery&loginid=${env.BLUEDART_LOGIN_ID}&awb=awb&numbers=${encodeURIComponent(awb)}&format=json&lickey=${env.BLUEDART_LICENSE_KEY}&verno=1&scan=1`;
  return (await fetch(u, { headers: { JWTToken: jwt } })).json();
}

// ---------------------------------------------------------------- partners
function matchPartner(partners, pin, state) {
  let best = null, bl = -1;
  for (const p of partners) {
    if (!p.active) continue;
    for (const pre of String(p.pins || "").split(/[,\s]+/).filter(Boolean)) if (String(pin).startsWith(pre) && pre.length > bl) { best = p; bl = pre.length; }
  }
  if (best) return best;
  const st = String(state || "").toLowerCase();
  return partners.find((p) => p.active && String(p.states || "").split(",").map((s) => s.trim().toLowerCase()).some((x) => x === st || x === "*")) || null;
}
async function assignPartner(env, b, forced) {
  const partners = await qa(env, "SELECT * FROM partners");
  const p = forced || matchPartner(partners, b.from_pin, b.from_state);
  if (!p) return null;
  const commission = Math.round((b.margin || 0) * (Number(p.commission_pct) || 0) / 100);
  await updateRow(env, "bookings", "ref", b.ref, { partner_id: p.id, partner_name: p.name, partner_commission: commission, ship_status: b.ship_status === "booked" ? "assigned" : b.ship_status, updated: new Date().toISOString() });
  await addEvent(env, b.ref, "assigned", `Pickup partner: ${p.name}`, "system");
  return p;
}

// ---------------------------------------------------------------- order creation (shared by online checkout and walk-in entry)
const taxSplit = (q) => { const o = { cgst: 0, sgst: 0, igst: 0 }; for (const l of q.taxLines) { if (l.label.startsWith("CGST")) o.cgst = l.paise; else if (l.label.includes("SGST")) o.sgst = l.paise; else if (l.label.startsWith("IGST")) o.igst = l.paise; } return o; };

async function buildBooking(env, d, s) {
  const full = fullRates(s), pub = publicRates(full);
  const errs = [];
  if (!isPin(d.fromPin) || !isPin(d.toPin)) errs.push("Invalid PIN code");
  if (!/^[6-9]\d{9}$/.test(digits10(d.sender?.phone))) errs.push("Invalid sender mobile");
  if (!/^[6-9]\d{9}$/.test(digits10(d.receiver?.phone))) errs.push("Invalid receiver mobile");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(d.sender?.email || ""))) errs.push("A valid sender e-mail is required");
  if (d.receiver?.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(d.receiver.email))) errs.push("Invalid receiver e-mail");
  if (!d.sender?.name || !d.receiver?.name || !d.sender?.address || !d.receiver?.address) errs.push("Missing address details");
  if (!pub.services[d.service]) errs.push("This courier option is not available right now");
  const input = { service: d.service, fromPin: d.fromPin, toPin: d.toPin, weight: d.weight, l: d.l, b: d.b, h: d.h, declared: d.declared, insurance: d.insurance, gstin: d.sender?.gstin };
  const q = quote(pub, input, CONF.state);
  if (!q.ok) errs.push(...q.errors);
  if (q.ok && q.ewayBillNeeded && !/^\d{12}$/.test(String(d.ewayBill || "")) && !d.ewayBillLater) errs.push("E-way bill number required for this value");
  if (errs.length) return { error: errs[0] };
  const cq = quote(full, input, CONF.state);                      // same parcel at OUR buy rate
  const insurance = q.lines.find((l) => l.label.startsWith("Shipment insurance"))?.paise || 0;
  const cost = cq.costPaise;
  const margin = q.taxableAmount - insurance - cost;
  const t = taxSplit(q);
  const feePct = Number(s.gateway_fee_pct ?? 2);
  const gatewayFee = d.__offline ? 0 : Math.round(q.total * feePct / 100 * 1.18);   // estimate: gateway fee + 18% GST on the fee
  const now = new Date();
  const sd = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, clean(v)]));
  const sender = sd(d.sender), receiver = sd(d.receiver);
  const ref = "FW" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
  return { q, rec: {
    ref, status: "created", ship_status: "booked", created: now.toISOString(), bdate: istDate(now), pickup_date: clean(d.pickupDate, 10), slot: clean(d.slot, 40),
    offer: d.service, courier: q.courier, courier_name: q.courierName, service_label: q.serviceLabel, mode: q.mode, zone: q.zone, from_pin: d.fromPin, to_pin: d.toPin, from_state: q.fromState, to_state: q.toState,
    weight: q.chargeableKg, content_type: clean(d.contentType, 40), declared: Number(d.declared) || 0,
    customer_name: sender.name, customer_gstin: (sender.gstin || "").toUpperCase(), customer_phone: digits10(sender.phone), customer_email: (sender.email || "").toLowerCase(), customer_address: [sender.address, sender.landmark].filter(Boolean).join(", "),
    receiver_name: receiver.name, receiver_phone: digits10(receiver.phone), receiver_email: (receiver.email || "").toLowerCase(), receiver_address: [receiver.address, receiver.landmark].filter(Boolean).join(", "),
    taxable: q.taxableAmount, cgst: t.cgst, sgst: t.sgst, igst: t.igst, total: q.total, cost, margin, partner_commission: 0, gateway_fee: gatewayFee,
    pos_state: q.placeOfSupply, pos_code: stateCode(q.placeOfSupply), tax_type: q.taxType, gst_rate: pub.gst_percent, ewaybill: clean(d.ewayBill, 12), notes: clean(d.notes), data: JSON.stringify({ lines: q.lines, eta: q.eta }), updated: now.toISOString(),
  } };
}

async function createOrder(env, req, sess) {
  const d = await req.json();
  const s = await getSettings(env);
  if (s.accepting !== "1") return { ok: false, error: "Online booking is not open yet. Please call us to book." };
  if (!(await verifyTurnstile(env, d.turnstile, req.headers.get("cf-connecting-ip")))) return { ok: false, error: "Anti-spam check failed. Please retry." };
  const r = await buildBooking(env, d, s);
  if (r.error) return { ok: false, error: r.error };
  const { q, rec } = r;
  if (rec.courier === "delhivery" && env.DELHIVERY_TOKEN && dlvMode(env) === "production") {
    const pin = await dlvPin(env, rec.to_pin);
    if (pin.known && (!pin.serviceable || !pin.prepaid)) return { ok: false, error: `Delhivery does not deliver prepaid parcels to PIN ${rec.to_pin}. Please choose another courier.` };
  }
  const auth = "Basic " + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`);
  const res = await fetch("https://api.razorpay.com/v1/orders", { method: "POST", headers: { authorization: auth, "content-type": "application/json" },
    body: JSON.stringify({ amount: q.total, currency: "INR", receipt: rec.ref, notes: { ref: rec.ref, offer: d.service, route: `${d.fromPin}-${d.toPin}` } }) });
  const o = await res.json();
  if (!o.id) return { ok: false, error: "Payment gateway error. Please try again." };
  rec.order_id = o.id; rec.source = "online"; rec.payment_mode = "razorpay"; rec.user_email = sess?.email || null;
  await insertRow(env, "bookings", rec);
  await addEvent(env, rec.ref, "created", "Booking created, awaiting payment", "customer");
  return { ok: true, ref: rec.ref, orderId: o.id, amount: q.total, key: env.RAZORPAY_KEY_ID };
}

/** Idempotent: the UPDATE only succeeds once, so verify + webhook arriving together can never double-invoice. */
// ---------------------------------------------------------------- AWB pool: pre-issued waybill numbers per courier, allotted automatically after payment
async function allocAwb(env, b, by = "system") {
  if (b.awb) return b.awb;
  const r = await q1(env, "UPDATE awb_pool SET status='used', ref=?, used=? WHERE awb=(SELECT awb FROM awb_pool WHERE courier=? AND status='free' ORDER BY added, awb LIMIT 1) AND status='free' RETURNING awb", b.ref, new Date().toISOString(), b.courier);
  if (!r) {
    await addEvent(env, b.ref, b.ship_status || "booked", `No free ${b.courier_name} AWB in the pool - add numbers in Admin > AWB pool`, by);
    await bg(notifyOwner(env, `AWB POOL EMPTY: ${b.courier_name}`, `Booking ${b.ref} is paid but has no AWB because the ${b.courier_name} AWB pool is empty.\nUpload numbers in ${CONF.site}/admin/ -> AWB pool. Waiting bookings get their AWB automatically.`, b.ref));
    return "";
  }
  await updateRow(env, "bookings", "ref", b.ref, { awb: r.awb, updated: new Date().toISOString() });
  await addEvent(env, b.ref, b.ship_status || "booked", `Waybill (AWB) ${r.awb} allotted automatically (${b.courier_name})`, by);
  await walletDebit(env, b);
  const left = await q1(env, "SELECT COUNT(*) n FROM awb_pool WHERE courier=? AND status='free'", b.courier);
  if (left && left.n <= 10) await bg(notifyOwner(env, `AWB pool low: ${b.courier_name} (${left.n} left)`, `Only ${left.n} free ${b.courier_name} AWB numbers remain. Add more in ${CONF.site}/admin/ -> AWB pool.`, b.ref));
  return r.awb;
}
/** Tell customer, partner and owner that an AWB now exists (used when it is added later, not at payment time). */
async function announceAwb(env, b) {
  const tok = await invToken(env, b.ref), lab = `${CONF.site}/api/label?ref=${b.ref}&t=${tok}`;
  const txt = `AWB ${b.awb} (${b.courier_name}) is now on booking ${b.ref}.\nPickup: ${b.pickup_date} ${b.slot}\nSender: ${b.customer_name} ${b.customer_phone}, ${b.customer_address}, PIN ${b.from_pin}\nPrint the label and paste it on the parcel: ${lab}\nAt pickup, scan the barcode in ${CONF.site}/admin/ -> Scan pickup.`;
  const jobs = [notifyStatus(env, b, "in_transit_awb", ""), notifyOwner(env, `AWB ${b.awb} added to ${b.ref}`, txt, b.ref)];
  if (b.partner_id) {
    const p = await q1(env, "SELECT * FROM partners WHERE id=?", b.partner_id);
    if (p) jobs.push(sendTelegram(env, p.telegram_chat, txt), sendMail(env, p.email, `AWB ${b.awb} ready - pickup ${b.ref}`, txt, b.ref), sendWhatsApp(env, p.phone, env.WA_TPL_PARTNER || "pickup_assigned", [p.name, b.ref, b.pickup_date + " " + b.slot, b.customer_phone], b.ref));
  }
  await Promise.allSettled(jobs);
}
async function scanPickup(env, codeIn, pid, by) {
  const code = clean(codeIn, 40).trim();
  if (!code) return { ok: false, error: "Scan or type the AWB / booking ID" };
  const b = await q1(env, "SELECT * FROM bookings WHERE status='paid' AND (awb=? OR upper(ref)=upper(?))", code, code);
  if (!b || (pid && b.partner_id !== pid)) return { ok: false, error: "No paid booking found for this code, or it is not assigned to you." };
  const info = { ref: b.ref, awb: b.awb || "", courier: b.courier_name, weight: b.weight, content: b.content_type, sender: b.customer_name, senderPhone: b.customer_phone, to: `${b.receiver_name}, ${b.to_pin} ${b.to_state}` };
  if (!["booked", "assigned"].includes(b.ship_status)) return { ok: true, already: true, status: STATUS_LABEL[b.ship_status] || b.ship_status, ...info };
  const r = await updateBooking(env, b.ref, { ship_status: "picked_up", note: `Barcode scanned at pickup by ${by}` }, by, pid || null);
  return r.ok ? { ok: true, already: false, status: STATUS_LABEL.picked_up, ...info } : r;
}

// ---------------------------------------------------------------- carrier wallet ledger (our own record of the money kept with each courier)
async function walletAdd(env, courier, type, amount, ref, note, by) {
  await qr(env, "INSERT INTO wallet(at,courier,type,amount,ref,note,by) VALUES(?,?,?,?,?,?,?)", new Date().toISOString(), courier, type, amount, ref || "", note || "", by || "system");
}
async function walletDebit(env, b) {
  if (await q1(env, "SELECT id FROM wallet WHERE courier=? AND ref=? AND type='shipment'", b.courier, b.ref)) return;
  await walletAdd(env, b.courier, "shipment", -(b.cost || 0), b.ref, "Estimated buy cost", "system");
  const s = await getSettings(env), low = Math.round(Number(s.wallet_low || 0) * 100);
  const bal = await q1(env, "SELECT COALESCE(SUM(amount),0) n, COALESCE(SUM(CASE WHEN type='recharge' THEN 1 ELSE 0 END),0) r FROM wallet WHERE courier=?", b.courier);
  if (low && bal.r && bal.n < low) await bg(notifyOwner(env, `Wallet low: ${b.courier_name} ${rupees(bal.n)}`, `Recorded balance with ${b.courier_name} is ${rupees(bal.n)}. Recharge in the courier's own panel, then record it in Admin > Wallet.`, b.ref));
}

// ---------------------------------------------------------------- Delhivery Express (B2C) API - needs DELHIVERY_TOKEN issued to your own account
const DLV_HOSTS = { production: "https://track.delhivery.com", staging: "https://staging-express.delhivery.com" };
const dlvMode = (env) => (/^(prod|live)/i.test(String(env.DELHIVERY_MODE || env.DELHIVERY_ENV || "").trim()) ? "production" : "staging");
const dlvBase = (env) => DLV_HOSTS[dlvMode(env)];
const dlvToken = (env) => String(env.DELHIVERY_TOKEN || "").trim().replace(/^token\s+/i, "");
/* Default goods HSN heading per content type (editable in Admin > Delhivery API; confirm with a CA). */
const HSN_DEFAULTS = { documents: "4911", garments: "6211", books: "4901", electronics: "8543", fragile: "7013", cosmetics: "3304", food: "2106", medicine: "3004", jewellery: "7117", spares: "8708", handicraft: "4420", other: "" };
function hsnFor(s, type) { let m = {}; try { m = JSON.parse(s.dlv_hsn_map || "{}"); } catch { /* none */ } return m[type] || HSN_DEFAULTS[type] || s.dlv_hsn || ""; }
/** Tries the token on both Delhivery servers so a wrong mode or wrong token is obvious. */
async function dlvTest(env) {
  if (!dlvToken(env)) return { ok: false, error: "DELHIVERY_TOKEN is not set (add it in Cloudflare and redeploy)" };
  const res = {};
  for (const m of ["production", "staging"]) {
    try { const r = await fetch(DLV_HOSTS[m] + "/c/api/pin-codes/json/?filter_codes=110001", { headers: { authorization: "Token " + dlvToken(env), accept: "application/json" } }); res[m] = r.status; }
    catch { res[m] = 0; }
  }
  const mode = dlvMode(env), other = mode === "production" ? "staging" : "production";
  if (res[mode] === 200) return { ok: true, message: `Connected: the token works on the ${mode} server.` };
  if (res[other] === 200) return { ok: false, error: `The token works on the ${other} server, but the site is set to ${mode}. Set DELHIVERY_MODE = ${other} in Cloudflare and redeploy.` };
  return { ok: false, error: `Delhivery rejected the token (production HTTP ${res.production}, staging HTTP ${res.staging}). Copy the "Existing API Token" from Delhivery One > API Setup (not the MCP client id/secret), or use "Request Live API Token", then save it as DELHIVERY_TOKEN and redeploy.` };
}
const dlvClean = (v) => String(v ?? "").replace(/[&#%;\\]/g, " ").replace(/\s+/g, " ").trim();
async function dlv(env, path, { method = "GET", body, type } = {}) {
  if (!dlvToken(env)) return { ok: false, status: 0, data: null, text: "DELHIVERY_TOKEN is not set" };
  try {
    const headers = { authorization: "Token " + dlvToken(env), accept: "application/json" }; if (type) headers["content-type"] = type;
    const r = await fetch(dlvBase(env) + path, { method, headers, body });
    const text = await r.text(); let data = null; try { data = JSON.parse(text); } catch { /* not JSON */ }
    return { ok: r.ok, status: r.status, data, text: text.slice(0, 500) };
  } catch (e) { return { ok: false, status: 0, data: null, text: String(e.message || e) }; }
}
/** known=false means the API could not tell us; callers must not block a booking on that. */
async function dlvPin(env, pin) {
  const r = await dlv(env, `/c/api/pin-codes/json/?filter_codes=${encodeURIComponent(pin)}`);
  if (!r.ok || !Array.isArray(r.data?.delivery_codes)) return { known: false, error: r.status === 401 ? `HTTP 401: the ${dlvMode(env)} server rejected the token - press "Test connection" above.` : `HTTP ${r.status}: ${r.text}` };
  const pc = r.data.delivery_codes[0]?.postal_code;
  if (!pc) return { known: true, serviceable: false };
  return { known: true, serviceable: true, prepaid: pc.pre_paid !== "N", pickup: pc.pickup !== "N", district: pc.district || "", remarks: pc.remarks || "" };
}
async function dlvCreate(env, b, s) {
  if (!env.DELHIVERY_WAREHOUSE && !s.dlv_wh) return { ok: false, error: "Set the Delhivery pickup location (warehouse) name" };
  let map = {}; try { map = JSON.parse(s.dlv_wh || "{}"); } catch { /* none */ }
  const location = map[b.partner_id] || map.default || env.DELHIVERY_WAREHOUSE;
  if (!location) return { ok: false, error: "No Delhivery pickup location for this partner and no default" };
  let extra = {}; try { extra = JSON.parse(b.data || "{}"); } catch { /* none */ }
  const shipment = {
    name: dlvClean(b.receiver_name), add: dlvClean(b.receiver_address), pin: b.to_pin, phone: b.receiver_phone, country: "India",
    order: b.ref, payment_mode: "Prepaid", total_amount: b.declared || 0, quantity: "1", weight: Math.round((b.weight || 0.5) * 1000),
    products_desc: dlvClean(b.content_type || "parcel"), shipping_mode: b.mode === "air" ? "Express" : "Surface",
    seller_name: dlvClean(CONF.name), seller_add: dlvClean(CONF.address), seller_gst_tin: CONF.gstin, hsn_code: hsnFor(s, b.content_type), seller_inv: b.invoice_no || "",
    ...(extra.l && extra.b && extra.h ? { shipment_length: String(extra.l), shipment_width: String(extra.b), shipment_height: String(extra.h) } : {}),
    ...(b.ewaybill ? { ewbn: b.ewaybill } : {}),
  };
  const r = await dlv(env, "/api/cmu/create.json", { method: "POST", type: "application/x-www-form-urlencoded", body: "format=json&data=" + encodeURIComponent(JSON.stringify({ shipments: [shipment], pickup_location: { name: location } })) });
  const pk = r.data?.packages?.[0], awb = pk?.waybill;
  if (r.ok && awb && r.data.success !== false && String(pk.status || "").toLowerCase() !== "fail") return { ok: true, awb: String(awb), location };
  const why = [].concat(pk?.remarks || r.data?.rmk || r.data?.error || r.text).join(" ");
  return { ok: false, error: `Delhivery (HTTP ${r.status}): ${String(why).slice(0, 250)}` };
}
const dlvCancel = (env, awb) => dlv(env, "/api/p/edit", { method: "POST", type: "application/json", body: JSON.stringify({ waybill: awb, cancellation: "true" }) });
function dlvStatus(sh) {
  const st = sh?.Status || {}, name = String(st.Status || "").toLowerCase(), type = String(st.StatusType || "").toUpperCase();
  if (type === "RT" || name === "rto") return "rto";
  if (name === "delivered") return "delivered";
  if (name === "dispatched" || name.includes("out for delivery")) return "out_for_delivery";
  if (name.includes("transit")) return "in_transit";
  if (name.includes("picked")) return "picked_up";
  return null;                                   // Manifested / Pending etc: nothing to move yet
}
async function dlvSync(env, by) {
  const rank = { booked: 0, assigned: 1, picked_up: 2, in_transit: 3, out_for_delivery: 4, delivered: 5 };
  // oldest-checked first, small batch: the free Workers plan limits outgoing requests per call
  const rows = await qa(env, "SELECT ref,awb,ship_status FROM bookings WHERE courier='delhivery' AND status='paid' AND awb IS NOT NULL AND awb<>'' AND ship_status NOT IN ('delivered','rto','cancelled') ORDER BY updated LIMIT 8");
  let checked = 0, changed = 0; const errors = [];
  for (const b of rows) {
    const r = await dlv(env, `/api/v1/packages/json/?waybill=${encodeURIComponent(b.awb)}`);
    const sh = r.data?.ShipmentData?.[0]?.Shipment; checked++;
    await updateRow(env, "bookings", "ref", b.ref, { updated: new Date().toISOString() });
    if (!sh) { errors.push(`${b.awb}: HTTP ${r.status}`); continue; }
    const next = dlvStatus(sh);
    if (next && next !== b.ship_status && (next === "rto" || rank[next] > rank[b.ship_status])) { await updateBooking(env, b.ref, { ship_status: next, note: "Synced from Delhivery" }, by, null); changed++; }
  }
  return { ok: true, checked, changed, errors };
}
/** One place that gives a paid booking its AWB: Delhivery API when switched on, otherwise the AWB pool. */
async function assignAwb(env, b, by = "system") {
  if (b.awb) return { awb: b.awb };
  const s = await getSettings(env);
  if (b.courier === "delhivery" && s.dlv_auto === "1" && env.DELHIVERY_TOKEN) {
    const r = await dlvCreate(env, b, s);
    if (!r.ok) {
      await addEvent(env, b.ref, b.ship_status || "booked", `AWB not created: ${r.error}`, by);
      await bg(notifyOwner(env, `AWB FAILED ${b.ref}`, `${r.error}\nFix it, then press "Allot AWB" on the booking in ${CONF.site}/admin/.`, b.ref));
      return { awb: "", error: r.error };
    }
    await updateRow(env, "bookings", "ref", b.ref, { awb: r.awb, updated: new Date().toISOString() });
    await addEvent(env, b.ref, b.ship_status || "booked", `Waybill (AWB) ${r.awb} created by Delhivery API (pickup location ${r.location})`, by);
    await walletDebit(env, b);
    return { awb: r.awb };
  }
  const awb = await allocAwb(env, b, by);
  return awb ? { awb } : { awb: "", error: `No free ${b.courier_name} AWB. Add numbers in AWB pool.` };
}

async function markPaid(env, ref, paymentId, mode = "razorpay", by = "system") {
  const now = new Date(), today = istDate(now);
  const res = await qr(env, "UPDATE bookings SET status='paid', payment_id=?, payment_mode=?, paid_at=?, invoice_date=?, updated=? WHERE ref=? AND status='created'", paymentId || "", mode, now.toISOString(), today, now.toISOString(), ref);
  let b = await q1(env, "SELECT * FROM bookings WHERE ref=?", ref);
  if (!b) return null;
  if (!res.meta || res.meta.changes !== 1) return b;
  const n = await nextCounter(env, "inv-" + fyOf(today));
  const invoiceNo = `FW/${fyOf(today)}/${String(n).padStart(5, "0")}`;
  await updateRow(env, "bookings", "ref", ref, { invoice_no: invoiceNo });
  b = await q1(env, "SELECT * FROM bookings WHERE ref=?", ref);
  await addEvent(env, ref, "booked", `Payment received (${mode}). Invoice ${invoiceNo}`, by);
  const partner = await assignPartner(env, b);
  b = await q1(env, "SELECT * FROM bookings WHERE ref=?", ref);
  await assignAwb(env, b, by);
  b = await q1(env, "SELECT * FROM bookings WHERE ref=?", ref);
  await bg(notifyAfterPaid(env, b, partner));
  return b;
}

async function verifyPayment(env, req) {
  const d = await req.json();
  if (!d.ref || !d.razorpay_order_id || !d.razorpay_payment_id || !d.razorpay_signature) return { ok: false, error: "Missing payment data" };
  const b0 = await q1(env, "SELECT order_id FROM bookings WHERE ref=?", d.ref);
  if (!b0 || b0.order_id !== d.razorpay_order_id) return { ok: false, error: "Unknown booking" };
  const expected = await hmacHex(env.RAZORPAY_KEY_SECRET, `${d.razorpay_order_id}|${d.razorpay_payment_id}`);
  if (!safeEq(expected, d.razorpay_signature)) return { ok: false, error: "Payment signature mismatch" };
  const b = await markPaid(env, d.ref, d.razorpay_payment_id);
  return { ok: true, ref: b.ref, invoiceToken: await invToken(env, b.ref), partner: b.partner_name || null };
}

async function webhook(env, req) {
  const body = await req.text();
  const sig = req.headers.get("x-razorpay-signature") || "";
  if (!env.RAZORPAY_WEBHOOK_SECRET || !safeEq(await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, body), sig)) return json({ ok: false }, 401);
  const ev = JSON.parse(body), pay = ev?.payload?.payment?.entity;
  if (ev.event === "payment.captured" && pay?.order_id) {
    const b = await q1(env, "SELECT ref FROM bookings WHERE order_id=?", pay.order_id);
    if (b) await markPaid(env, b.ref, pay.id);
  }
  return json({ ok: true });
}
async function verifyTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip || "" }) });
  return (await r.json()).success === true;
}

// ---------------------------------------------------------------- tax invoice (printable HTML)
function inWords(n) {
  const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (x) => (x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? " " + a[x % 10] : ""));
  const three = (x) => (x >= 100 ? a[Math.floor(x / 100)] + " Hundred" + (x % 100 ? " " : "") : "") + (x % 100 ? two(x % 100) : "");
  if (n === 0) return "Zero";
  let o = ""; const cr = Math.floor(n / 1e7); n %= 1e7; const lk = Math.floor(n / 1e5); n %= 1e5; const th = Math.floor(n / 1e3); n %= 1e3;
  if (cr) o += three(cr) + " Crore "; if (lk) o += two(lk) + " Lakh "; if (th) o += two(th) + " Thousand "; if (n) o += three(n);
  return o.trim();
}
const amountWords = (paise) => { const r = Math.floor(paise / 100), p = paise % 100; return "Rupees " + inWords(r) + (p ? " and " + inWords(p) + " Paise" : "") + " Only"; };
function invoiceHtml(b, credit) {
  const lines = (() => { try { return JSON.parse(b.data).lines || []; } catch { return []; } })();
  const tax = (b.cgst || 0) + (b.sgst || 0) + (b.igst || 0);
  const no = credit ? b.cn_no : b.invoice_no, date = credit ? b.cn_date : b.invoice_date;
  const rows = lines.map((l) => `<tr><td>${esc(l.label)}</td><td class="r">${(l.paise / 100).toFixed(2)}</td></tr>`).join("");
  const taxRows = b.tax_type === "intra"
    ? `<tr><td>CGST @ ${b.gst_rate / 2}%</td><td class="r">${(b.cgst / 100).toFixed(2)}</td></tr><tr><td>SGST/UTGST @ ${b.gst_rate / 2}%</td><td class="r">${(b.sgst / 100).toFixed(2)}</td></tr>`
    : `<tr><td>IGST @ ${b.gst_rate}%</td><td class="r">${(b.igst / 100).toFixed(2)}</td></tr>`;
  return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${credit ? "Credit Note" : "Tax Invoice"} ${esc(no)}</title>
<style>body{font:14px/1.5 Arial,sans-serif;color:#222;margin:0;background:#f4f4f8}.pg{max-width:780px;margin:18px auto;background:#fff;padding:30px;border:1px solid #ddd}h1{font-size:22px;margin:0}table{width:100%;border-collapse:collapse;margin:12px 0}td,th{padding:6px 8px;border-bottom:1px solid #eee;text-align:left;vertical-align:top}.r{text-align:right}.g{display:flex;gap:20px;flex-wrap:wrap}.g>div{flex:1;min-width:230px}small{color:#666}.tot td{font-weight:700;border-top:2px solid #222}.bar{max-width:780px;margin:12px auto;text-align:right}button{padding:8px 16px;font-size:14px;cursor:pointer}@media print{.bar{display:none}body{background:#fff}.pg{border:none;margin:0}}</style></head><body>
<div class="bar"><button onclick="print()">Print / Save as PDF</button></div><div class="pg"><div class="g"><div><h1>${credit ? "CREDIT NOTE" : "TAX INVOICE"}</h1><b>${esc(CONF.legal)}</b> (${esc(CONF.name)})<br>${esc(CONF.address)}<br>GSTIN: <b>${esc(CONF.gstin)}</b><br>Ph: ${esc(CONF.phone)} | ${esc(CONF.email)}</div>
<div><table><tr><td>${credit ? "Credit note no." : "Invoice no."}</td><td><b>${esc(no)}</b></td></tr><tr><td>Date</td><td>${esc(date)}</td></tr>${credit ? `<tr><td>Against invoice</td><td>${esc(b.invoice_no)} / ${esc(b.invoice_date)}</td></tr>` : ""}<tr><td>Booking ref</td><td>${esc(b.ref)}</td></tr><tr><td>Place of supply</td><td>${esc(b.pos_state)} (${esc(b.pos_code)})</td></tr></table></div></div>
<h3>Billed to</h3><p><b>${esc(b.customer_name)}</b><br>${esc(b.customer_address)}<br>PIN ${esc(b.from_pin)}, ${esc(b.from_state)}<br>${b.customer_gstin ? "GSTIN: " + esc(b.customer_gstin) + "<br>" : ""}Mobile: ${esc(b.customer_phone)}</p>
<table><thead><tr><th>Description (SAC 996812 - Courier services)</th><th class="r">Amount (Rs)</th></tr></thead><tbody>
<tr><td colspan="2"><small>${esc(b.courier_name)} - ${esc(b.service_label)} | ${esc(b.from_pin)} (${esc(b.from_state)}) to ${esc(b.to_pin)} (${esc(b.to_state)}) | ${esc(b.weight)} kg${b.awb ? " | AWB " + esc(b.awb) : ""}</small></td></tr>${rows}
<tr><td><b>Taxable value</b></td><td class="r"><b>${(b.taxable / 100).toFixed(2)}</b></td></tr>${taxRows}<tr class="tot"><td>${credit ? "Credit note value" : "Invoice value"}</td><td class="r">${((credit ? b.refund : b.total) / 100).toFixed(2)}</td></tr></tbody></table>
<p><b>Amount in words:</b> ${esc(amountWords(credit ? b.refund : b.total))}</p><p><small>Total GST: Rs ${(tax / 100).toFixed(2)}. Reverse charge: No. ${b.payment_id ? "Payment ref: " + esc(b.payment_id) + " (" + esc(b.payment_mode) + ")." : ""}<br>This is a computer-generated document and needs no signature. Courier services are provided subject to the selected carrier's conditions of carriage and our Terms at ${esc(CONF.site)}/policies/terms-and-conditions/. Disputes: ${esc(CONF.city)} jurisdiction.</small></p></div></body></html>`;
}

// ---------------------------------------------------------------- shipping label (Code 128 barcode) + tax invoice
const C128 = "212222,222122,222221,121223,121322,131222,122213,122312,132212,221213,221312,231212,112232,122132,122231,113222,123122,123221,223211,221132,221231,213212,223112,312131,311222,321122,321221,312212,322112,322211,212123,212321,232121,111323,131123,131321,112313,132113,132311,211313,231113,231311,112133,112331,132131,113123,113321,133121,313121,211331,231131,213113,213311,213131,311123,311321,331121,312113,312311,332111,314111,221411,431111,111224,111422,121124,121421,141122,141221,112214,112412,122114,122411,142112,142211,241211,221114,413111,241112,134111,111242,121142,121241,114212,124112,124211,411212,421112,421211,212141,214121,412121,111143,111341,131141,114113,114311,411113,411311,113141,114131,311141,411131,211412,211214,211232,2331112".split(",");
/** Code 128 (subset B) barcode as inline SVG. Printable ASCII only. */
function code128Svg(text, h = 64) {
  const str = String(text).replace(/[^\x20-\x7e]/g, "").slice(0, 40) || "-";
  const codes = [104]; let sum = 104;
  [...str].forEach((ch, i) => { const v = ch.charCodeAt(0) - 32; codes.push(v); sum += v * (i + 1); });
  codes.push(sum % 103, 106);
  let x = 10, bars = ""; // 10-module quiet zone each side
  for (const c of codes) {
    const w = C128[c];
    for (let i = 0; i < w.length; i++) { const n = +w[i]; if (i % 2 === 0) bars += `<rect x="${x}" y="0" width="${n}" height="${h}"/>`; x += n; }
  }
  const W = x + 10;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" class="bc" role="img" aria-label="Barcode ${esc(str)}"><rect width="${W}" height="${h}" fill="#fff"/><g fill="#000" shape-rendering="crispEdges">${bars}</g></svg>`;
}
function labelBlock(b) {
  const awb = b.awb ? String(b.awb) : "", codeTxt = awb || b.ref;
  const addr = (a, pin, st) => `${esc(a)}<br>PIN <b>${esc(pin)}</b>, ${esc(st)}`;
  const label = `<div class="lbl"><style>
@page{margin:6mm}.lbl{width:100mm;margin:12px auto;border:2px solid #000;font:12px/1.35 Arial,sans-serif;color:#000;background:#fff;page-break-inside:avoid}.lbl>div{padding:6px 8px;border-bottom:1.5px solid #000}.lbl>div:last-child{border-bottom:0}
.lbl .t{display:flex;justify-content:space-between;align-items:center;gap:8px}.lbl .cr{font-size:16px;font-weight:800}.lbl .pp{border:2px solid #000;padding:2px 8px;font-weight:800;font-size:13px;white-space:nowrap}
.lbl .bc{display:block;width:100%;height:54px;margin:4px 0 2px}.lbl .no{text-align:center;font-weight:800;font-size:15px;letter-spacing:.08em;word-break:break-all}.lbl .sm{font-size:10.5px}.lbl .big{font-size:13px}.lbl .grid{display:flex;gap:6px}.lbl .grid>*{flex:1}
.lbl .pend{background:#fff3cd;border:1px dashed #a07400;padding:2px 6px;font-size:10.5px;margin-top:3px}@media print{.lbl{margin:0 auto}}</style>
<div class="t"><span class="cr">${esc(b.courier_name)}</span><span class="pp">PREPAID</span></div>
<div><div class="sm">${esc(b.service_label)} &middot; ${esc(b.mode || "")}</div>${code128Svg(codeTxt)}<div class="no">${awb ? "AWB " : "Booking ID "}${esc(codeTxt)}</div>${awb ? "" : '<div class="pend">AWB not issued yet - this label carries our booking ID. Reprint after the AWB is added.</div>'}</div>
<div><div class="sm">DELIVER TO</div><div class="big"><b>${esc(b.receiver_name)}</b> &middot; ${esc(b.receiver_phone)}<br>${addr(b.receiver_address, b.to_pin, b.to_state)}</div></div>
<div class="grid"><div><div class="sm">WEIGHT</div><b>${esc(b.weight)} kg</b></div><div><div class="sm">CONTENT / VALUE</div><b>${esc(b.content_type)} &middot; Rs ${esc(b.declared)}</b></div><div><div class="sm">PICKUP</div><b>${esc(b.pickup_date)}</b></div></div>
<div><div class="sm">PICKUP / RETURN ADDRESS</div><div class="sm"><b>${esc(b.customer_name)}</b> &middot; ${esc(b.customer_phone)}<br>${addr(b.customer_address, b.from_pin, b.from_state)}</div></div>
<div class="grid"><div><div class="sm">ORDER / REF</div>${code128Svg(b.ref, 40)}<div class="no sm">${esc(b.ref)}</div></div><div class="sm"><div>Invoice: <b>${esc(b.invoice_no || "-")}</b></div><div>Date: ${esc(b.invoice_date || "")}</div>${b.ewaybill ? `<div>E-way bill: <b>${esc(b.ewaybill)}</b></div>` : ""}<div>Via ${esc(CONF.name)}</div><div>GSTIN ${esc(CONF.gstin)}</div></div></div></div>`;
  return label;
}
function labelHtml(b) {
  return invoiceHtml(b, false)
    .replace(/<title>[^<]*<\/title>/, `<title>Shipping label + tax invoice ${esc(b.ref)}</title>`)
    .replace('<div class="pg">', labelBlock(b) + '<div class="pg" style="page-break-before:always">');
}

// ---------------------------------------------------------------- tracking
async function trackHandler(env, url) {
  const ref = clean(url.searchParams.get("ref"), 30).toUpperCase(), phone = (url.searchParams.get("phone") || "").replace(/\D/g, "").slice(-4);
  const awb = (url.searchParams.get("awb") || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 24);
  let b = null;
  if (ref) { b = await q1(env, "SELECT * FROM bookings WHERE ref=?", ref); if (b && !(phone.length === 4 && (b.customer_phone.endsWith(phone) || b.receiver_phone.endsWith(phone)))) b = null; if (!b) return { ok: false, error: "We could not find that booking. Check the reference and the last 4 digits of the sender or receiver mobile number." }; }
  else if (awb) b = await q1(env, "SELECT * FROM bookings WHERE awb=?", awb);
  if (b && b.status !== "created") {
    const ev = await qa(env, "SELECT at,status,note FROM events WHERE ref=? ORDER BY id", b.ref);
    const cur = CONF.couriers.find((c) => c.id === b.courier);
    return { ok: true, ref: b.ref, status: b.ship_status, statusLabel: STATUS_LABEL[b.ship_status] || b.ship_status, courier: b.courier_name, service: b.service_label, awb: b.awb || null, carrierTrackUrl: cur?.track || "",
      from: b.from_state, to: b.to_state, pickup: b.pickup_date + " " + b.slot, partner: ref ? b.partner_name : null, events: ev.filter((e) => e.status !== "created").map((e) => ({ at: e.at, status: STATUS_LABEL[e.status] || e.status, note: e.status === "assigned" && !ref ? "" : e.note })) };
  }
  if (awb && env.BLUEDART_CLIENT_ID) {
    const t = await bdTrack(env, awb), sh = t?.ShipmentData?.Shipment?.[0];
    const scans = [].concat(sh?.Scans || []).map((s) => s.ScanDetail || s).map((s) => ({ at: `${s.ScanDate || ""} ${s.ScanTime || ""}`, status: s.Scan, note: s.ScannedLocation }));
    if (scans.length) return { ok: true, awb, statusLabel: sh?.Status, courier: "Blue Dart", events: scans };
  }
  return { ok: false, error: "No live status found. Please use the carrier's own tracking page with your waybill number." };
}

// ---------------------------------------------------------------- admin / partner helpers
async function roleOf(env, sess) {
  if (!sess) return { role: null };
  if (isAdmin(env, sess.email)) return { role: "admin", email: sess.email };
  const p = await q1(env, "SELECT * FROM partners WHERE lower(email)=? AND active=1", sess.email);
  return p ? { role: "partner", email: sess.email, partner: p } : { role: null };
}
const BOOK_COLS = "ref,status,ship_status,source,created,bdate,paid_at,pickup_date,slot,offer,courier,courier_name,service_label,mode,zone,from_pin,to_pin,from_state,to_state,weight,content_type,declared,customer_name,customer_gstin,customer_phone,customer_email,customer_address,receiver_name,receiver_phone,receiver_email,receiver_address,taxable,cgst,sgst,igst,total,cost,margin,partner_commission,gateway_fee,pos_state,pos_code,tax_type,gst_rate,invoice_no,invoice_date,payment_id,payment_mode,awb,partner_id,partner_name,refund,cn_no,cn_date,ewaybill,notes";
const okDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));

async function updateBooking(env, ref, d, by, partnerId) {
  let b = await q1(env, "SELECT * FROM bookings WHERE ref=?", ref);
  if (!b || (partnerId && b.partner_id !== partnerId)) return { ok: false, error: "Booking not found" };
  const upd = { updated: new Date().toISOString() };
  const stat = d.ship_status && STATUS_LABEL[d.ship_status] && d.ship_status !== "created" ? d.ship_status : null;
  if (b.status === "created" && (stat || d.partner_id)) return { ok: false, error: "This booking is not paid yet" };
  if (d.awb !== undefined) upd.awb = clean(d.awb, 30);
  if (stat) upd.ship_status = stat;
  if (!partnerId && d.partner_id !== undefined && d.partner_id !== b.partner_id) {
    const p = d.partner_id ? await q1(env, "SELECT * FROM partners WHERE id=?", d.partner_id) : null;
    upd.partner_id = p ? p.id : null; upd.partner_name = p ? p.name : null; upd.partner_commission = p ? Math.round((b.margin || 0) * (Number(p.commission_pct) || 0) / 100) : 0;
    if (p && b.ship_status === "booked" && !stat) upd.ship_status = "assigned";
    await addEvent(env, ref, "assigned", p ? `Pickup partner: ${p.name}` : "Partner removed", by);
    if (p) { b = { ...b, ...upd }; await bg(notifyAfterPartnerAssign(env, b, p)); }
  }
  await updateRow(env, "bookings", "ref", ref, upd);
  const nb = await q1(env, "SELECT * FROM bookings WHERE ref=?", ref);
  if (stat && stat !== b.ship_status) { await addEvent(env, ref, stat, clean(d.note, 200), by); await bg(notifyStatus(env, nb, stat, clean(d.note, 200))); }
  else if (d.awb !== undefined && d.awb !== b.awb && d.awb) { await addEvent(env, ref, b.ship_status, `Waybill (AWB) ${clean(d.awb, 30)} issued by ${nb.courier_name}`, by); await walletDebit(env, nb); await bg(announceAwb(env, nb)); }
  return { ok: true };
}
async function notifyAfterPartnerAssign(env, b, p) {
  const t = `PICKUP ASSIGNED ${b.ref}\nCourier: ${b.courier_name}\nPickup: ${b.pickup_date} ${b.slot}\nFrom: ${b.customer_name}, ${b.customer_phone}\n${b.customer_address}, PIN ${b.from_pin}\nTo: ${b.to_state}\nWeight ${b.weight} kg | ${b.content_type} | Rs ${b.declared}`;
  await Promise.allSettled([sendTelegram(env, p.telegram_chat, t), sendMail(env, p.email, `Pickup assigned ${b.ref}`, t, b.ref)]);
}

async function refund(env, d, by) {
  const b = await q1(env, "SELECT * FROM bookings WHERE ref=?", clean(d.ref, 30));
  if (!b || b.status !== "paid") return { ok: false, error: "Only paid bookings can be refunded" };
  let rid = "";
  if (b.payment_mode === "razorpay" && b.payment_id && d.gateway !== false) {
    const r = await fetch(`https://api.razorpay.com/v1/payments/${b.payment_id}/refund`, { method: "POST", headers: { authorization: "Basic " + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`), "content-type": "application/json" }, body: JSON.stringify({ amount: b.total, notes: { ref: b.ref, reason: clean(d.reason, 100) } }) });
    const j = await r.json(); if (!j.id) return { ok: false, error: j?.error?.description || "Razorpay refund failed" }; rid = j.id;
  }
  const today = istDate(), n = await nextCounter(env, "cn-" + fyOf(today));
  const cn = `FWC/${fyOf(today)}/${String(n).padStart(5, "0")}`;
  await updateRow(env, "bookings", "ref", b.ref, { status: "refunded", ship_status: "cancelled", refund: b.total, cn_no: cn, cn_date: today, partner_commission: 0, updated: new Date().toISOString() });
  await addEvent(env, b.ref, "cancelled", `Refunded ${rupees(b.total)}${rid ? " (Razorpay " + rid + ")" : " (manual)"}. Credit note ${cn}. ${clean(d.reason, 100)}`, by);
  if (b.awb) await qr(env, "UPDATE awb_pool SET status='void' WHERE awb=? AND ref=?", b.awb, b.ref);
  if (b.awb && b.courier === "delhivery" && env.DELHIVERY_TOKEN) {
    const c = await dlvCancel(env, b.awb);
    await addEvent(env, b.ref, "cancelled", c.ok ? `Cancellation sent to Delhivery for AWB ${b.awb} - confirm in Delhivery One` : `Delhivery cancel failed (HTTP ${c.status}) - cancel AWB ${b.awb} in Delhivery One`, by);
  }
  const debit = await q1(env, "SELECT amount FROM wallet WHERE courier=? AND ref=? AND type='shipment'", b.courier, b.ref);
  if (debit && !["picked_up", "in_transit", "out_for_delivery", "delivered", "rto"].includes(b.ship_status)) await walletAdd(env, b.courier, "refund", -debit.amount, b.ref, "Booking cancelled", by);
  const nb = await q1(env, "SELECT * FROM bookings WHERE ref=?", b.ref);
  await bg(Promise.allSettled([sendMail(env, nb.customer_email, `Booking ${nb.ref} cancelled and refunded`, `Hello ${nb.customer_name},\n\nYour booking ${nb.ref} has been cancelled and ${rupees(nb.refund)} is being refunded to your original payment method (usually within 5-7 working days).\nCredit note: ${nb.cn_no}\n\n${CONF.name}, ${CONF.phone}`, nb.ref),
    sendWhatsApp(env, nb.customer_phone, env.WA_TPL_UPDATE || "shipment_update", [nb.customer_name, nb.ref, "Cancelled and refunded", trackLink(nb.ref)], nb.ref)]));
  return { ok: true, cn };
}

// ---------------------------------------------------------------- router
// ---------------------------------------------------------------- email + password accounts (ownership of the e-mail is always proved with a code)
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const PBKDF2_ITER = 100000;                       // highest value Cloudflare Workers accepts
async function hashPassword(env, password, salt = toHex(crypto.getRandomValues(new Uint8Array(16))), iter = PBKDF2_ITER) {
  const peppered = await hmacHex(env.SESSION_SECRET, "pw|" + password);
  const key = await crypto.subtle.importKey("raw", enc.encode(peppered), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: iter }, key, 256);
  return `${iter}$${salt}$${toHex(bits)}`;
}
/** Counter with a time window; returns false once the limit is used up. */
async function allow(env, key, limit, windowMs) {
  const now = Date.now(), r = await q1(env, "SELECT n, until FROM auth_limit WHERE key=?", key);
  if (!r || r.until < now) { await qr(env, "INSERT OR REPLACE INTO auth_limit(key,n,until) VALUES(?,?,?)", key, 1, now + windowMs); return true; }
  if (r.n >= limit) return false;
  await qr(env, "UPDATE auth_limit SET n=n+1 WHERE key=?", key); return true;
}
async function authApi(env, req, P, h) {
  const fail = (error, status = 200) => json({ ok: false, error }, status, h);
  if (!env.SESSION_SECRET) return fail("Sign-in not configured", 503);
  const d = await req.json().catch(() => ({})), email = String(d.email || "").trim().toLowerCase().slice(0, 120);
  if (!/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(email)) return fail("Enter a valid email address");
  const ip = req.headers.get("cf-connecting-ip") || "local";
  const signIn = async (u) => json({ ok: true, user: { email: u.email, name: u.name } }, 200, { ...h, "set-cookie": cookie(await signSession(env, { email: u.email, name: u.name, pv: u.sv }), 30 * 86400, req) });

  if (P === "/api/auth/code") {
    if (!(await allow(env, "cool:" + email, 1, 60000))) return fail("A code was just sent. Wait one minute before asking again.");
    if (!(await allow(env, "mail:" + email, 5, 3600000)) || !(await allow(env, "ip:" + ip, 20, 3600000))) return fail("Too many code requests. Try again in an hour.");
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
    await qr(env, "INSERT OR REPLACE INTO auth_codes(email,code,exp,tries) VALUES(?,?,?,0)", email, await hmacHex(env.SESSION_SECRET, `code|${email}|${code}`), Date.now() + 600000);
    const sent = await sendMail(env, email, `Your ${CONF.name} verification code`, `Your verification code is ${code}\n\nIt is valid for 10 minutes. If you did not ask for it, ignore this message. Never share this code with anyone.`, "auth");
    if (!sent) { await qr(env, "DELETE FROM auth_limit WHERE key=?", "cool:" + email); return fail("The email could not be sent. Please try later or sign in with Google."); }
    return json({ ok: true }, 200, h);
  }
  if (P === "/api/auth/set-password") {
    const password = String(d.password || "");
    if (password.length < 8 || password.length > 100) return fail("Password must be 8 to 100 characters");
    const c = await q1(env, "SELECT * FROM auth_codes WHERE email=?", email);
    if (!c || c.exp < Date.now() || c.tries >= 5) return fail("The code has expired. Ask for a new one.");
    await qr(env, "UPDATE auth_codes SET tries=tries+1 WHERE email=?", email);
    if (!safeEq(c.code, await hmacHex(env.SESSION_SECRET, `code|${email}|${String(d.code || "").trim()}`))) return fail("Wrong code");
    const old = await q1(env, "SELECT * FROM users WHERE email=?", email);
    const u = { email, name: clean(d.name, 80) || old?.name || email.split("@")[0], sv: (old?.sv || 0) + 1 };
    await qr(env, "INSERT OR REPLACE INTO users(email,name,pass,sv,created) VALUES(?,?,?,?,?)", email, u.name, await hashPassword(env, password), u.sv, old?.created || new Date().toISOString());
    await qr(env, "DELETE FROM auth_codes WHERE email=?", email);
    await qr(env, "DELETE FROM auth_limit WHERE key=?", "login:" + email);
    return signIn(u);
  }
  if (P === "/api/auth/login") {
    if (!(await allow(env, "login:" + email, 5, 900000)) || !(await allow(env, "lip:" + ip, 30, 900000))) return fail("Too many attempts. Wait 15 minutes or use Forgot password.");
    const u = await q1(env, "SELECT * FROM users WHERE email=?", email), password = String(d.password || "").slice(0, 100);
    const [iter, salt] = u ? u.pass.split("$") : [PBKDF2_ITER, "no-such-user"];
    const got = await hashPassword(env, password, salt, Number(iter));
    if (!u || !safeEq(u.pass, got)) return fail("Wrong email or password");
    await qr(env, "DELETE FROM auth_limit WHERE key=?", "login:" + email);
    return signIn(u);
  }
  return fail("Not found", 404);
}
/** A password reset signs out every older password session. */
async function liveSession(env, req) {
  const s = await getSession(env, req);
  if (!s || s.pv === undefined) return s;
  try { await ensureDb(env); const u = await q1(env, "SELECT sv FROM users WHERE email=?", s.email); return u && u.sv === s.pv ? s : null; } catch { return null; }
}

export default {
  async fetch(req, env, ctx) {
    CTX = ctx || null;
    const h = cors(env, req);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    const url = new URL(req.url), P = url.pathname, M = req.method;
    if (M === "POST" && P !== "/api/razorpay-webhook" && !originOk(env, req)) return json({ ok: false, error: "Bad origin" }, 403, h);
    try {
      // ---- auth (no database needed)
      if (P === "/api/auth/google" && M === "POST") {
        const { credential } = await req.json();
        if (!env.GOOGLE_CLIENT_ID || !env.SESSION_SECRET) return json({ ok: false, error: "Sign-in not configured" }, 503, h);
        let u; try { u = await verifyGoogleIdToken(credential, env.GOOGLE_CLIENT_ID, googleJwks); } catch (e) { return json({ ok: false, error: "Google sign-in could not be verified" }, 401, h); }
        const val = await signSession(env, { email: u.email, name: u.name, picture: u.picture, sub: u.sub });
        return json({ ok: true, user: { email: u.email, name: u.name, picture: u.picture } }, 200, { ...h, "set-cookie": cookie(val, 30 * 86400, req) });
      }
      if (P === "/api/logout" && M === "POST") return json({ ok: true }, 200, { ...h, "set-cookie": cookie("", 0, req) });
      if (["/api/auth/code", "/api/auth/set-password", "/api/auth/login"].includes(P) && M === "POST") { await ensureDb(env); return await authApi(env, req, P, h); }
      const sess = await liveSession(env, req);
      if (P === "/api/me" && M === "GET") return json({ ok: true, user: sess ? { email: sess.email, name: sess.name, picture: sess.picture } : null, admin: !!sess && isAdmin(env, sess.email) }, 200, h);

      // ---- everything below needs the database
      try { await ensureDb(env); } catch (e) { return json({ ok: false, error: e.code === "NO_DB" ? "Database not connected yet (see SETUP.md)" : "Database error" }, 503, h); }

      if (P === "/api/rates" && M === "GET") {
        const s = await getSettings(env);
        return json({ ok: true, couriers: couriersOn(s), rates: publicRates(fullRates(s)), accepting: s.accepting === "1", announcement: s.announcement || "", slots: s.slots ? JSON.parse(s.slots) : null }, 200, { ...h, "cache-control": "public, max-age=60" });
      }
      if (P === "/api/order" && M === "POST") return json(await createOrder(env, req, sess), 200, h);
      if (P === "/api/verify" && M === "POST") return json(await verifyPayment(env, req), 200, h);
      if (P === "/api/razorpay-webhook" && M === "POST") return webhook(env, req);
      if (P === "/api/track" && M === "GET") return json(await trackHandler(env, url), 200, h);
      if (P === "/api/invoice" && M === "GET") {
        const ref = clean(url.searchParams.get("ref"), 30), b = await q1(env, "SELECT * FROM bookings WHERE ref=?", ref);
        const t = url.searchParams.get("t") || "", okTok = b && env.SESSION_SECRET && safeEq(await invToken(env, ref), t);
        const okSess = b && sess && (isAdmin(env, sess.email) || (b.user_email && b.user_email === sess.email));
        if (!b || !b.invoice_no || !(okTok || okSess)) return new Response("Invoice not found", { status: 404, headers: { "content-type": "text/plain" } });
        const credit = url.searchParams.get("cn") === "1" && b.cn_no;
        return new Response(invoiceHtml(b, credit), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
      }
      if (P === "/api/label" && M === "GET") {
        const ref = clean(url.searchParams.get("ref"), 30), b = await q1(env, "SELECT * FROM bookings WHERE ref=?", ref);
        const t = url.searchParams.get("t") || "", okTok = b && env.SESSION_SECRET && safeEq(await invToken(env, ref), t);
        let okSess = b && sess && (isAdmin(env, sess.email) || (b.user_email && b.user_email === sess.email));
        if (b && sess && !okSess && b.partner_id) { const pr = await q1(env, "SELECT id FROM partners WHERE lower(email)=? AND active=1 AND id=?", sess.email, b.partner_id); okSess = !!pr; }
        if (!b || !b.invoice_no || !(okTok || okSess)) return new Response("Label not found", { status: 404, headers: { "content-type": "text/plain" } });
        return new Response(labelHtml(b), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
      }
      if (P === "/api/my-bookings" && M === "GET") {
        if (!sess) return json({ ok: false, error: "Not signed in" }, 401, h);
        const rows = await qa(env, "SELECT ref,status,ship_status,courier_name,service_label,from_pin,to_pin,total,pickup_date,awb,invoice_no,created FROM bookings WHERE user_email=? OR (customer_email=? AND status!='created') ORDER BY created DESC LIMIT 50", sess.email, sess.email);
        const out = []; for (const r of rows) out.push({ ...r, service: `${r.courier_name} ${r.service_label}`, from: r.from_pin, to: r.to_pin, invoiceToken: r.invoice_no ? await invToken(env, r.ref) : null });
        return json({ ok: true, bookings: out }, 200, h);
      }
      if (P === "/api/contact" && M === "POST") {
        const d = await req.json();
        if (!d.name || !d.phone || !d.msg) return json({ ok: false }, 400, h);
        await insertRow(env, "inbox", { kind: "contact", created: new Date().toISOString(), status: "new", name: clean(d.name, 80), phone: clean(d.phone, 20), email: clean(d.email, 80), data: JSON.stringify({ topic: clean(d.topic, 40), msg: clean(d.msg, 1000) }) });
        await bg(notifyOwner(env, `New enquiry from ${clean(d.name, 60)}`, `Phone: ${clean(d.phone, 20)} Email: ${clean(d.email, 80)}\nTopic: ${clean(d.topic, 40)}\n${clean(d.msg, 1000)}`));
        return json({ ok: true }, 200, h);
      }
      if (P === "/api/partner-apply" && M === "POST") {
        const d = await req.json();
        if (!d.name || !/^[6-9]\d{9}$/.test(digits10(d.phone)) || !d.pins || !d.address) return json({ ok: false, error: "Please fill name, a valid mobile, area PIN codes and shop address" }, 400, h);
        if (!(await verifyTurnstile(env, d.turnstile, req.headers.get("cf-connecting-ip")))) return json({ ok: false, error: "Anti-spam check failed" }, 400, h);
        const data = { shop: clean(d.shop, 100), address: clean(d.address, 300), city: clean(d.city, 60), pins: clean(d.pins, 200), experience: clean(d.experience, 300), gst: clean(d.gst, 15), couriers: clean(d.couriers, 200) };
        await insertRow(env, "inbox", { kind: "partner", created: new Date().toISOString(), status: "new", name: clean(d.name, 80), phone: digits10(d.phone), email: clean(d.email, 80), data: JSON.stringify(data) });
        await bg(notifyOwner(env, `Pickup-partner application: ${clean(d.name, 60)}`, `Phone ${digits10(d.phone)} ${clean(d.email, 80)}\n${JSON.stringify(data, null, 1)}\nReview in Admin > Inbox.`));
        return json({ ok: true }, 200, h);
      }

      // ---- admin + partner area
      if (P.startsWith("/api/admin/") || P.startsWith("/api/partner/")) {
        const who = await roleOf(env, sess);
        if (P === "/api/admin/me") return json({ ok: true, role: who.role, email: who.email || null, partner: who.partner ? { id: who.partner.id, name: who.partner.name } : null }, 200, h);
        if (!who.role) return json({ ok: false, error: "Not allowed" }, 403, h);
        const by = who.email;
        if (P.startsWith("/api/partner/")) {
          if (who.role !== "partner") return json({ ok: false, error: "Partner login required" }, 403, h);
          const pid = who.partner.id;
          if (P === "/api/partner/bookings") {
            const rows = await qa(env, `SELECT ref,status,ship_status,pickup_date,slot,courier_name,service_label,from_pin,to_pin,to_state,weight,content_type,declared,customer_name,customer_phone,customer_address,receiver_name,receiver_phone,receiver_address,awb,ewaybill,notes,partner_commission FROM bookings WHERE partner_id=? AND status='paid' ORDER BY created DESC LIMIT 200`, pid);
            return json({ ok: true, bookings: rows }, 200, h);
          }
          if (P === "/api/partner/scan" && M === "POST") { const d = await req.json(); return json(await scanPickup(env, d.code, pid, by), 200, h); }
          if (P === "/api/partner/update" && M === "POST") { const d = await req.json(); return json(await updateBooking(env, clean(d.ref, 30), { ship_status: d.ship_status, awb: d.awb, note: d.note }, by, pid), 200, h); }
          return json({ ok: false, error: "Not found" }, 404, h);
        }
        if (who.role !== "admin") return json({ ok: false, error: "Admin login required" }, 403, h);

        if (P === "/api/admin/bookings") {
          const from = okDate(url.searchParams.get("from")) ? url.searchParams.get("from") : "2000-01-01", to = okDate(url.searchParams.get("to")) ? url.searchParams.get("to") : "2999-12-31";
          const all = url.searchParams.get("status") === "all";
          const rows = await qa(env, `SELECT ${BOOK_COLS} FROM bookings WHERE COALESCE(invoice_date,bdate) BETWEEN ? AND ? ${all ? "" : "AND status IN ('paid','refunded')"} ORDER BY created DESC LIMIT 5000`, from, to);
          return json({ ok: true, bookings: rows }, 200, h);
        }
        if (P === "/api/admin/booking" && M === "GET") {
          const ref = clean(url.searchParams.get("ref"), 30);
          return json({ ok: true, events: await qa(env, "SELECT at,status,note,by FROM events WHERE ref=? ORDER BY id", ref), notifs: await qa(env, "SELECT at,channel,recipient,ok,info FROM notif_log WHERE ref=? ORDER BY id DESC LIMIT 30", ref), invoiceToken: await invToken(env, ref) }, 200, h);
        }
        if (P === "/api/admin/booking-update" && M === "POST") { const d = await req.json(); return json(await updateBooking(env, clean(d.ref, 30), d, by, null), 200, h); }
        if (P === "/api/admin/couriers" && M === "GET") {
          const s = await getSettings(env);
          return json({ ok: true, on: couriersOn(s), couriers: CONF.couriers.map((c) => ({ id: c.id, name: c.name, status: c.status })), offers: Object.values(fullRates(s).services).map((o) => ({ courier: o.courier, active: o.active !== false })) }, 200, h);
        }
        if (P === "/api/admin/couriers" && M === "POST") {
          const d = await req.json(), s = await getSettings(env), on = new Set(couriersOn(s));
          if (!CONF.couriers.some((c) => c.id === d.id)) return json({ ok: false, error: "Unknown courier" }, 200, h);
          d.on ? on.add(d.id) : on.delete(d.id);
          await setSetting(env, "couriers_on", JSON.stringify([...on]));
          return json({ ok: true, on: [...on] }, 200, h);
        }
        if (P === "/api/admin/wallet" && M === "GET") {
          const s = await getSettings(env);
          return json({ ok: true, low: Number(s.wallet_low || 0), balances: await qa(env, "SELECT courier, SUM(amount) balance, SUM(CASE WHEN type='recharge' THEN amount ELSE 0 END) recharged, SUM(CASE WHEN type='shipment' THEN -amount ELSE 0 END) spent FROM wallet GROUP BY courier"), entries: await qa(env, "SELECT * FROM wallet ORDER BY id DESC LIMIT 200"), couriers: CONF.couriers.map((c) => ({ id: c.id, name: c.name })) }, 200, h);
        }
        if (P === "/api/admin/wallet-add" && M === "POST") {
          const d = await req.json(), amt = Math.round(Number(d.amount) * 100);
          if (!CONF.couriers.some((c) => c.id === d.courier) || !Number.isFinite(amt) || !amt || Math.abs(amt) > 1e10) return json({ ok: false, error: "Choose a courier and enter an amount" }, 200, h);
          await walletAdd(env, d.courier, d.type === "adjust" || amt < 0 ? "adjust" : "recharge", amt, "", clean(d.note, 120), by);
          return json({ ok: true }, 200, h);
        }
        if (P === "/api/admin/wallet-low" && M === "POST") { const d = await req.json(); await setSetting(env, "wallet_low", Math.max(0, Number(d.low) || 0)); return json({ ok: true }, 200, h); }
        if (P === "/api/admin/delhivery" && M === "GET") {
          const s = await getSettings(env); let wh = {}; try { wh = JSON.parse(s.dlv_wh || "{}"); } catch { /* none */ }
          return json({ ok: true, token: !!env.DELHIVERY_TOKEN, mode: dlvMode(env), hsnMap: Object.fromEntries(Object.keys(HSN_DEFAULTS).map((k) => [k, hsnFor({ ...s, dlv_hsn: "" }, k)])), auto: s.dlv_auto === "1", hsn: s.dlv_hsn || "", wh, envWarehouse: env.DELHIVERY_WAREHOUSE || "", partners: await qa(env, "SELECT id,name FROM partners ORDER BY name") }, 200, h);
        }
        if (P === "/api/admin/delhivery" && M === "POST") {
          const d = await req.json();
          if (d.auto && !env.DELHIVERY_WAREHOUSE && !clean(d.wh?.default, 80)) return json({ ok: false, error: "Enter the default pickup location name before switching automatic AWB on" }, 200, h);
          if (d.hsnMap) await setSetting(env, "dlv_hsn_map", JSON.stringify(Object.fromEntries(Object.keys(HSN_DEFAULTS).map((k) => [k, clean(d.hsnMap[k], 10).replace(/\D/g, "")]))));
          await setSetting(env, "dlv_auto", d.auto ? "1" : "0"); await setSetting(env, "dlv_hsn", clean(d.hsn, 10));
          await setSetting(env, "dlv_wh", JSON.stringify(Object.fromEntries(Object.entries(d.wh || {}).slice(0, 200).map(([k, v]) => [clean(k, 10), clean(v, 80)]).filter(([, v]) => v))));
          return json({ ok: true }, 200, h);
        }
        if (P === "/api/admin/dlv-test" && M === "POST") return json(await dlvTest(env), 200, h);
        if (P === "/api/admin/serviceability" && M === "POST") {
          const d = await req.json(); if (!isPin(d.pin)) return json({ ok: false, error: "Enter a valid 6-digit PIN" }, 200, h);
          const r = await dlvPin(env, d.pin);
          return json(r.known ? { ok: true, ...r } : { ok: false, error: r.error }, 200, h);
        }
        if (P === "/api/admin/dlv-sync" && M === "POST") return json(env.DELHIVERY_TOKEN ? await dlvSync(env, by) : { ok: false, error: "DELHIVERY_TOKEN is not set" }, 200, h);
        if (P === "/api/admin/dlv-pickup" && M === "POST") {
          const d = await req.json(), count = Math.max(1, Math.min(999, Number(d.count) || 1)), location = clean(d.location, 80);
          if (!okDate(d.date) || !/^\d{2}:\d{2}$/.test(d.time || "") || !location) return json({ ok: false, error: "Pickup date, time and location are required" }, 200, h);
          const r = await dlv(env, "/fm/request/new/", { method: "POST", type: "application/json", body: JSON.stringify({ pickup_date: d.date, pickup_time: d.time + ":00", pickup_location: location, expected_package_count: count }) });
          return json(r.ok && r.data?.pickup_id ? { ok: true, pickupId: r.data.pickup_id } : { ok: false, error: `Delhivery (HTTP ${r.status}): ${r.text}` }, 200, h);
        }
        if (P === "/api/admin/labels" && M === "GET") {
          const refs = clean(url.searchParams.get("refs"), 1000).split(",").filter(Boolean).slice(0, 40);
          const list = [];
          for (const ref of refs) { const b = await q1(env, "SELECT * FROM bookings WHERE ref=? AND invoice_no IS NOT NULL", ref); if (b) list.push(`<div style="page-break-after:always">${labelBlock(b)}</div>`); }
          return new Response(`<!doctype html><meta charset="utf-8"><title>${list.length} shipping labels</title><body style="margin:0"><p style="text-align:center"><button onclick="print()">Print ${list.length} labels</button></p><style>@media print{p{display:none}}</style>${list.join("")}`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
        }
        if (P === "/api/admin/scan" && M === "POST") { const d = await req.json(); return json(await scanPickup(env, d.code, null, by), 200, h); }
        if (P === "/api/admin/awb-pool" && M === "GET") {
          const counts = await qa(env, "SELECT courier,status,COUNT(*) n FROM awb_pool GROUP BY courier,status");
          const waiting = await qa(env, "SELECT courier,COUNT(*) n FROM bookings WHERE status='paid' AND (awb IS NULL OR awb='') GROUP BY courier");
          const recent = await qa(env, "SELECT awb,courier,status,ref,added,used FROM awb_pool ORDER BY COALESCE(used,added) DESC LIMIT 60");
          return json({ ok: true, counts, waiting, recent, couriers: CONF.couriers.filter((c) => c.status !== "soon").map((c) => ({ id: c.id, name: c.name })) }, 200, h);
        }
        if (P === "/api/admin/awb-add" && M === "POST") {
          const d = await req.json(), courier = clean(d.courier, 30);
          if (!CONF.couriers.some((c) => c.id === courier)) return json({ ok: false, error: "Choose a courier" }, 200, h);
          const all = String(d.numbers || "").split(/[\s,;]+/).filter(Boolean), valid = all.filter((x) => /^[A-Za-z0-9-]{6,30}$/.test(x)), good = [...new Set(valid)];
          if (!good.length) return json({ ok: false, error: "No valid AWB numbers found (6-30 letters/digits, one per line)" }, 200, h);
          if (good.length > 2000) return json({ ok: false, error: "Add at most 2000 numbers at a time" }, 200, h);
          const ts = new Date().toISOString(); let added = 0;
          for (let i = 0; i < good.length; i += 150) {
            const vals = good.slice(i, i + 150).map((x) => `('${x}','${courier}','free','${ts}')`).join(",");
            const r = await qr(env, `INSERT OR IGNORE INTO awb_pool(awb,courier,status,added) VALUES ${vals}`);
            added += r.meta?.changes || 0;
          }
          let allotted = 0;
          const wait = await qa(env, "SELECT * FROM bookings WHERE status='paid' AND courier=? AND (awb IS NULL OR awb='') ORDER BY created LIMIT 200", courier);
          for (const b of wait) { if (!(await allocAwb(env, b, by))) break; allotted++; await announceAwb(env, await q1(env, "SELECT * FROM bookings WHERE ref=?", b.ref)); }
          return json({ ok: true, added, duplicates: valid.length - added, invalid: all.length - valid.length, allotted }, 200, h);
        }
        if (P === "/api/admin/awb-allot" && M === "POST") {
          const d = await req.json(), b = await q1(env, "SELECT * FROM bookings WHERE ref=? AND status='paid'", clean(d.ref, 30));
          if (!b) return json({ ok: false, error: "Paid booking not found" }, 200, h);
          if (b.awb) return json({ ok: true, awb: b.awb }, 200, h);
          const { awb, error } = await assignAwb(env, b, by);
          if (!awb) return json({ ok: false, error }, 200, h);
          await announceAwb(env, await q1(env, "SELECT * FROM bookings WHERE ref=?", b.ref));
          return json({ ok: true, awb }, 200, h);
        }
        if (P === "/api/admin/awb-void" && M === "POST") { const d = await req.json(); await qr(env, "UPDATE awb_pool SET status='void' WHERE awb=? AND status='free'", clean(d.awb, 30)); return json({ ok: true }, 200, h); }
        if (P === "/api/admin/refund" && M === "POST") return json(await refund(env, await req.json(), by), 200, h);
        if (P === "/api/admin/manual-booking" && M === "POST") {
          const d = await req.json(), s = await getSettings(env);
          d.__offline = true;
          const r = await buildBooking(env, d, s);
          if (r.error) return json({ ok: false, error: r.error }, 200, h);
          const mode = ["cash", "upi", "bank"].includes(d.payment_mode) ? d.payment_mode : "cash";
          r.rec.source = "walk-in"; r.rec.payment_mode = mode;
          await insertRow(env, "bookings", r.rec);
          await addEvent(env, r.rec.ref, "created", "Walk-in booking entered by " + by, by);
          const b = await markPaid(env, r.rec.ref, clean(d.payment_ref, 40) || mode.toUpperCase(), mode, by);
          return json({ ok: true, ref: b.ref, invoice_no: b.invoice_no, invoiceToken: await invToken(env, b.ref) }, 200, h);
        }
        if (P === "/api/admin/quote" && M === "POST") {            // price preview for walk-in entry, shows the margin
          const d = await req.json(), s = await getSettings(env), r = await buildBooking(env, { ...d, sender: { name: "x", phone: "9999999999", email: "a@b.co", address: "x" }, receiver: { name: "x", phone: "9999999999", address: "x" } }, s);
          return json(r.error ? { ok: false, error: r.error } : { ok: true, total: r.rec.total, cost: r.rec.cost, margin: r.rec.margin, taxable: r.rec.taxable }, 200, h);
        }
        if (P === "/api/admin/partners") return json({ ok: true, partners: await qa(env, "SELECT * FROM partners ORDER BY name") }, 200, h);
        if (P === "/api/admin/partner-save" && M === "POST") {
          const d = await req.json();
          const row = { name: clean(d.name, 80), phone: digits10(d.phone), email: clean(d.email, 80).toLowerCase(), telegram_chat: clean(d.telegram_chat, 30), pins: clean(d.pins, 600), states: clean(d.states, 300), commission_pct: Math.max(0, Math.min(100, Number(d.commission_pct) || 0)), active: d.active ? 1 : 0, notes: clean(d.notes, 300) };
          if (!row.name) return json({ ok: false, error: "Name required" }, 200, h);
          if (d.id) await updateRow(env, "partners", "id", d.id, row); else await insertRow(env, "partners", { ...row, created: new Date().toISOString() });
          return json({ ok: true }, 200, h);
        }
        if (P === "/api/admin/partner-delete" && M === "POST") { const d = await req.json(); await qr(env, "DELETE FROM partners WHERE id=?", d.id); return json({ ok: true }, 200, h); }
        if (P === "/api/admin/inbox") return json({ ok: true, items: await qa(env, "SELECT * FROM inbox ORDER BY id DESC LIMIT 200") }, 200, h);
        if (P === "/api/admin/inbox-update" && M === "POST") { const d = await req.json(); await qr(env, "UPDATE inbox SET status=? WHERE id=?", clean(d.status, 20), d.id); return json({ ok: true }, 200, h); }
        if (P === "/api/admin/settings" && M === "GET") {
          const s = await getSettings(env);
          return json({ ok: true, rates: fullRates(s), accepting: s.accepting === "1", announcement: s.announcement || "", gateway_fee_pct: Number(s.gateway_fee_pct ?? 2), slots: s.slots ? JSON.parse(s.slots) : null, baked: RATES }, 200, h);
        }
        if (P === "/api/admin/settings" && M === "POST") {
          const d = await req.json();
          if (d.rates) {
            const r = d.rates; if (!r.services || typeof r.services !== "object") return json({ ok: false, error: "Invalid rates" }, 200, h);
            for (const [id, s] of Object.entries(r.services)) for (const z of ["city", "state", "metro", "national", "special"]) { const v = s.zones?.[z]; if (!Array.isArray(v) || v.some((x) => !(Number(x) >= 0))) return json({ ok: false, error: `Check the ${z} rates of ${id}` }, 200, h); s.zones[z] = v.map(Number); s.markup_pct = Math.max(0, Math.min(300, Number(s.markup_pct) || 0)); }
            await setSetting(env, "rates", JSON.stringify(r));
          }
          if (d.accepting !== undefined) await setSetting(env, "accepting", d.accepting ? "1" : "0");
          if (d.announcement !== undefined) await setSetting(env, "announcement", clean(d.announcement, 240));
          if (d.gateway_fee_pct !== undefined) await setSetting(env, "gateway_fee_pct", Math.max(0, Math.min(10, Number(d.gateway_fee_pct) || 0)));
          if (d.slots !== undefined) await setSetting(env, "slots", JSON.stringify((d.slots || []).map((x) => clean(x, 40)).filter(Boolean).slice(0, 8)));
          return json({ ok: true }, 200, h);
        }
        if (P === "/api/admin/health") {
          return json({ ok: true, db: true, google: !!env.GOOGLE_CLIENT_ID, session: !!env.SESSION_SECRET, razorpay: !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET), webhook: !!env.RAZORPAY_WEBHOOK_SECRET, mail: env.BREVO_API_KEY ? "brevo" : env.RESEND_API_KEY ? "resend" : "none",
            whatsapp: !!(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID), telegram: !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID), turnstile: !!env.TURNSTILE_SECRET, admins: adminList(env) }, 200, h);
        }
        return json({ ok: false, error: "Not found" }, 404, h);
      }
      return json({ ok: false, error: "Not found" }, 404, h);
    } catch (e) {
      return json({ ok: false, error: "Server error" }, 500, h);
    }
  },
};
