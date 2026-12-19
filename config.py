"""
SHRI SHYAM COURIER - central settings.
Edit ONLY this file (and src/content/*.py for text), then run:   python3 build.py
Everything on the site (header, footer, schema, policies, prices) updates at once.
"""

# ---------------------------------------------------------------- business
BIZ = {
    "name": "Shri Shyam Courier",
    "short": "Shri Shyam",
    "tagline": "Book. Pay. We pick up.",
    "tagline_hi": "भरोसे के साथ, हर पार्सल",
    "phone": "+91 90000 00000",              # TODO: your real number
    "phone_raw": "919000000000",             # digits only, with country code (used for WhatsApp/tel links)
    "email": "hello@example.com",            # TODO
    "address": "Your shop address, Your City, PIN 000000",   # TODO
    "city": "Your City",                     # TODO (used for 'jurisdiction' in Terms)
    "state": "Rajasthan",                    # TODO: state of your GST registration (drives CGST/SGST vs IGST)
    "pin": "000000",
    "gstin": "00XXXXX0000X0XX",              # TODO: your 15-digit GSTIN (first 2 digits = state code)
    "hours": "Mon-Sat, 9:00 AM - 7:00 PM",
    "founded": "",                           # optional, e.g. "2018"
}

# ---------------------------------------------------------------- hosting
# While you use GitHub Pages project URL  ->  SITE_URL = "https://USERNAME.github.io", BASE_PATH = "/REPO-NAME"
# After you buy a domain on Cloudflare    ->  SITE_URL = "https://www.yourdomain.in",  BASE_PATH = ""
SITE_URL = "https://YOUR-GITHUB-USERNAME.github.io"
BASE_PATH = "/shri-shyam-courier"

# ---------------------------------------------------------------- backend (Cloudflare Worker)
# After you deploy worker/ (see SETUP.md) paste its URL here, e.g. "https://ssc-api.yourname.workers.dev"
# Leave empty to run in 'WhatsApp request' mode (no online payment).
API_BASE = ""
RAZORPAY_KEY_ID = ""        # PUBLIC key id only (rzp_test_... / rzp_live_...). Never put the secret here.
TURNSTILE_SITE_KEY = ""     # optional Cloudflare Turnstile (free anti-spam) site key

# ---------------------------------------------------------------- SEO / Search Console
GSC_VERIFICATION = ""       # content value of google-site-verification meta tag (optional)
BING_VERIFICATION = ""
GA4_ID = ""                 # optional, e.g. G-XXXXXXX (if set, a cookie notice is shown)

SOCIAL = {                  # leave "" to hide
    "facebook": "", "instagram": "", "youtube": "", "x": "", "linkedin": "",
}

# ---------------------------------------------------------------- carriers (aggregator list)
CARRIERS = [
    {"id": "bluedart", "name": "Blue Dart", "status": "active",
     "note": "Primary carrier - express, surface, time-definite and international.",
     "track": "https://www.bluedart.com/tracking"},
    {"id": "indiapost", "name": "India Post", "status": "soon",
     "note": "Speed Post - planned for low-cost, remote-area parcels.",
     "track": "https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx"},
    {"id": "others", "name": "More partners", "status": "soon",
     "note": "Other carriers will be added once partner API access is approved.",
     "track": ""},
]

# ---------------------------------------------------------------- rates
# !!! SAMPLE RATES - REPLACE WITH YOUR OWN PARTNER RATE CARD !!!
# Prices in INR (excl. GST). Each zone: [first 500 g, each additional 500 g]
# Zones: city (same 3-digit PIN area) | state (same state) | metro (metro <-> metro)
#        | national (rest of India) | special (NE, J&K, Ladakh, islands, Sikkim)
RATES = {
    "currency": "INR",
    "gst_percent": 18,                # GST on courier services (confirm with your CA)
    "fuel_percent": 15,               # fuel surcharge on freight (sample)
    "pickup_fee": 20,                 # flat pickup/handling fee per booking (sample)
    "insurance_percent": 0.6,         # % of declared value, optional
    "insurance_min": 25,
    "ewb_threshold": 50000,           # e-way bill generally required above this consignment value
    "max_declared_value": 200000,     # online booking cap; above this -> contact us
    "services": {
        "domestic-express": {
            "label": "Domestic Express", "icon": "plane", "divisor": 5000, "min_weight": 0.5, "max_weight": 30,
            "eta": "1-4 working days (route dependent)",
            "zones": {"city": [70, 35], "state": [90, 50], "metro": [110, 65], "national": [140, 85], "special": [200, 130]},
        },
        "surface-cargo": {
            "label": "Surface & Ground", "icon": "truck", "divisor": 4000, "min_weight": 2, "max_weight": 70,
            "eta": "3-8 working days (route dependent)",
            "zones": {"city": [55, 25], "state": [65, 30], "metro": [75, 38], "national": [90, 45], "special": [150, 80]},
        },
        "time-definite": {
            "label": "Time-Definite", "icon": "clock", "divisor": 5000, "min_weight": 0.5, "max_weight": 30,
            "eta": "Defined delivery time on select routes",
            "zones": {"city": [95, 50], "state": [120, 70], "metro": [150, 90], "national": [190, 115], "special": [260, 170]},
        },
        "document-courier": {
            "label": "Document Courier", "icon": "document", "divisor": 5000, "min_weight": 0.5, "max_weight": 2,
            "eta": "1-4 working days (route dependent)",
            "zones": {"city": [45, 25], "state": [60, 35], "metro": [75, 45], "national": [95, 60], "special": [150, 100]},
        },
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

# Pickup slots shown in booking form
PICKUP_SLOTS = ["10:00 AM - 1:00 PM", "1:00 PM - 4:00 PM", "4:00 PM - 7:00 PM"]
