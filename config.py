"""
FASTWAY COURIER - central settings.
Edit ONLY this file (and src/content/*.py for text), then run:   python3 build.py
Everything on the site (header, footer, schema, policies, default prices) updates at once.
Prices, courier on/off, partners and most day-to-day settings are edited LIVE in the Admin dashboard (/admin/) - no rebuild needed.
"""

# ---------------------------------------------------------------- business
BIZ = {
    "name": "Fastway Courier",               # website / brand name (your domain fastway.live)
    "short": "Fastway",
    "legal": "Shri Shyam Courier",           # registered trade name that operates this site (invoices, Terms, footer)
    "tagline": "Compare couriers. Book once. Pickup at your door.",
    "tagline_hi": "भरोसे के साथ, हर पार्सल",
    "phone": "+91 79887 01257",
    "phone_raw": "917988701257",             # digits only, with country code (WhatsApp / tel links)
    "phone2": "+91 81683 48266",
    "phone2_raw": "918168348266",
    "email": "vijayhansi850@gmail.com",           # PUBLIC support e-mail shown on the site
    "grievance_email": "parvsk76@gmail.com",   # Grievance Officer e-mail (shown in the Grievance policy)
    "address": "Shop 03, Amar Market, Kali Devi Mandir Road, Near Bhale Ram Hospital, Hansi, Haryana 125033",
    "street": "Shop 03, Amar Market, Kali Devi Mandir Road, Near Bhale Ram Hospital",
    "city": "Hansi",
    "district": "Hisar",
    "state": "Haryana",                      # state of GST registration (drives CGST/SGST vs IGST)
    "pin": "125033",
    "gstin": "06EFDPA7024A1Z8",
    "hours": "Mon-Sat, 9:00 AM - 7:00 PM",
    "hours_schema": "Mo-Sa 09:00-19:00",
    "grievance_officer": "Vijay Kumar",    # Consumer Protection (E-Commerce) Rules, 2020
    "founded": "",
}

# Google accounts allowed into /admin/ (full access). Public e-mails only - never put passwords here.
ADMIN_EMAILS = ["parvsk76@gmail.com", "vijayhansi850@gmail.com"]

# ---------------------------------------------------------------- hosting (Cloudflare Pages, domain on Cloudflare)
DOMAIN = "fastway.live"
SUBDOMAIN = "courier"                         # -> https://courier.fastway.live
SITE_URL = f"https://{SUBDOMAIN}.{DOMAIN}"
BASE_PATH = ""                                # keep empty on a (sub)domain root

# ---------------------------------------------------------------- backend (Cloudflare Pages worker + D1 database)
# Set True AFTER you finish the backend steps in SETUP.md (D1 binding + secrets).
BACKEND_ENABLED = True
API_BASE = ""                                 # leave empty: the API is on the same domain (/api/...)
GOOGLE_CLIENT_ID = "273213293792-c1rr384bo3tgg6ve1iknrbe71a6a3ggk.apps.googleusercontent.com"       # Google OAuth Web client ID (public) - needed for sign-in AND the admin login
RAZORPAY_KEY_ID = "rzp_test_U8JicOlYqqIj8k"        # PUBLIC key id only (rzp_test_... / rzp_live_...). Never put the secret here.
TURNSTILE_SITE_KEY = ""     # optional Cloudflare Turnstile (free anti-spam) site key

# ---------------------------------------------------------------- SEO / Search Console
GSC_VERIFICATION = ""       # content value of google-site-verification meta tag (optional; DNS verification needs none)
BING_VERIFICATION = ""
GA4_ID = ""                 # optional, e.g. G-XXXXXXX (if set, a cookie notice is shown)

SOCIAL = {"facebook": "", "instagram": "", "youtube": "", "x": "", "linkedin": ""}

