// Shared pricing + GST engine. Used by the website (browser) AND the Cloudflare Worker (server re-check).
// All money is handled in paise (integers) to avoid rounding errors.

const PIN_RANGES = [
  // [from, to, state]  (2-digit PIN prefix ranges; 3-digit exceptions are checked first)
  [11, 11, "Delhi"], [12, 13, "Haryana"], [14, 16, "Punjab"], [17, 17, "Himachal Pradesh"],
  [18, 19, "Jammu & Kashmir"], [20, 28, "Uttar Pradesh"], [30, 34, "Rajasthan"], [36, 39, "Gujarat"],
  [40, 44, "Maharashtra"], [45, 48, "Madhya Pradesh"], [49, 49, "Chhattisgarh"], [50, 50, "Telangana"],
  [51, 53, "Andhra Pradesh"], [56, 59, "Karnataka"], [60, 64, "Tamil Nadu"], [67, 69, "Kerala"],
  [70, 74, "West Bengal"], [75, 77, "Odisha"], [78, 78, "Assam"], [80, 82, "Bihar"], [83, 85, "Jharkhand"],
];
const PIN3 = {
  160: "Chandigarh", 403: "Goa", 605: "Puducherry", 533: "Puducherry", 673: "Puducherry", 682: "Lakshadweep",
  737: "Sikkim", 744: "Andaman & Nicobar", 790: "Arunachal Pradesh", 791: "Arunachal Pradesh", 792: "Arunachal Pradesh",
  793: "Meghalaya", 794: "Meghalaya", 795: "Manipur", 796: "Mizoram", 797: "Nagaland", 798: "Nagaland", 799: "Tripura",
  246: "Uttarakhand", 247: "Uttarakhand", 248: "Uttarakhand", 249: "Uttarakhand", 244: "Uttarakhand",
  262: "Uttarakhand", 263: "Uttarakhand", 194: "Ladakh", 396: "Dadra & Nagar Haveli and Daman & Diu",
  362: "Gujarat", 361: "Gujarat",
};
const GST_CODES = {
  "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand",
  "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim",
  "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura",
  "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh",
  "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra",
  "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
  "35": "Andaman & Nicobar", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
};
const SPECIAL = new Set(["Jammu & Kashmir", "Ladakh", "Sikkim", "Arunachal Pradesh", "Nagaland", "Manipur",
  "Mizoram", "Tripura", "Meghalaya", "Assam", "Andaman & Nicobar", "Lakshadweep"]);
const METRO3 = new Set(["110", "400", "700", "600", "560", "500", "411", "380"]);
// Union Territories without their own legislature charge UTGST instead of SGST
const UTGST_STATES = new Set(["Chandigarh", "Andaman & Nicobar", "Lakshadweep", "Ladakh",
  "Dadra & Nagar Haveli and Daman & Diu"]);

export const isPin = (p) => /^[1-9][0-9]{5}$/.test(String(p || "").trim());

export function pinState(pin) {
  pin = String(pin || "").trim();
  if (!isPin(pin)) return null;
  if (PIN3[pin.slice(0, 3)]) return PIN3[pin.slice(0, 3)];
  const two = parseInt(pin.slice(0, 2), 10);
  for (const [a, b, s] of PIN_RANGES) if (two >= a && two <= b) return s;
  return null;
}

