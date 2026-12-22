# Earnings, Commission, Settlement and Requirements

All rupee figures below are **illustrations** using the sample sheet - your real numbers come from your own courier/aggregator rate cards.
This is a working guide, **not tax or legal advice**: have a CA / lawyer confirm GST, TDS and licensing for your exact structure.

## 1. How you earn

For every booking you earn from three places, all visible per booking in Admin -> Earnings report:

1. **Markup %** on the courier's freight (you set it per courier in Admin -> Couriers & Rates).
2. **Pickup & handling fee** (config `pickup_fee`, e.g. Rs 20 per booking).
3. The small difference on fuel surcharge (charged on the higher customer freight).

Your **buy rate** is what the courier (or the aggregator you book through) charges you. The customer pays: buy rate + markup, + fuel %, + pickup fee, + 18% GST.

### Worked example (illustration)

| Item | Rs |
|---|---|
| Courier buy rate (freight) | 100.00 |
| Courier fuel surcharge on buy rate (15%) | 15.00 |
| **Your cost to the courier** | **115.00** |
| Customer freight = 100 + 10% markup | 110.00 |
| Fuel surcharge on 110 (15%) | 16.50 |
| Pickup & handling fee | 20.00 |
| **Taxable value (your revenue, excl. GST)** | **146.50** |
| GST 18% (collected for government, not income) | 26.37 |
| **Customer pays** | **172.87** |
| **Gross margin** = 146.50 - 115.00 | **31.50** |
| Local partner commission (30% of margin, set per partner) | -9.45 |
| Razorpay fee estimate (~2% + GST on fee; confirm your plan) | -4.08 |
| **Net profit (estimate)** | **~17.97** |