# ---------------------------------------------------------------- courier companies (aggregator roster)
# status: "live"  = shown to customers as bookable (only if also switched ON in Admin > Couriers & Rates)
#         "soon"  = listed on /couriers/ as 'coming soon'
# kind: what the company is mainly used for (shown on /couriers/)
# NOTE: Names/marks belong to their owners. We list a company here only as a carrier we book (or plan to book) with.
# Whether a particular company can really be booked depends on YOUR account / partner access with it - see SETUP.md.
COURIERS = [
    {"id": "bluedart",  "name": "Blue Dart",       "kind": "Air & surface express, documents, international", "status": "live",
     "track": "https://www.bluedart.com/tracking"},
    {"id": "delhivery", "name": "Delhivery",       "kind": "Surface & express parcels, heavy cargo, e-commerce", "status": "live",
     "track": "https://www.delhivery.com/tracking"},
    {"id": "xpressbees", "name": "Xpressbees",     "kind": "E-commerce parcels, surface & air", "status": "live",
     "track": "https://www.xpressbees.com/shipment/tracking"},
    {"id": "dtdc",      "name": "DTDC",            "kind": "Documents, parcels, air & surface, international", "status": "live",
     "track": "https://www.dtdc.in/tracking.asp"},
    {"id": "ecom",      "name": "Ecom Express",    "kind": "E-commerce parcels", "status": "live",
     "track": "https://ecomexpress.in/tracking/"},
    {"id": "shadowfax", "name": "Shadowfax",       "kind": "E-commerce & hyperlocal parcels", "status": "live",
     "track": "https://tracker.shadowfax.in/"},
    {"id": "ekart",     "name": "Ekart",           "kind": "E-commerce parcels", "status": "live",
     "track": "https://ekartlogistics.com/shipmenttrack"},
    {"id": "amazon",    "name": "Amazon Shipping", "kind": "E-commerce parcels (surface)", "status": "live",
     "track": "https://track.amazonshipping.in/"},
    {"id": "indiapost", "name": "India Post (Speed Post)", "kind": "Documents & low-cost parcels, reaches remote areas", "status": "live",
     "track": "https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx"},
    {"id": "gati",      "name": "Gati",            "kind": "Heavy / bulk surface cargo", "status": "live",
     "track": "https://www.gati.com/track-shipment/"},
    {"id": "valmo",     "name": "Valmo",           "kind": "E-commerce logistics network (Meesho)", "status": "soon",
     "track": ""},
]

# ---------------------------------------------------------------- default rates
# !!! SAMPLE RATES - NOT REAL !!!  They exist only so the comparison engine works on day one.
# Replace them with your real partner/aggregator rate cards in Admin > Couriers & Rates (no rebuild needed).
# Bookings stay CLOSED ("accepting bookings" = OFF in Admin > Settings) until you have done that.
# Prices in INR excluding GST.  Each zone: [first 500 g, each additional 500 g]
# Zones: city | state | metro | national | special (NE, J&K, Ladakh, islands, Sikkim)
_BASE = {"city": [45, 22], "state": [58, 28], "metro": [72, 36], "national": [88, 44], "special": [140, 80]}


def _zones(f):
    return {k: [round(a * f), round(b * f)] for k, (a, b) in _BASE.items()}


def _offer(cid, name, label, mode, f, eta, eta_days, divisor=5000, mn=0.5, mx=30, icon="truck", active=True, note=""):
    return {"courier": cid, "courier_name": name, "label": label, "mode": mode, "icon": icon, "divisor": divisor, "min_weight": mn,
            "max_weight": mx, "eta": eta, "eta_days": eta_days, "markup_pct": 10, "active": active, "note": note, "zones": _zones(f)}


