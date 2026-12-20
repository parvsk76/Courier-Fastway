// Fastway Courier - backend (runs as Cloudflare Pages Functions, same domain as the site, free tier is enough to start).
// Endpoints: POST /api/order  POST /api/verify  POST /api/razorpay-webhook  POST /api/contact  GET /api/track
//            POST /api/auth/google  GET /api/me  POST /api/logout  GET /api/my-bookings
// Secrets are set in Cloudflare Pages > Settings > Variables and Secrets - see SETUP.md. Nothing secret lives in the website.
import { quote, isPin } from "./pricing.js";
import RATES from "./rates.json";

const json = (o, status = 200, h = {}) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", ...h } });
const enc = new TextEncoder();

const allowedOrigins = (env, req) => [new URL(req.url).origin, ...(env.ALLOWED_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean)];
function cors(env, req) {
  // API is same-origin with the site. We only echo CORS headers for explicitly allowed extra origins.
  const origin = req.headers.get("origin") || "";
  const h = { vary: "origin", "cache-control": "no-store" };
  if (origin && allowedOrigins(env, req).includes(origin)) Object.assign(h, { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type" });
  return h;
}
// CSRF guard for cookie-authenticated state changes: browsers always send Origin on cross-site POSTs.
const originOk = (env, req) => { const o = req.headers.get("origin"); return !o || allowedOrigins(env, req).includes(o); };

// ---------------------------------------------------------------- Google sign-in + sessions
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64uDec = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const jsonDec = (s) => JSON.parse(new TextDecoder().decode(b64uDec(s)));

/** Verifies a Google ID token (RS256) exactly as Google documents: signature via Google's public keys, iss, aud, exp, email_verified. */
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
async function hmacHex(secret, msg) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const safeEq = (a, b) => a.length === b.length && [...a].reduce((r, c, i) => r | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;
const clean = (s, n = 300) => String(s ?? "").replace(/[<>]/g, "").trim().slice(0, n);
const rupees = (p) => "Rs " + (p / 100).toFixed(2);

async function verifyTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip || "" }) });
  return (await r.json()).success === true;
}

// ---------------------------------------------------------------- notifications (free options)
async function notify(env, text) {
  const jobs = [];
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID)
    jobs.push(fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }) }));
  if (env.RESEND_API_KEY && env.NOTIFY_EMAIL)
    jobs.push(fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: env.MAIL_FROM || "onboarding@resend.dev", to: [env.NOTIFY_EMAIL], subject: text.split("\n")[0].slice(0, 120), text }) }));
  await Promise.allSettled(jobs);
}
function bookingText(b, paid) {
  const s = b.sender, r = b.receiver;
  return [`${paid ? "PAID BOOKING" : "New booking"} ${b.ref}`, `Service: ${b.q.serviceLabel} | ${b.q.zone} zone | ${b.q.chargeableKg} kg`,
    `Route: ${b.fromPin} (${b.q.fromState}) -> ${b.toPin} (${b.q.toState})`, `Content: ${b.contentType} | Declared: Rs ${b.declared} | Insurance: ${b.insurance ? "yes" : "no"}`,
    b.ewayBill ? `E-way bill: ${b.ewayBill}` : b.ewayBillLater ? "E-WAY BILL PENDING - hold pickup until received" : "",
    `Pickup: ${b.pickupDate} ${b.slot}`, `Sender: ${s.name} ${s.phone} ${s.email}${s.gstin ? " GSTIN " + s.gstin : ""}`, `  ${s.address} ${s.landmark || ""}`,
    `Receiver: ${r.name} ${r.phone}`, `  ${r.address} ${r.landmark || ""}`, b.notes ? `Notes: ${b.notes}` : "",
    `Amount: ${rupees(b.q.total)} (GST ${rupees(b.q.gstTotal)}; place of supply ${b.q.placeOfSupply}; ${b.q.taxType === "intra" ? "CGST+SGST" : "IGST"})`,
    b.paymentId ? `Payment: ${b.paymentId}` : "", b.awb ? `AWB: ${b.awb}` : ""].filter(Boolean).join("\n");
}