The 18% GST is **not** profit: you deposit it (after adjusting any input tax credit you are entitled to on the courier's tax invoices).

## 2. Who gets how much

| Party | Receives | When / how |
|---|---|---|
| Courier company (or aggregator) | its buy rate + its fuel/other charges | by wallet recharge, weekly/monthly invoice or per-shipment debit - as per *your* agreement with it |
| Local pickup partner | commission % of your margin (set in Admin -> Partners) | monthly, for **delivered** shipments only, after the carrier's weight reconciliation; statement in Earnings report -> *Partner Payouts* |
| Razorpay | gateway fee | deducted from settlements |
| Government | GST collected (net of input credit) | GSTR-1 / GSTR-3B by your CA |
| You | the rest | settles to your bank from Razorpay |

The partner % is **your commercial choice**. Typical models: % of margin (built in), or a flat fee per pickup. Put it in a written partner agreement.

## 3. Payment settlement rules (recommended)

1. **Customer -> Razorpay -> your current account.** Razorpay settles to your bank on its settlement cycle (commonly a few working days; check your Razorpay dashboard/plan).
2. **Prepaid only.** No COD, so you never carry collection risk and there is no cash-remittance chase.
3. **You pay the courier**, not the partner. Keep a wallet balance/credit line with the courier or aggregator so pickups are never blocked.
4. **Partner payout cycle**: monthly (e.g. by the 10th for last month's delivered shipments). Deduct any carrier penalties caused by the partner (wrong weight, prohibited item) as per the agreement.
5. **Weight disputes**: the carrier may re-weigh and bill extra. Pass that on as per the Shipping policy (customer pays the difference or you absorb it - decide a rule; the policy says it may be passed on).
6. **RTO / returns**: the carrier charges return freight; recover from the sender as per the Refund & Shipping policies.
7. **Refunds**: Admin -> booking -> *Cancel & refund*. The system refunds through Razorpay (if the booking was paid online), issues a **credit note** (numbered `FWC/yy-yy/00001`) and removes the partner commission. Refund before pickup; after pickup only as per policy.
8. **Do not** pool customers' money and hold it for others, or collect on behalf of couriers and pass it on. That can raise RBI payment-aggregator questions. Here the customer pays *you* for *your* service (principal-to-principal), which is the simple, safe structure - confirm with your CA.
9. **Records**: keep invoices, credit notes, partner statements and Razorpay settlement reports. Download the GST workbook every month.

## 4. GST treatment built into the site

* Invoice per booking in the name of **Shri Shyam Courier (GSTIN 06EFDPA7024A1Z8)**, SAC **996812** (courier services), 18% by default (editable).
* **Place of supply** = customer's GSTIN state if given, else the pickup PIN's state. If it equals Haryana: CGST 9% + SGST 9%; otherwise IGST 18%. (Place-of-supply rule for services to unregistered recipients is the location of the recipient / pickup; your CA should confirm for your case.)
* Invoice numbers are sequential per financial year: `FW/26-27/00001` (under the 16-character limit). Credit notes `FWC/26-27/00001`.
* The GST workbook gives: Sales Register, B2B (GSTR-1 layout), B2CS, Credit Notes, HSN/SAC summary, Monthly summary, Documents issued.
* **Not included**: input tax credit on carrier invoices, e-invoicing (needed only above the turnover threshold in force - ask your CA), reverse-charge items, filing.
* This assumes you are a **regular taxpayer**. If you are in the Composition Scheme you cannot charge GST - tell your CA, the invoice format would change.

## 5. What you need - licences, registrations, accounts

| Item | Needed? | Cost | Notes |
|---|---|---|---|
| GST registration | Yes - you have it | free | GSTIN 06EFDPA7024A1Z8 (Haryana) |
| PAN, current bank account in the business name | Yes | bank charges | Razorpay and couriers ask for these |
| Razorpay account with KYC | Yes (for online payments) | no setup fee; per-transaction fee | live mode needs website review |
| Shop & Establishment / trade licence (Haryana local rules) | Usually for a shop | small fee | ask your CA / local office |
| MSME (Udyam) registration | Optional | free | helps with some courier/bank programmes |
| Trademark "Fastway" | Strongly advised to check | fee | the name may already be used by others (there are courier-related businesses called Fastway); search the trademark registry before heavy branding |
| Courier-specific licence | Ask a lawyer | - | The **Post Office Act, 2023** replaced the 1898 Act; I could not confirm from the sources I could read whether private courier operators need any registration under it. Check with a lawyer/CA. See PRS summary and the Act on India Code. |
| Partner agreements | Yes | lawyer/template | confidentiality, data use, commission, prohibited items, liability |
| E-way bill GSP API | No | paid if used | the free government portal is enough (see the site's E-way bill page) |

### Courier companies: what each realistically needs (verify current terms with each)

| Company | Typical way to book through you | Notes |
|---|---|---|
| Blue Dart | business account / franchise-agent arrangement with Blue Dart; API credentials come from their account team | your existing relationship |
| Delhivery, Xpressbees, DTDC, Ecom Express, Shadowfax, Ekart, Amazon Shipping, Gati | business/seller account with KYC (PAN, GST, bank proof); some give API/portal access to small businesses, others only via their sales team | rates depend on your volume and negotiation |
| India Post Speed Post | bulk/business customer arrangement with the local postal division | cheapest for remote PIN codes |
| Valmo | Meesho's logistics network; I could not confirm that it accepts bookings from outside businesses | listed as "On request" and off by default |
| **Practical shortcut** | book through a **shipping aggregator** (Shiprocket-type) account: one KYC, many couriers, ready rate cards and tracking | you still add your markup; their API can later be connected to automate AWB creation |

**Free vs paid**: everything on this site runs on free tiers to start (Cloudflare Pages + D1, Google sign-in, Telegram, Turnstile, Brevo free plan, GitHub). Paid/variable: Razorpay per-transaction fee, WhatsApp Cloud API per-message charges, the courier/aggregator freight itself, custom e-mail domain/trademark/legal fees.

## 6. Daily routine

1. Check Admin -> Dashboard: **open shipments** and **without partner** counters.
2. Bookings without a partner: assign one (Admin -> Bookings -> row -> Pickup partner).
3. When the carrier issues the waybill: type the AWB in the booking and *Save & notify customer*.
4. Update statuses (or let partners do it). Customers get e-mail/WhatsApp automatically.
5. Month end: download **GST report** (send to CA) and **Earnings report** (pay partners from *Partner Payouts*).