RATES = {
    "currency": "INR",
    "gst_percent": 18,                # GST on courier services (confirm with your CA)
    "fuel_percent": 15,               # fuel surcharge on freight (sample)
    "pickup_fee": 20,                 # flat pickup/handling fee per booking (sample)
    "insurance_percent": 0.6,
    "insurance_min": 25,
    "ewb_threshold": 50000,
    "max_declared_value": 200000,
    "services": {
        # --- ids of the first four are linked from service pages (?svc=...)
        "domestic-express":  _offer("bluedart", "Blue Dart", "Blue Dart Express (Air)", "air", 1.9, "1-4 working days", 3, icon="plane"),
        "surface-cargo":     _offer("bluedart", "Blue Dart", "Blue Dart Surface", "surface", 1.1, "3-8 working days", 6, 4000, 2, 70, "truck"),
        "time-definite":     _offer("bluedart", "Blue Dart", "Blue Dart Time-Definite", "air", 2.5, "Defined delivery time on select routes", 2, icon="clock"),
        "document-courier":  _offer("bluedart", "Blue Dart", "Blue Dart Document", "air", 1.3, "1-4 working days", 3, 5000, 0.5, 2, "document"),
        "delhivery-surface": _offer("delhivery", "Delhivery", "Delhivery Surface", "surface", 0.85, "3-7 working days", 5, 5000, 0.5, 50),
        "delhivery-express": _offer("delhivery", "Delhivery", "Delhivery Express", "air", 1.2, "2-5 working days", 3),
        "xpressbees-surface": _offer("xpressbees", "Xpressbees", "Xpressbees Surface", "surface", 0.8, "3-7 working days", 5, 5000, 0.5, 30),
        "xpressbees-air":    _offer("xpressbees", "Xpressbees", "Xpressbees Air", "air", 1.15, "2-4 working days", 3),
        "dtdc-air":          _offer("dtdc", "DTDC", "DTDC Air", "air", 1.25, "2-5 working days", 3),
        "dtdc-surface":      _offer("dtdc", "DTDC", "DTDC Surface", "surface", 0.9, "3-8 working days", 5, 5000, 0.5, 50),
        "ecom-surface":      _offer("ecom", "Ecom Express", "Ecom Express Surface", "surface", 0.85, "3-7 working days", 5, 5000, 0.5, 25),
        "shadowfax-surface": _offer("shadowfax", "Shadowfax", "Shadowfax Surface", "surface", 0.82, "3-7 working days", 5, 5000, 0.5, 20),
        "ekart-surface":     _offer("ekart", "Ekart", "Ekart Surface", "surface", 0.8, "3-7 working days", 5, 5000, 0.5, 25),
        "amazon-surface":    _offer("amazon", "Amazon Shipping", "Amazon Shipping Surface", "surface", 0.88, "3-7 working days", 5, 5000, 0.5, 25),
        "indiapost-speed":   _offer("indiapost", "India Post (Speed Post)", "Speed Post", "surface", 0.7, "3-10 working days", 6, 5000, 0.05, 35, "document"),
        "gati-surface":      _offer("gati", "Gati", "Gati Surface (heavy)", "surface", 0.65, "4-9 working days", 6, 4000, 5, 500, "pallet"),
    },
}

# Content categories shown in the booking form (drives guidance + restrictions)
CONTENT_TYPES = [
    ("documents", "Documents / papers"),
    ("garments", "Garments / textiles"),
    ("books", "Books / printed matter"),
    ("electronics", "Electronics (without battery)"),
    ("fragile", "Glass / ceramic / fragile"),
    ("cosmetics", "Cosmetics / non-hazardous liquids"),
    ("food", "Dry food / packaged non-perishable"),
    ("medicine", "Medicines / health products (with invoice)"),
    ("jewellery", "Jewellery / valuables (declare full value)"),
    ("spares", "Auto / machine spare parts"),
    ("handicraft", "Handicrafts / art / gifts"),
    ("other", "Other (non-restricted goods)"),
]

PICKUP_SLOTS = ["10:00 AM - 1:00 PM", "1:00 PM - 4:00 PM", "4:00 PM - 7:00 PM"]

# Date shown as "Last updated" on all legal pages. Change it ONLY when you actually change a policy.
LEGAL_UPDATED = "21 December 2026"