export function isGstin(g) {
  g = String(g || "").trim().toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return false;
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = chars.indexOf(g[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return chars[(36 - (sum % 36)) % 36] === g[14];
}
export const gstinState = (g) => (isGstin(g) ? GST_CODES[String(g).trim().slice(0, 2)] || null : null);

export function zoneFor(fromPin, toPin) {
  const a = pinState(fromPin), b = pinState(toPin);
  if (!a || !b) return null;
  if (SPECIAL.has(a) || SPECIAL.has(b)) return "special";
  if (String(fromPin).slice(0, 3) === String(toPin).slice(0, 3)) return "city";
  if (a === b) return "state";
  if (METRO3.has(String(fromPin).slice(0, 3)) && METRO3.has(String(toPin).slice(0, 3))) return "metro";
  return "national";
}

const rs = (n) => Math.round(n * 100);

/**
 * quote(rates, input, supplierState)
 * input: {service, fromPin, toPin, weight(kg), l, b, h (cm), declared (INR), insurance(bool), gstin}
 */
export function quote(rates, input, supplierState) {
  const errors = [];
  const svc = rates.services[input.service];
  if (!svc) errors.push("Please choose a service.");
  if (!isPin(input.fromPin)) errors.push("Enter a valid 6-digit pickup PIN code.");
  if (!isPin(input.toPin)) errors.push("Enter a valid 6-digit delivery PIN code.");
  const zone = zoneFor(input.fromPin, input.toPin);
  if (isPin(input.fromPin) && isPin(input.toPin) && !zone) errors.push("We could not recognise one of the PIN codes.");
  const actual = Number(input.weight);
  if (!(actual > 0)) errors.push("Enter the parcel weight in kg.");
  const l = Number(input.l) || 0, b = Number(input.b) || 0, h = Number(input.h) || 0;
  const volumetric = svc && l && b && h ? (l * b * h) / svc.divisor : 0;
  const chargeable = svc ? Math.max(actual || 0, volumetric, svc.min_weight) : 0;
  if (svc && chargeable > svc.max_weight)
    errors.push(`Chargeable weight ${chargeable.toFixed(1)} kg is above the ${svc.max_weight} kg online limit for ${svc.label}. Please request a quote.`);
  const declared = Math.max(0, Number(input.declared) || 0);
  if (declared > rates.max_declared_value)
    errors.push(`Declared value above Rs ${rates.max_declared_value.toLocaleString("en-IN")} needs a manual quote.`);
  if (input.gstin && !isGstin(input.gstin)) errors.push("The GSTIN you entered does not look valid.");
  if (errors.length) return { ok: false, errors };

  const slabs = Math.max(1, Math.ceil(Math.round(chargeable * 1000) / 500));
  const [first, addl] = svc.zones[zone];
  // zones hold OUR BUY (cost) rate from the carrier/aggregator; the customer pays cost + markup
  const freightCost = rs(first) + rs(addl) * (slabs - 1);
  const freight = Math.round(freightCost * (1 + (Number(svc.markup_pct) || 0) / 100));
  const fuel = Math.round((freight * rates.fuel_percent) / 100);
  const pickup = rs(rates.pickup_fee);
  const insurance = input.insurance && declared > 0
    ? Math.max(Math.round((rs(declared) * rates.insurance_percent) / 100), rs(rates.insurance_min)) : 0;
  const taxable = freight + fuel + pickup + insurance;

  const posState = (input.gstin && gstinState(input.gstin)) || pinState(input.fromPin);
  const intra = posState === supplierState;
  const gst = Math.round((taxable * rates.gst_percent) / 100);
  const taxLines = [];
  if (intra) {
    const half = Math.floor(gst / 2);
    const second = UTGST_STATES.has(supplierState) ? "UTGST" : "SGST";
    taxLines.push({ label: `CGST @ ${rates.gst_percent / 2}%`, paise: half });
    taxLines.push({ label: `${second} @ ${rates.gst_percent / 2}%`, paise: gst - half });
  } else {
    taxLines.push({ label: `IGST @ ${rates.gst_percent}%`, paise: gst });
  }
  const lines = [
    { label: `Freight (${svc.label}, ${zone} zone, ${(slabs * 0.5).toFixed(1)} kg slab)`, paise: freight },
    { label: `Fuel surcharge @ ${rates.fuel_percent}%`, paise: fuel },
    { label: "Pickup & handling", paise: pickup },
  ];
  if (insurance) lines.push({ label: "Shipment insurance (optional)", paise: insurance });
  return {
    ok: true, zone, service: input.service, serviceLabel: svc.label, eta: svc.eta, etaDays: svc.eta_days || 0,
    courier: svc.courier, courierName: svc.courier_name || "", mode: svc.mode || "",
    // internal economics (never shown to customers; stored with the booking for the admin earnings report)
    costPaise: freightCost + Math.round((freightCost * rates.fuel_percent) / 100), marginPaise: freight - freightCost + (fuel - Math.round((freightCost * rates.fuel_percent) / 100)) + pickup,
    actualKg: actual, volumetricKg: Math.round(volumetric * 100) / 100, chargeableKg: slabs * 0.5,
    lines, taxableAmount: taxable, taxLines, gstTotal: gst, total: taxable + gst,
    placeOfSupply: posState, supplierState, taxType: intra ? "intra" : "inter",
    fromState: pinState(input.fromPin), toState: pinState(input.toPin),
    ewayBillNeeded: declared > rates.ewb_threshold,
  };
}

export const formatINR = (paise) =>
  "\u20B9" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const stateCode = (state) => Object.entries(GST_CODES).find(([, s]) => s === state)?.[0] || "";

/** quoteAll(rates, input, supplierState, {mode}) -> every ACTIVE offer that can carry the parcel, cheapest first.
 *  Returns { offers: [quote...], skipped: [{service,label,reason}] } */
export function quoteAll(rates, input, supplierState, opts = {}) {
  const offers = [], skipped = [];
  for (const [id, s] of Object.entries(rates.services)) {
    if (s.active === false) continue;
    if (opts.mode && opts.mode !== "all" && s.mode !== opts.mode) continue;
    const q = quote(rates, { ...input, service: id }, supplierState);
    if (q.ok) offers.push(q); else skipped.push({ service: id, label: s.label, reason: q.errors[0] });
  }
  offers.sort((a, b) => a.total - b.total);
  if (offers.length) {
    offers[0].tag = "Cheapest";
    const fast = offers.reduce((m, o) => (o.etaDays && (!m || o.etaDays < m.etaDays) ? o : m), null);
    if (fast && fast !== offers[0]) fast.tag = "Fastest";
  }
  return { offers, skipped };
}