// ---------------------------------------------------------------- Blue Dart (OPTIONAL, off by default)
// Needs Blue Dart API credentials issued to YOUR account (apigateway.bluedart.com). Endpoint paths and payload shapes
// below follow Blue Dart's public API docs as commonly published - verify against the documentation Blue Dart gives you
// before enabling BLUEDART_AUTOBOOK=true. Until then the owner is notified and books the waybill manually.
async function bdToken(env) {
  const r = await fetch(`${env.BLUEDART_BASE || "https://apigateway.bluedart.com"}/in/transportation/token/v1/login`, { headers: { ClientID: env.BLUEDART_CLIENT_ID, clientSecret: env.BLUEDART_CLIENT_SECRET } });
  const j = await r.json();
  if (!j.JWTToken) throw new Error("Blue Dart auth failed");
  return j.JWTToken;
}
async function bdTrack(env, awb) {
  const base = env.BLUEDART_BASE || "https://apigateway.bluedart.com";
  const jwt = await bdToken(env);
  const u = `${base}/in/transportation/tracking/v1?handler=tnt&action=custawbquery&loginid=${env.BLUEDART_LOGIN_ID}&awb=awb&numbers=${encodeURIComponent(awb)}&format=json&lickey=${env.BLUEDART_LICENSE_KEY}&verno=1&scan=1`;
  const r = await fetch(u, { headers: { JWTToken: jwt } });
  return r.json();
}
async function bdWaybill(env, b) {
  const base = env.BLUEDART_BASE || "https://apigateway.bluedart.com";
  const jwt = await bdToken(env);
  const body = {
    Request: {
      Consignee: { ConsigneeName: b.receiver.name, ConsigneeAddress1: b.receiver.address.slice(0, 30), ConsigneeAddress2: b.receiver.address.slice(30, 60), ConsigneePincode: b.toPin, ConsigneeMobile: b.receiver.phone },
      Shipper: { CustomerName: b.sender.name, CustomerAddress1: b.sender.address.slice(0, 30), CustomerAddress2: b.sender.address.slice(30, 60), CustomerPincode: b.fromPin, CustomerMobile: b.sender.phone, CustomerCode: env.BLUEDART_CUSTOMER_CODE, OriginArea: env.BLUEDART_ORIGIN_AREA },
      Services: { ActualWeight: b.q.chargeableKg, DeclaredValue: b.declared, PieceCount: "1", ProductCode: env.BLUEDART_PRODUCT_CODE || "D", SubProductCode: "P", PickupDate: `/Date(${Date.parse(b.pickupDate)})/`, PickupTime: "1600", CreditReferenceNo: b.ref, InvoiceNo: b.ref, ProductType: 1, RegisterPickup: true, PDFOutputNotRequired: true, ItemDetails: [{ ItemName: b.contentType, ItemValue: b.declared, Itemquantity: 1 }] },
    },
    Profile: { LoginID: env.BLUEDART_LOGIN_ID, LicenceKey: env.BLUEDART_LICENSE_KEY, Api_type: "S" },
  };
  const r = await fetch(`${base}/in/transportation/waybill/v1/GenerateWayBill`, { method: "POST", headers: { JWTToken: jwt, "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  return j?.GenerateWayBillResult?.AWBNo || null;
}

// ---------------------------------------------------------------- handlers
async function createOrder(env, req) {
  const d = await req.json();
  if (!(await verifyTurnstile(env, d.turnstile, req.headers.get("cf-connecting-ip")))) return { ok: false, error: "Anti-spam check failed. Please retry." };
  const errs = [];
  if (!isPin(d.fromPin) || !isPin(d.toPin)) errs.push("Invalid PIN code");
  if (!/^[6-9]\d{9}$/.test(String(d.sender?.phone || "").replace(/\D/g, "").slice(-10))) errs.push("Invalid sender mobile");
  if (!/^[6-9]\d{9}$/.test(String(d.receiver?.phone || "").replace(/\D/g, "").slice(-10))) errs.push("Invalid receiver mobile");
  if (!d.sender?.name || !d.receiver?.name || !d.sender?.address || !d.receiver?.address) errs.push("Missing address details");
  const q = quote(RATES, { service: d.service, fromPin: d.fromPin, toPin: d.toPin, weight: d.weight, l: d.l, b: d.b, h: d.h, declared: d.declared, insurance: d.insurance, gstin: d.sender?.gstin }, RATES.supplier_state);
  if (!q.ok) errs.push(...q.errors);
  if (q.ok && q.ewayBillNeeded && !/^\d{12}$/.test(String(d.ewayBill || "")) && !d.ewayBillLater) errs.push("E-way bill number required for this value");
  if (errs.length) return { ok: false, error: errs[0] };

  const ref = "SSC" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
  const auth = "Basic " + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`);
  const r = await fetch("https://api.razorpay.com/v1/orders", { method: "POST", headers: { authorization: auth, "content-type": "application/json" },
    body: JSON.stringify({ amount: q.total, currency: "INR", receipt: ref, notes: { ref, service: d.service, route: `${d.fromPin}-${d.toPin}` } }) });
  const o = await r.json();
  if (!o.id) return { ok: false, error: "Payment gateway error. Please try again." };
  const sess = await getSession(env, req);
  const rec = {
    userEmail: sess?.email || null, ref, orderId: o.id, status: "created", q, service: d.service, fromPin: d.fromPin, toPin: d.toPin, contentType: clean(d.contentType, 40), declared: Number(d.declared) || 0,
    insurance: !!d.insurance, ewayBill: clean(d.ewayBill, 12), ewayBillLater: !!d.ewayBillLater, pickupDate: clean(d.pickupDate, 10), slot: clean(d.slot, 40), notes: clean(d.notes),
    sender: Object.fromEntries(Object.entries(d.sender).map(([k, v]) => [k, clean(v)])), receiver: Object.fromEntries(Object.entries(d.receiver).map(([k, v]) => [k, clean(v)])), created: new Date().toISOString(),
  };
  await env.BOOKINGS.put(ref, JSON.stringify(rec), { expirationTtl: 60 * 60 * 24 * 90 });
  await env.BOOKINGS.put("order:" + o.id, ref, { expirationTtl: 60 * 60 * 24 * 90 });
  if (sess?.email) {
    const k = "user:" + sess.email; const list = JSON.parse((await env.BOOKINGS.get(k)) || "[]");
    await env.BOOKINGS.put(k, JSON.stringify([ref, ...list].slice(0, 100)));
  }
  return { ok: true, ref, orderId: o.id, amount: q.total, key: env.RAZORPAY_KEY_ID };
}

async function markPaid(env, ref, paymentId) {
  const raw = await env.BOOKINGS.get(ref);
  if (!raw) return null;
  const b = JSON.parse(raw);
  if (b.status === "paid") return b; // idempotent (verify + webhook may both arrive)
  b.status = "paid"; b.paymentId = paymentId; b.paidAt = new Date().toISOString();
  if (env.BLUEDART_AUTOBOOK === "true" && env.BLUEDART_CLIENT_ID) {
    try { b.awb = await bdWaybill(env, b); } catch (e) { b.awbError = String(e.message || e); }
  }
  await env.BOOKINGS.put(ref, JSON.stringify(b), { expirationTtl: 60 * 60 * 24 * 365 });
  await notify(env, bookingText(b, true) + (b.awbError ? `\nBlue Dart auto-booking failed: ${b.awbError} - please book manually.` : ""));
  return b;
}

async function verify(env, req) {
  const d = await req.json();
  if (!d.ref || !d.razorpay_order_id || !d.razorpay_payment_id || !d.razorpay_signature) return { ok: false, error: "Missing payment data" };
  const raw = await env.BOOKINGS.get(d.ref);
  if (!raw || JSON.parse(raw).orderId !== d.razorpay_order_id) return { ok: false, error: "Unknown booking" };
  const expected = await hmacHex(env.RAZORPAY_KEY_SECRET, `${d.razorpay_order_id}|${d.razorpay_payment_id}`);
  if (!safeEq(expected, d.razorpay_signature)) return { ok: false, error: "Payment signature mismatch" };
  const b = await markPaid(env, d.ref, d.razorpay_payment_id);
  return { ok: true, ref: b.ref, awb: b.awb || null };
}

async function webhook(env, req) {
  const body = await req.text();
  const sig = req.headers.get("x-razorpay-signature") || "";
  if (!env.RAZORPAY_WEBHOOK_SECRET || !safeEq(await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, body), sig)) return json({ ok: false }, 401);
  const ev = JSON.parse(body);
  const pay = ev?.payload?.payment?.entity;
  if (ev.event === "payment.captured" && pay?.order_id) {
    const ref = await env.BOOKINGS.get("order:" + pay.order_id);
    if (ref) await markPaid(env, ref, pay.id);
  }
  return json({ ok: true });
}

export default {
  async fetch(req, env) {
    const h = cors(env, req);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname !== "/api/razorpay-webhook" && !originOk(env, req)) return json({ ok: false, error: "Bad origin" }, 403, h);
    try {
      if (url.pathname === "/api/auth/google" && req.method === "POST") {
        const { credential } = await req.json();
        if (!env.GOOGLE_CLIENT_ID || !env.SESSION_SECRET) return json({ ok: false, error: "Sign-in not configured" }, 503, h);
        let u; try { u = await verifyGoogleIdToken(credential, env.GOOGLE_CLIENT_ID, googleJwks); } catch (e) { return json({ ok: false, error: "Google sign-in could not be verified" }, 401, h); }
        const val = await signSession(env, { email: u.email, name: u.name, picture: u.picture, sub: u.sub });
        return json({ ok: true, user: { email: u.email, name: u.name, picture: u.picture } }, 200, { ...h, "set-cookie": cookie(val, 30 * 86400, req) });
      }
      if (url.pathname === "/api/me" && req.method === "GET") { const u = await getSession(env, req); return json({ ok: true, user: u ? { email: u.email, name: u.name, picture: u.picture } : null }, 200, h); }
      if (url.pathname === "/api/logout" && req.method === "POST") return json({ ok: true }, 200, { ...h, "set-cookie": cookie("", 0, req) });
      if (url.pathname === "/api/my-bookings" && req.method === "GET") {
        const u = await getSession(env, req); if (!u) return json({ ok: false, error: "Not signed in" }, 401, h);
        const refs = JSON.parse((await env.BOOKINGS.get("user:" + u.email)) || "[]").slice(0, 50);
        const rows = (await Promise.all(refs.map((r) => env.BOOKINGS.get(r)))).filter(Boolean).map((x) => JSON.parse(x)).map((b) => ({
          ref: b.ref, status: b.status, service: b.q?.serviceLabel, from: b.fromPin, to: b.toPin, total: b.q?.total, pickupDate: b.pickupDate, awb: b.awb || null, created: b.created }));
        return json({ ok: true, bookings: rows }, 200, h);
      }
      if (url.pathname === "/api/razorpay-webhook" && req.method === "POST") return webhook(env, req);
      if (url.pathname === "/api/order" && req.method === "POST") return json(await createOrder(env, req), 200, h);
      if (url.pathname === "/api/verify" && req.method === "POST") return json(await verify(env, req), 200, h);
      if (url.pathname === "/api/contact" && req.method === "POST") {
        const d = await req.json();
        if (!d.name || !d.phone || !d.msg) return json({ ok: false }, 400, h);
        await notify(env, `New enquiry from ${clean(d.name, 80)}\nPhone: ${clean(d.phone, 20)} Email: ${clean(d.email, 80)}\nTopic: ${clean(d.topic, 40)}\n${clean(d.msg, 1000)}`);
        return json({ ok: true }, 200, h);
      }
      if (url.pathname === "/api/track" && req.method === "GET") {
        const awb = (url.searchParams.get("awb") || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 20);
        if (!awb || !env.BLUEDART_CLIENT_ID) return json({ ok: false }, 200, h);
        const t = await bdTrack(env, awb);
        const sh = t?.ShipmentData?.Shipment?.[0];
        const scans = [].concat(sh?.Scans || []).map((s) => s.ScanDetail || s).map((s) => ({ date: `${s.ScanDate || ""} ${s.ScanTime || ""}`, location: s.ScannedLocation, desc: s.Scan }));
        return json({ ok: scans.length > 0, status: sh?.Status, events: scans }, 200, h);
      }
      return json({ ok: false, error: "Not found" }, 404, h);
    } catch (e) {
      return json({ ok: false, error: "Server error" }, 500, h);
    }
  },
};
