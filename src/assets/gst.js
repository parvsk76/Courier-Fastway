// GST + earnings workbooks built from /api/admin/bookings rows. Money in the database is paise; reports are in rupees.
import { makeXlsx } from "./xlsx.js";
const R = (p) => Math.round(Number(p || 0)) / 100;
const sum = (rows, k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
const seq = (no) => { const m = String(no || "").match(/^(.*\/)(\d+)$/); return m ? { prefix: m[1], n: +m[2] } : null; };
const H = (arr) => arr.map((v) => ({ v, s: "head" }));
const money = (v) => ({ v: R(v), s: "money" });
const tot = (f, v) => ({ f, v, s: "totmoney" });
const colL = (i) => { let n = "", x = i + 1; while (x > 0) { const r = (x - 1) % 26; n = String.fromCharCode(65 + r) + n; x = Math.floor((x - 1) / 26); } return n; };

export function gstRows(bookings) {
  const inv = bookings.filter((b) => b.invoice_no && (b.status === "paid" || b.status === "refunded")).sort((a, b) => (a.invoice_date + a.invoice_no).localeCompare(b.invoice_date + b.invoice_no));
  return inv;
}

export function buildGstWorkbook(bookings, meta) {
  const inv = gstRows(bookings), cn = inv.filter((b) => b.cn_no);
  const gstin = meta.gstin, rate = (b) => Number(b.gst_rate) || 18;
  const intra = (b) => b.tax_type === "intra";
  const typeOf = (b) => (b.customer_gstin ? "B2B" : "B2C");

  // ---- Sales register
  const head = ["Sr No", "Invoice No", "Invoice Date", "Booking Ref", "Customer Name", "Customer GSTIN", "Customer Type", "Place of Supply", "POS Code", "Supply Type", "Courier", "Service", "AWB", "SAC",
    "Taxable Value", "CGST Rate %", "CGST Amount", "SGST/UTGST Rate %", "SGST/UTGST Amount", "IGST Rate %", "IGST Amount", "Total GST", "Invoice Value", "Payment Mode", "Payment ID", "Status", "Credit Note No"];
  const rows = [[{ v: `Sales Register - ${meta.legal} (GSTIN ${gstin})`, s: "title" }], [`Period: ${meta.from} to ${meta.to}   |   Generated: ${meta.generated}   |   Amounts in INR`], head.length ? H(head) : []];
  inv.forEach((b, i) => rows.push([i + 1, b.invoice_no, { d: b.invoice_date }, b.ref, b.customer_name, b.customer_gstin || "", typeOf(b), b.pos_state, b.pos_code, intra(b) ? "Intra-State" : "Inter-State", b.courier_name, b.service_label, b.awb || "", "996812",
    money(b.taxable), intra(b) ? rate(b) / 2 : 0, money(b.cgst), intra(b) ? rate(b) / 2 : 0, money(b.sgst), intra(b) ? 0 : rate(b), money(b.igst), money((b.cgst || 0) + (b.sgst || 0) + (b.igst || 0)), money(b.total), b.payment_mode, b.payment_id || "", b.cn_no ? "Credit note issued" : "Active", b.cn_no || ""]));
  const f = 4, l = rows.length;
  const T = (k) => sum(inv, k);
  rows.push(["", "", "", "", "", "", "", "", "", "", "", "", "", { v: "TOTAL", s: "tot" }, tot(`SUM(O${f}:O${l})`, R(T("taxable"))), "", tot(`SUM(Q${f}:Q${l})`, R(T("cgst"))), "", tot(`SUM(S${f}:S${l})`, R(T("sgst"))), "", tot(`SUM(U${f}:U${l})`, R(T("igst"))), tot(`SUM(V${f}:V${l})`, R(T("cgst") + T("sgst") + T("igst"))), tot(`SUM(W${f}:W${l})`, R(T("total")))]);
  const sales = { name: "Sales Register", cols: [6, 17, 12, 15, 24, 18, 10, 18, 8, 12, 16, 24, 16, 9, 13, 9, 12, 11, 13, 9, 12, 12, 13, 12, 22, 18, 18], rows, freeze: 3, filter: true, filterEnd: l };

  // ---- B2B (GSTR-1 table 4A format)
  const b2bRows = inv.filter((b) => b.customer_gstin);
  const b2b = { name: "B2B (GSTR-1)", cols: [18, 26, 18, 13, 14, 22, 10, 14, 14, 16, 8, 14, 10], freeze: 1, filter: true,
    rows: [H(["GSTIN/UIN of Recipient", "Receiver Name", "Invoice Number", "Invoice date", "Invoice Value", "Place Of Supply", "Reverse Charge", "Applicable % of Tax Rate", "Invoice Type", "E-Commerce GSTIN", "Rate", "Taxable Value", "Cess Amount"]),
      ...b2bRows.map((b) => [b.customer_gstin, b.customer_name, b.invoice_no, { d: b.invoice_date }, money(b.total), `${b.pos_code}-${b.pos_state}`, "N", "", "Regular B2B", "", rate(b), money(b.taxable), 0])] };

  // ---- B2CS (table 7: grouped by place of supply and rate)
  const g = new Map();
  inv.filter((b) => !b.customer_gstin).forEach((b) => { const k = `${b.pos_code}|${b.pos_state}|${rate(b)}`; const o = g.get(k) || { pos: `${b.pos_code}-${b.pos_state}`, rate: rate(b), taxable: 0, n: 0 }; o.taxable += b.taxable; o.n++; g.set(k, o); });
  const b2cs = { name: "B2CS (GSTR-1)", cols: [8, 24, 16, 8, 14, 12, 18, 12], freeze: 1,
    rows: [H(["Type", "Place Of Supply", "Applicable % of Tax Rate", "Rate", "Taxable Value", "Cess Amount", "E-Commerce GSTIN", "No. of invoices"]), ...[...g.values()].map((o) => ["OE", o.pos, "", o.rate, money(o.taxable), 0, "", o.n])] };

  // ---- Credit notes
  const cnt = { name: "Credit Notes", cols: [20, 13, 18, 13, 24, 18, 10, 20, 13, 12, 12, 12, 14], freeze: 1, filter: true,
    rows: [H(["Credit Note No", "Credit Note Date", "Original Invoice No", "Invoice Date", "Customer", "Customer GSTIN", "Type", "Place of Supply", "Taxable Value", "CGST", "SGST/UTGST", "IGST", "Credit Note Value"]),
      ...cn.map((b) => [b.cn_no, { d: b.cn_date }, b.invoice_no, { d: b.invoice_date }, b.customer_name, b.customer_gstin || "", b.customer_gstin ? "CDNR" : "CDNUR", `${b.pos_code}-${b.pos_state}`, money(b.taxable), money(b.cgst), money(b.sgst), money(b.igst), money(b.refund)])] };

  // ---- HSN / SAC summary (table 12)
  const cnS = (k) => sum(cn, k);
  const hsn = { name: "HSN-SAC Summary", cols: [12, 26, 16, 12, 16, 14, 12, 12, 12, 8], freeze: 1,
    rows: [H(["HSN/SAC", "Description", "UQC", "Total Quantity", "Total Value", "Taxable Value", "IGST", "CGST", "SGST/UTGST", "Cess"]),
      ["996812", "Courier services (gross of credit notes)", "OTH-OTHERS", inv.length, money(T("total")), money(T("taxable")), money(T("igst")), money(T("cgst")), money(T("sgst")), 0],
      ["996812", "Less: credit notes issued", "OTH-OTHERS", -cn.length, money(-cnS("refund")), money(-cnS("taxable")), money(-cnS("igst")), money(-cnS("cgst")), money(-cnS("sgst")), 0],
      [{ v: "NET", s: "tot" }, { v: "", s: "tot" }, { v: "", s: "tot" }, { v: inv.length - cn.length, s: "tot" }, money(T("total") - cnS("refund")), money(T("taxable") - cnS("taxable")), money(T("igst") - cnS("igst")), money(T("cgst") - cnS("cgst")), money(T("sgst") - cnS("sgst")), 0]] };

  // ---- Monthly summary
  const mm = new Map();
  inv.forEach((b) => { const k = b.invoice_date.slice(0, 7); const o = mm.get(k) || { n: 0, tx: 0, c: 0, s: 0, i: 0, v: 0, cn: 0, cntx: 0 }; o.n++; o.tx += b.taxable; o.c += b.cgst; o.s += b.sgst; o.i += b.igst; o.v += b.total; mm.set(k, o); });
  cn.forEach((b) => { const k = b.cn_date.slice(0, 7); const o = mm.get(k) || { n: 0, tx: 0, c: 0, s: 0, i: 0, v: 0, cn: 0, cntx: 0 }; o.cn += b.refund; o.cntx += b.taxable; mm.set(k, o); });
  const months = [...mm.keys()].sort();
  const mrows = months.map((k, i) => { const o = mm.get(k), r = i + 2; return [k, o.n, money(o.tx), money(o.c), money(o.s), money(o.i), { f: `SUM(D${r}:F${r})`, v: R(o.c + o.s + o.i), s: "money" }, money(o.v), money(o.cn), { f: `C${r}-${R(o.cntx)}`, v: R(o.tx - o.cntx), s: "money" }]; });
  const msum = { name: "Monthly Summary", cols: [11, 10, 14, 13, 13, 13, 13, 15, 15, 16], freeze: 1,
    rows: [H(["Month", "Invoices", "Taxable Value", "CGST", "SGST/UTGST", "IGST", "Total GST", "Invoice Value", "Credit Notes (value)", "Net Taxable (after credit notes)"]), ...mrows,
      ...(months.length ? [[{ v: "TOTAL", s: "tot" }, { f: `SUM(B2:B${months.length + 1})`, v: inv.length, s: "tot" }, ...[["C", T("taxable")], ["D", T("cgst")], ["E", T("sgst")], ["F", T("igst")], ["G", T("cgst") + T("sgst") + T("igst")], ["H", T("total")], ["I", cnS("refund")], ["J", T("taxable") - cnS("taxable")]].map(([c, v]) => tot(`SUM(${c}2:${c}${months.length + 1})`, R(v)))]] : [])] };

  // ---- Documents issued (table 13)
  const docRows = []; const grp = (list, key, nature) => { const by = new Map(); list.forEach((b) => { const s = seq(b[key]); if (!s) return; const k = s.prefix; const o = by.get(k) || { min: Infinity, max: 0, n: 0, from: "", to: "" }; if (s.n < o.min) { o.min = s.n; o.from = b[key]; } if (s.n > o.max) { o.max = s.n; o.to = b[key]; } o.n++; by.set(k, o); }); by.forEach((o) => docRows.push([nature, o.from, o.to, o.max - o.min + 1, 0, o.max - o.min + 1])); };
  grp(inv, "invoice_no", "Invoices for outward supply"); grp(cn, "cn_no", "Credit Note");
  const docs = { name: "Documents Issued", cols: [30, 20, 20, 14, 12, 14], freeze: 1,
    rows: [H(["Nature of Document", "Sr. No. From", "Sr. No. To", "Total Number", "Cancelled", "Net Issued"]), ...docRows, [""], [{ v: "Note: invoices are numbered automatically and sequentially per financial year; refunds are handled with credit notes, not cancellations.", s: "wrap" }]] };

  // ---- Summary cover
  const netTax = T("cgst") + T("sgst") + T("igst") - cnS("cgst") - cnS("sgst") - cnS("igst");
  const summary = { name: "Summary", cols: [38, 20], rows: [
    [{ v: "GST Report", s: "title" }], [`${meta.legal} (${meta.name})`], [`GSTIN: ${gstin}   |   State: ${meta.state}`], [`Period: ${meta.from} to ${meta.to}`], [`Generated: ${meta.generated}`], [""],
    [{ v: "Particulars", s: "head" }, { v: "Amount (INR)", s: "head" }],
    ["Number of tax invoices", { v: inv.length, s: "int" }], ["Taxable value (gross)", money(T("taxable"))], ["CGST", money(T("cgst"))], ["SGST / UTGST", money(T("sgst"))], ["IGST", money(T("igst"))], ["Total GST on invoices", money(T("cgst") + T("sgst") + T("igst"))], ["Invoice value (gross)", money(T("total"))],
    ["Less: credit notes (count)", { v: cn.length, s: "int" }], ["Less: credit note taxable value", money(cnS("taxable"))], ["Less: GST reversed via credit notes", money(cnS("cgst") + cnS("sgst") + cnS("igst"))],
    [{ v: "Net GST liability on outward supplies", s: "tot" }, { v: R(netTax), s: "totmoney" }], [""],
    [{ v: "Place of supply logic: GSTIN state of the customer if given, otherwise the pickup-PIN state (IGST Act s.12(8)). Same state as the supplier = CGST + SGST/UTGST, otherwise IGST. SAC 996812 (courier services).", s: "wrap" }],
    [{ v: "This workbook is generated from the booking database for convenience. Input tax credit on carrier invoices, reverse-charge items and filing are NOT included. Please have your CA verify before filing GSTR-1 / GSTR-3B.", s: "wrap" }]] };

  return makeXlsx([summary, sales, b2b, b2cs, cnt, hsn, msum, docs]);
}

export function buildEarningsWorkbook(bookings, meta) {
  const inv = gstRows(bookings).filter((b) => !b.cn_no);
  const head = ["Invoice Date", "Booking Ref", "Source", "Courier", "Service", "Customer paid (incl GST)", "GST collected", "Revenue (excl GST)", "Courier cost (we pay)", "Insurance passthrough", "Gross margin", "Partner", "Partner commission", "Est. gateway fee", "Net profit", "Shipment status"];
  const rows = [[{ v: `Earnings Report - ${meta.legal}`, s: "title" }], [`Period: ${meta.from} to ${meta.to}  |  Generated: ${meta.generated}  |  INR. Gateway fee is an ESTIMATE (rate set in Admin > Settings); GST on the fee may be claimable as input credit. Courier cost = what the carrier/aggregator bills us.`], H(head)];
  inv.forEach((b) => { const gst = (b.cgst || 0) + (b.sgst || 0) + (b.igst || 0), ins = b.taxable - b.cost - b.margin, net = b.margin - (b.partner_commission || 0) - (b.gateway_fee || 0); rows.push([{ d: b.invoice_date }, b.ref, b.source, b.courier_name, b.service_label, money(b.total), money(gst), money(b.taxable), money(b.cost), money(ins), money(b.margin), b.partner_name || "(none)", money(b.partner_commission), money(b.gateway_fee), money(net), b.ship_status]); });
  const f = 4, l = rows.length, col = (i) => colL(i);
  const S = (fn) => sum(inv, fn);
  const netAll = S("margin") - S("partner_commission") - S("gateway_fee");
  rows.push(["", "", "", "", { v: "TOTAL", s: "tot" }, tot(`SUM(F${f}:F${l})`, R(S("total"))), tot(`SUM(G${f}:G${l})`, R(S("cgst") + S("sgst") + S("igst"))), tot(`SUM(H${f}:H${l})`, R(S("taxable"))), tot(`SUM(I${f}:I${l})`, R(S("cost"))), tot(`SUM(J${f}:J${l})`, R(S("taxable") - S("cost") - S("margin"))), tot(`SUM(K${f}:K${l})`, R(S("margin"))), "", tot(`SUM(M${f}:M${l})`, R(S("partner_commission"))), tot(`SUM(N${f}:N${l})`, R(S("gateway_fee"))), tot(`SUM(O${f}:O${l})`, R(netAll))]);
  const detail = { name: "Bookings", cols: [12, 15, 10, 16, 24, 14, 12, 14, 14, 13, 13, 22, 13, 13, 13, 16], rows, freeze: 3, filter: true, filterEnd: l };
  const grpBy = (key, label) => { const m = new Map(); inv.forEach((b) => { const k = b[key] || "(none)"; const o = m.get(k) || { n: 0, rev: 0, cost: 0, mar: 0, com: 0, fee: 0 }; o.n++; o.rev += b.taxable; o.cost += b.cost; o.mar += b.margin; o.com += b.partner_commission || 0; o.fee += b.gateway_fee || 0; m.set(k, o); });
    return { name: label, cols: [26, 10, 15, 15, 15, 15, 15, 15], freeze: 1, rows: [H([label.replace("By ", ""), "Bookings", "Revenue (excl GST)", "Courier cost", "Gross margin", "Partner commission", "Est. gateway fee", "Net profit"]),
      ...[...m.entries()].sort((a, b) => b[1].mar - a[1].mar).map(([k, o]) => [k, o.n, money(o.rev), money(o.cost), money(o.mar), money(o.com), money(o.fee), money(o.mar - o.com - o.fee)])] }; };
  const payable = inv.filter((b) => b.partner_name && b.ship_status === "delivered");
  const pm = new Map(); payable.forEach((b) => { const o = pm.get(b.partner_name) || { n: 0, c: 0 }; o.n++; o.c += b.partner_commission || 0; pm.set(b.partner_name, o); });
  const pay = { name: "Partner Payouts", cols: [28, 14, 18], freeze: 1, rows: [H(["Partner", "Delivered bookings", "Commission payable (INR)"]), ...[...pm.entries()].map(([k, o]) => [k, o.n, money(o.c)]), [""], [{ v: "Commission is shown for DELIVERED shipments only. Settle partners monthly after the carrier's weight reconciliation (see EARNINGS-AND-SETTLEMENT.md).", s: "wrap" }]] };
  return makeXlsx([detail, grpBy("courier_name", "By Courier"), grpBy("partner_name", "By Partner"), pay]);
}
