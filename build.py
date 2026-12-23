#!/usr/bin/env python3
"""
build.py - one command builds the WHOLE website into ./dist
    python3 build.py              # build + run audit
    python3 build.py --no-audit   # build only
Edit config.py (business details, rates, hosting) and src/content/*.py (text). Never edit dist/ by hand.
"""
import datetime as dt
import hashlib
import html
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).parent.resolve()
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "src"))

import config as C                                   # noqa: E402
# Courier companies shown to customers until changed in Admin > Courier partners (override with ENABLED_COURIERS in config.py).
C.ENABLED_COURIERS = getattr(C, "ENABLED_COURIERS", ["delhivery", "bluedart"])
C.RATES["couriers_on"] = C.ENABLED_COURIERS
from icons import (icon, SLUG_ICONS, logo_svg, favicon_svg, maskable_svg, og_svg, hero_scene)  # noqa: E402
from content.services import SERVICES                # noqa: E402
from content.faqs import FAQS                        # noqa: E402
from content.guides_a import GUIDES_A                # noqa: E402
from content.guides_b import GUIDES_B                # noqa: E402
from content.policies_a import POLICIES_A            # noqa: E402
from content.policies_b import POLICIES_B            # noqa: E402
from content.services_extra import SERVICES_EXTRA   # noqa: E402
from content.guides_c import GUIDES_C                # noqa: E402
from content.policies_c import POLICIES_C            # noqa: E402
from content.policies_d import POLICIES_D            # noqa: E402
from content.guides_d import GUIDES_D                # noqa: E402

DIST = ROOT / "dist"
TODAY = dt.date.today()
UPDATED = C.LEGAL_UPDATED          # fixed date from config.py - changes only when you edit policies
LASTMOD_FILE = ROOT / "lastmod.json"
try:
    LASTMOD = json.loads(LASTMOD_FILE.read_text())
except Exception:
    LASTMOD = {}


def file_ver(p):
    return hashlib.md5((ROOT / "src" / "assets" / p).read_bytes()).hexdigest()[:8]
B = C.BIZ
BASE = C.BASE_PATH.rstrip("/")
SITE = C.SITE_URL.rstrip("/") + BASE
BOOKABLE = set(C.RATES["services"].keys())
GUIDES = sorted(GUIDES_A + GUIDES_B + GUIDES_C + GUIDES_D, key=lambda g: g["date"], reverse=True)
POLICIES = POLICIES_A + POLICIES_B + POLICIES_C + POLICIES_D
POLICY_ORDER = ["terms-and-conditions", "privacy-policy", "refund-and-cancellation-policy", "shipping-and-delivery-policy",
                "courier-partners-and-local-pickup-policy", "payment-policy", "tax-charges-and-gst-disclaimer", "prohibited-and-restricted-items", "item-wise-shipping-policy", "freight-cargo-and-sea-shipping-policy",
                "liability-claims-and-insurance-policy", "grievance-redressal", "cookie-policy", "disclaimer"]
POLICIES.sort(key=lambda p: POLICY_ORDER.index(p["slug"]) if p["slug"] in POLICY_ORDER else 99)
MODE_OF = {"domestic-express": "Air", "time-definite": "Air", "document-courier": "Air", "international-express": "Air",
           "surface-cargo": "Road", "heavy-cargo-apex": "Road", "ecommerce-cod-reverse": "Business", "corporate-bulk": "Business"}
for _s in SERVICES_EXTRA:
    MODE_OF[_s["slug"]] = _s["mode"]
SERVICES = SERVICES + SERVICES_EXTRA
FEATURED = ["domestic-express", "surface-cargo", "dart-apex", "sea-freight-by-ship", "time-definite", "document-courier", "international-express", "ecommerce-cod-reverse"]
TONES = ["tone-1", "tone-2", "tone-3", "tone-4", "tone-5"]
PAGES = []   # (path, lastmod, priority)


# ------------------------------------------------------------------ helpers
def tok(s):
    for k, v in {"{{BIZ}}": B["name"], "{{PHONE}}": B["phone"], "{{EMAIL}}": B["email"], "{{ADDRESS}}": B["address"],
                 "{{CITY}}": B["city"], "{{GSTIN}}": B["gstin"], "{{UPDATED}}": UPDATED, "{{STATE}}": B["state"], "{{LEGAL}}": B["legal"], "{{GRIEVANCE}}": B["grievance_officer"], "{{GRIEVANCE_EMAIL}}": B["grievance_email"], "{{PHONE2}}": B["phone2"]}.items():
        s = s.replace(k, v)
    return s


def esc(s):
    return html.escape(str(s), quote=True)


def slugify(t):
    return re.sub(r"[^a-z0-9]+", "-", re.sub(r"<[^>]+>", "", t).lower()).strip("-")


def pretty_date(iso):
    d = dt.date.fromisoformat(iso)
    return f"{d.day} {d.strftime('%B %Y')}"


def fixbase(h):
    if not BASE:
        return h
    return re.sub(r'(href|src|action)="/(?!/)', lambda m: f'{m.group(1)}="{BASE}/', h)


def write(rel, text):
    p = DIST / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8")


def ic_box(name, tone=0):
    return f'<div class="ico">{icon(name)}</div>'


def add_ids(body):
    seen = {}

    def rep(m):
        base = slugify(m.group(2)) or "section"
        seen[base] = seen.get(base, 0) + 1
        sid = base if seen[base] == 1 else f"{base}-{seen[base]}"
        return f'<h2 id="{sid}"{m.group(1)}>{m.group(2)}</h2>'
    return re.sub(r"<h2([^>]*)>(.*?)</h2>", rep, body, flags=re.S)


def toc_html(body):
    items = re.findall(r'<h2 id="([^"]+)"[^>]*>(.*?)</h2>', body, flags=re.S)
    if len(items) < 2:
        return ""
    li = "".join(f'<li><a href="#{i}">{re.sub("<[^>]+>", "", t)}</a></li>' for i, t in items)
    return f'<div class="box"><h4>On this page</h4><ul class="toc">{li}</ul></div>'


def crumbs(trail):
    """trail = [(name, path_or_None)]"""
    out = ['<a href="/">Home</a>']
    for n, p in trail:
        out.append(f'<span aria-hidden="true">/</span>' + (f'<a href="{p}">{esc(n)}</a>' if p else f"<span>{esc(n)}</span>"))
    return f'<nav class="crumbs" aria-label="Breadcrumb">{"".join(out)}</nav>'


def crumbs_ld(trail, path):
    items = [{"@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/"}]
    for i, (n, p) in enumerate(trail, 2):
        items.append({"@type": "ListItem", "position": i, "name": n, "item": SITE + (p or path)})
    return {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": items}


def ld(obj):
    return f'<script type="application/ld+json">{json.dumps(obj, ensure_ascii=False)}</script>'


def wa_link(text=""):
    return f'https://wa.me/{B["phone_raw"]}' + (f"?text={html.escape(text)}" if text else "")


# ------------------------------------------------------------------ layout pieces
NAV = [("Services", "/services/"), ("Couriers", "/couriers/"), ("Compare Rates", "/calculator/"), ("Track", "/track/"),
       ("Guides", "/guides/"), ("Partner", "/partner/"), ("Contact", "/contact/")]


def header(path):
    links = "".join(f'<a href="{u}"{" aria-current=page" if path.startswith(u) else ""}>{n}</a>' for n, u in NAV)
    return f'''<div class="topbar"><div class="wrap"><div class="grp"><span class="pill-live"><i></i> Compare couriers &middot; Pickup from your door</span></div>
<div class="grp l2"><a href="tel:+{B["phone_raw"]}">{icon("phone")} {esc(B["phone"])}</a><a href="mailto:{esc(B["email"])}">{icon("mail")} {esc(B["email"])}</a><span>{esc(B["hours"])}</span></div></div></div>
<header class="site"><div class="wrap"><a class="brand" href="/" aria-label="{esc(B["name"])} home">{logo_svg()}<span><b>{esc(B["name"])}</b><small>Compare couriers &middot; {esc(B["tagline_hi"])}</small></span></a>
<button class="navbtn" type="button" aria-label="Menu" aria-expanded="false" aria-controls="mainnav">{icon("menu")}</button>
<nav class="main" id="mainnav" aria-label="Main">{links}<span class="authslot" id="authslot"></span><a class="cta" href="/book/">Book Now</a></nav></div></header>'''


def footer():
    sv = "".join(f'<li><a href="/services/{s["slug"]}/">{esc(s["title"])}</a></li>' for s in SERVICES if s["slug"] in FEATURED) + '<li><a href="/services/"><b>All services &rarr;</b></a></li>'
    pl = "".join(f'<li><a href="/policies/{p["slug"]}/">{esc(p["title"])}</a></li>' for p in POLICIES)
    soc = "".join(f'<a href="{esc(u)}" rel="noopener nofollow" target="_blank">{n.title()}</a>' for n, u in C.SOCIAL.items() if u)
    soc = f'<div class="social">{soc}</div>' if soc else ""
    return f'''<footer class="site"><div class="road" aria-hidden="true"><div class="roadtruck">{icon("truck")}</div></div>
<div class="wrap"><div class="fgrid"><div><a class="brand" href="/">{logo_svg(gid="lgf")}<span><b>{esc(B["name"])}</b><small>{esc(B["tagline"])}</small></span></a>
<p style="margin-top:14px">Compare courier options in one place. Book online, pay securely and a local pickup partner collects from your doorstep - by air, road and sea.</p><p style="font-size:.88rem;color:#a9abd6">{esc(B["name"])} is operated by <b>{esc(B["legal"])}</b>.</p>
<ul class="contact"><li>{icon("pin")}<span>{esc(B["address"])}</span></li><li>{icon("phone")}<a href="tel:+{B["phone_raw"]}">{esc(B["phone"])}</a> &middot; <a href="tel:+{B["phone2_raw"]}">{esc(B["phone2"])}</a></li><li>{icon("mail")}<a href="mailto:{esc(B["email"])}">{esc(B["email"])}</a></li><li>{icon("clock-small") if False else icon("clock")}<span>{esc(B["hours"])}</span></li></ul>{soc}</div>
<div><h4>Services</h4><ul>{sv}</ul></div>
<div><h4>Quick links</h4><ul><li><a href="/book/">Book a courier</a></li><li><a href="/couriers/">Courier companies</a></li><li><a href="/partner/">Become a pickup partner</a></li><li><a href="/calculator/">Rate &amp; GST calculator</a></li><li><a href="/track/">Track shipment</a></li><li><a href="/e-way-bill/">E-way bill help</a></li><li><a href="/guides/">Guides</a></li><li><a href="/faq/">FAQs</a></li><li><a href="/about/">About us</a></li><li><a href="/contact/">Contact</a></li><li><a href="/sitemap/">Sitemap</a></li></ul></div>
<div><h4>Policies</h4><ul>{pl}</ul></div></div>
<div class="fdisc"><p><b>Disclaimer:</b> {esc(B["name"])} (operated by {esc(B["legal"])}) is an independent courier booking platform. It is not owned by, and is not an agent of, Blue Dart, Delhivery, Xpressbees, DTDC or any other carrier named on this site. Carrier names and marks belong to their respective owners and are used only to describe the carrier whose service you choose. Prices shown are indicative and final charges follow the tax invoice. Read our <a href="/policies/disclaimer/">Disclaimer</a> and <a href="/policies/terms-and-conditions/">Terms</a>.</p>
<p>Operated by {esc(B["legal"])} &middot; GSTIN: {esc(B["gstin"])} &middot; Consumer helpline: 1915 &middot; <a href="/policies/grievance-redressal/">Grievance redressal</a></p></div>
<div class="fbot"><span>&copy; {TODAY.year} {esc(B["name"])}. All rights reserved.</span><span>Made with care in India</span></div></div></footer>'''


def taskbar(path):
    def a(u, ic_, label, mid=False, cur=None):
        c = ' aria-current="page"' if (cur if cur is not None else path == u) else ""
        return f'<a href="{u}"{c}{" class=mid" if mid else ""}>{icon(ic_)}<span>{label}</span></a>'
    return (f'<nav class="taskbar" aria-label="Quick actions">{a("/", "home", "Home")}{a("/calculator/", "calc", "Rates", cur=path.startswith("/calculator"))}'
            f'{a("/book/", "box", "Book", True, path.startswith("/book"))}{a("/track/", "track", "Track", cur=path.startswith("/track"))}'
            f'<a href="tel:+{B["phone_raw"]}">{icon("phone")}<span>Call</span></a></nav>')


def sscconf():
    track = next(c["track"] for c in C.COURIERS if c["id"] == "bluedart")
    cfg = {"base": BASE, "api": C.API_BASE.rstrip("/"), "apiOn": bool(C.BACKEND_ENABLED or C.API_BASE), "gid": C.GOOGLE_CLIENT_ID, "rzp": C.RAZORPAY_KEY_ID, "biz": B["name"], "phone": B["phone"],
           "wa": B["phone_raw"], "supplierState": B["state"], "trackUrl": track, "ga4": C.GA4_ID, "phone2": B["phone2"], "slots": C.PICKUP_SLOTS,
           "carriers": {c["id"]: {"n": c["name"], "t": c["track"]} for c in C.COURIERS}}
    return f"<script>window.SSC={json.dumps(cfg)}</script>"


def has_placeholders():
    return ("example.com" in B["email"] or B["phone"].startswith("+91 90000") or "Your" in B["address"] or B["gstin"].startswith("00"))


def org_ld():
    sameas = [u for u in C.SOCIAL.values() if u]
    d = {"@context": "https://schema.org", "@type": "LocalBusiness", "@id": SITE + "/#org", "name": B["name"], "legalName": B["legal"], "url": SITE + "/",
         "logo": SITE + "/assets/icons/icon-512.png", "image": SITE + "/assets/icons/og-default.png",
         "description": "Online courier booking platform: compare available courier options, pay online and get doorstep pickup by a local partner. GST invoices.",
         "areaServed": {"@type": "Country", "name": "India"}}
    if sameas:
        d["sameAs"] = sameas
    if not has_placeholders():   # never publish made-up contact details to Google
        d.update({"telephone": [B["phone"], B["phone2"]], "email": B["email"], "openingHours": B["hours_schema"],
                  "address": {"@type": "PostalAddress", "streetAddress": B["address"], "addressLocality": B["city"], "addressRegion": B["state"], "postalCode": B["pin"], "addressCountry": "IN"}})
    return d


def site_ld():
    return {"@context": "https://schema.org", "@type": "WebSite", "@id": SITE + "/#site", "url": SITE + "/", "name": B["name"], "inLanguage": "en-IN"}


def layout(path, title, desc, body, *, schema=None, og=None, robots="index,follow", suffix=True, noindex=False):
    full_title = f"{title} | {B['name']}" if suffix and len(title) + len(B["name"]) + 3 <= 66 else title
    canon = SITE + (path if path != "/404.html" else "/")
    ver = ""
    if C.GSC_VERIFICATION:
        ver += f'<meta name="google-site-verification" content="{esc(C.GSC_VERIFICATION)}">'
    if C.BING_VERIFICATION:
        ver += f'<meta name="msvalidate.01" content="{esc(C.BING_VERIFICATION)}">'
    ts = '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' if C.TURNSTILE_SITE_KEY else ""
    ogimg = SITE + "/assets/icons/og-default.png"
    schemas = ld(org_ld()) + ld(site_ld()) + "".join(ld(s) for s in (schema or []))
    doc = f'''<!doctype html>
<html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(full_title)}</title><meta name="description" content="{esc(desc)}">
<meta name="robots" content="{"noindex,follow" if noindex else robots}"><link rel="canonical" href="{canon}"><link rel="alternate" hreflang="en-IN" href="{canon}"><link rel="alternate" hreflang="x-default" href="{canon}">
<script>document.documentElement.className="js";setTimeout(function(){{if(!document.documentElement.getAttribute("data-ready"))document.documentElement.className+=" rv-all"}},2500)</script><meta name="theme-color" content="#6c4dff"><meta name="application-name" content="{esc(B["name"])}">
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/assets/icons/favicon.svg" type="image/svg+xml"><link rel="icon" href="/assets/icons/icon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/assets/icons/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest">
<meta property="og:type" content="website"><meta property="og:site_name" content="{esc(B["name"])}"><meta property="og:title" content="{esc(full_title)}">
<meta property="og:description" content="{esc(desc)}"><meta property="og:url" content="{canon}"><meta property="og:image" content="{ogimg}"><meta property="og:locale" content="en_IN">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="{esc(full_title)}"><meta name="twitter:description" content="{esc(desc)}"><meta name="twitter:image" content="{ogimg}">
{ver}<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" media="print" onload="this.media='all'"><noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"></noscript>
<link rel="stylesheet" href="/assets/style.css?v={file_ver("style.css")}">{schemas}{sscconf()}{ts}</head>
<body><a class="skip" href="#main">Skip to content</a><div class="bg-anim" aria-hidden="true"><i class="blob b1"></i><i class="blob b2"></i><i class="blob b3"></i></div>
{header(path)}<main id="main">{body}</main>{footer()}{taskbar(path)}
<a class="wa-float" href="{wa_link("Hello, I want to book a courier.")}" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">{icon("whatsapp")}</a>
<script type="module" src="/assets/app.js?v={file_ver("app.js")}"></script></body></html>'''
    doc = tok(doc)
    if path != "/404.html" and not noindex:
        h = hashlib.md5(re.sub(r"\?v=\w+", "", doc).encode()).hexdigest()
        old = LASTMOD.get(path)
        if not old or old["hash"] != h:
            LASTMOD[path] = old = {"hash": h, "date": TODAY.isoformat()}
        PAGES.append((path, old["date"], "1.0" if path == "/" else "0.8"))
    write(path.lstrip("/") if path.endswith(".html") else path.lstrip("/") + "index.html", fixbase(doc))


def pagehead(trail, h1, lead, ic, meta=""):
    return f'''<section class="pagehead"><div class="wrap"><div>{crumbs(trail)}<h1>{h1}</h1><p class="lead">{lead}</p>{meta}</div>
<div class="ph-ic tone-{(hash(ic) % 5) + 1}">{icon(ic)}</div></div></section>'''


def cta_box(title="Ready to ship?", text="Get an instant price with GST and book your pickup in a few minutes.", href="/book/", label="Book now"):
    return f'<div class="box cta"><h4>{title}</h4><p style="margin:0 0 14px;font-size:.93rem">{text}</p><a class="btn" href="{href}">{label}</a></div>'


def faq_items(faqs, schema_only=False):
    return "".join(f'<details class="q"><summary>{esc(tok(f["q"]))}</summary><p>{esc(tok(f["a"]))}</p></details>' for f in faqs)


def faq_ld(faqs):
    return {"@context": "https://schema.org", "@type": "FAQPage",
            "mainEntity": [{"@type": "Question", "name": tok(f["q"]), "acceptedAnswer": {"@type": "Answer", "text": tok(f["a"])}} for f in faqs]}


def svc_card(s, i):
    return (f'<a class="card rv {TONES[i % 5]}" href="/services/{s["slug"]}/"><span class="badge">{esc(s["badge"])}</span><div class="ico">{icon(SLUG_ICONS.get(s["slug"], s["icon"]))}</div>'
            f'<h3>{esc(s["title"])}</h3><p>{esc(tok(s["short"]))}</p><span class="more">Explore {icon("arrow", "arr")}</span></a>').replace('<svg class="ic ic-arrow arr"', '<svg style="width:18px;height:18px" class="ic ic-arrow arr"')


def guide_card(g, i):
    return (f'<a class="card rv {TONES[(i + 1) % 5]}" href="/guides/{g["slug"]}/"><div class="ico">{icon(SLUG_ICONS.get(g["slug"], "box"))}</div>'
            f'<h3>{esc(g["title"])}</h3><p>{esc(tok(g["description"]))}</p><span class="more">{esc(g["category"])} &middot; {g["read_min"]} min read</span></a>')


def policy_card(p, i):
    return (f'<a class="card rv {TONES[i % 5]}" href="/policies/{p["slug"]}/"><div class="ico">{icon(SLUG_ICONS.get(p["slug"], "document"))}</div>'
            f'<h3>{esc(p["title"])}</h3><p>{esc(tok(p["description"]))}</p><span class="more">Read policy</span></a>')


# ------------------------------------------------------------------ pages
def mode_cards():
    items = [("air", "plane", "By Air", "Domestic Priority, time-definite, Dart Apex, air cargo and international express - when speed matters.", "/services/#air"),
             ("road", "road", "By Road", "Surface parcels, pallets and truckload movement - the economical way for heavy and bulky goods.", "/services/#road"),
             ("sea", "ship", "By Ship", "Sea freight (FCL/LCL) to world ports - best for large, non-urgent export and import cargo.", "/services/#sea")]
    return '<div class="modes">' + "".join(f'<a class="mode {c} rv" href="{u}">{icon(ic)}<div><h3>{t}</h3><p>{d}</p></div></a>' for c, ic, t, d, u in items) + "</div>"


def page_home():
    svc = "".join(svc_card(s, i) for i, s in enumerate([x for f in FEATURED for x in SERVICES if x["slug"] == f]))
    steps = [("form", "Enter details, compare", "Enter PIN codes and weight. See prices with GST from every available courier, side by side - cheapest and fastest are tagged."),
             ("card", "Pay online", "Pay securely through the payment gateway. Your pickup is created only after the payment succeeds."),
             ("pickup", "Local partner collects", "Your booking goes instantly to the pickup partner serving your PIN code, who collects the parcel in your slot."),
             ("home", "Track by message", "You get e-mail and WhatsApp updates and a tracking page, until the chosen carrier delivers.")]
    st = "".join(f'<div class="step rv {TONES[i]}">{icon(ic)}<h3>{h}</h3><p>{p}</p></div>' for i, (ic, h, p) in enumerate(steps))
    why = [("shield", "Compare before you pay", "See every courier's price with GST side by side. Every quote shows freight, fuel surcharge, pickup fee and the exact CGST/SGST or IGST split."),
           ("rupee", "Pay first, no surprises", "Online payment before pickup keeps bookings genuine and gives you an instant invoice trail."),
           ("pin", "Local pickup, all over India", "A pickup partner near the sender collects the parcel, so you never queue at a branch."),
           ("headset", "Real people to help", "Call or WhatsApp us for weight disputes, damaged shipments, bulk contracts or special items.")]
    wh = "".join(f'<div class="card rv {TONES[i + 1]}"><div class="ico">{icon(ic)}</div><h3>{h}</h3><p>{p}</p></div>' for i, (ic, h, p) in enumerate(why))
    car = "".join(f'<div class="carrier rv"><b>{esc(c["name"])}{soon_tag(c)}</b><small>{esc(c["kind"])}</small></div>' for c in C.COURIERS)
    guides = "".join(guide_card(g, i) for i, g in enumerate(GUIDES[:3]))
    faqs = faq_items(FAQS[:6])
    chips = "".join(f'<li>{icon(i)}{t}</li>' for i, t in [("bolt", "Instant price"), ("shield", "GST-ready invoice"), ("pin", "Doorstep pickup"), ("globe", "India &amp; abroad")])
    body = f'''<section class="hero"><div class="wrap"><div><span class="eyebrow">{icon("bolt")} Compare courier options in one place</span>
<h1>Compare couriers. Book once. <span class="grad-text">We pick up at your door.</span></h1><p class="hi">{esc(B["tagline_hi"])}</p>
<p class="lead">{esc(B["name"])} lets you compare the courier options available on your route, pick the best price or speed, pay online and get a doorstep pickup from a local partner near you - for documents, parcels, e-commerce orders and cargo, across India.</p>
<div class="hero-cta"><a class="btn primary" href="/book/">{icon("box")} Book a courier</a><a class="btn ghost" href="/calculator/">{icon("calc")} Check price</a></div>
<ul class="chips">{chips}</ul>
<form class="quick" id="quick" novalidate><h3>{icon("calc")} Compare prices</h3><div class="qgrid">
<div class="f"><label for="q1">From PIN</label><input id="q1" name="fromPin" inputmode="numeric" maxlength="6" placeholder="302001" autocomplete="postal-code"></div>
<div class="f"><label for="q2">To PIN</label><input id="q2" name="toPin" inputmode="numeric" maxlength="6" placeholder="400001"></div>
<div class="f"><label for="q3">Weight (kg)</label><input id="q3" name="weight" inputmode="decimal" placeholder="1.5"></div>
<button class="btn primary sm" type="submit">Compare</button></div>
<div class="qresult" id="qres" aria-live="polite"></div></form></div>
<div class="scene-box">{hero_scene()}</div></div></section>

<section class="s"><div class="wrap"><div class="sh"><span class="kicker">Choose your route</span><h2>By air, by road or by ship</h2>
<p>Whatever the size, speed or destination, we book the right mode for you - and tell you honestly when another mode is cheaper.</p></div>{mode_cards()}</section>

<section class="s alt"><div class="wrap"><div class="sh"><span class="kicker">What we send</span><h2>Every kind of courier, one simple place</h2>
<p>From a single document to heavy cargo and cross-border parcels, pick the service that fits your deadline and your budget. Each service page explains how it works, what you can send and what to check first.</p></div>
<div class="grid g4">{svc}</div><p style="text-align:center;margin-top:30px"><a class="btn ghost" href="/services/">See all {len(SERVICES)} services</a></p></div></section>

<section class="s"><div class="wrap"><div class="sh"><span class="kicker">How it works</span><h2>From booking to doorstep in four easy steps</h2>
<p>No phone tag and no guesswork. Here is exactly what happens after you open the booking form.</p></div><div class="steps">{st}</div>
<p style="text-align:center;margin-top:34px"><a class="btn primary" href="/book/">Start booking {icon("arrow", "arr")}</a></p></div></section>

<section class="s alt"><div class="wrap"><div class="sh"><span class="kicker">Why {esc(B["short"])}</span><h2>Built to feel like an app, backed by real people</h2>
<p>We combined the reach of a national carrier with the personal service of a local courier shop. You get transparent charges, careful handling and someone who answers the phone.</p></div>
<div class="grid g4">{wh}</div></div></section>

<section class="s"><div class="wrap"><div class="sh"><span class="kicker">Courier companies</span><h2>One booking desk, every major Indian courier</h2>
<p>Pick any carrier on the booking page - we show only the options that can serve your route and parcel weight, with the final price including GST.</p></div><div class="carriers">{car}</div><p style="text-align:center;margin-top:26px"><a class="btn ghost" href="/couriers/">About our courier partners</a></p></div></section>
<section class="s"><div class="wrap"><div class="band rv"><div><h2>Own a courier shop or pickup service? Join as a local partner</h2><p>We route every booking to the local pickup partner for the sender&rsquo;s PIN code. Apply in two minutes and start receiving pickups.</p></div><a class="btn" href="/partner/">Become a partner</a></div></div></section>

<section class="s alt"><div class="wrap"><div class="band rv"><div><h2>Sending goods worth more than Rs 50,000?</h2><p>You will usually need a GST e-way bill. Generate it free on the official portal, then enter the 12-digit number while booking. Our step-by-step guide shows how.</p></div><a class="btn" href="/e-way-bill/">E-way bill help</a></div></div></section>

<section class="s"><div class="wrap"><div class="sh"><span class="kicker">Learn &amp; save</span><h2>Practical courier guides</h2><p>Plain-English advice on packing, charges, paperwork and claims, written for senders in India.</p></div>
<div class="grid g3">{guides}</div><p style="text-align:center;margin-top:30px"><a class="btn ghost" href="/guides/">All guides</a></p></div></section>

<section class="s alt"><div class="wrap"><div class="sh"><span class="kicker">FAQ</span><h2>Quick answers before you book</h2></div><div class="faq">{faqs}</div>
<p style="text-align:center;margin-top:28px"><a class="btn ghost" href="/faq/">See all FAQs</a></p></div></section>
<section class="s"><div class="wrap"><div class="band rv"><div><h2>Your next parcel is a two-minute booking away</h2><p>Check the price, pay online and we will be at your door in the slot you choose.</p></div><a class="btn" href="/book/">Book a courier</a></div></div></section>'''
    layout("/", "Compare Courier Prices & Book Online - All India",
           f"Compare courier prices across India. Book online with {B['name']}, pay securely and get doorstep pickup from a local partner.",
           body, schema=[faq_ld(FAQS[:6])], suffix=True)


BD_RANGE = [
    ("Domestic Priority", "Time-critical domestic express with tracking.", "Domestic Express"),
    ("Domestic Priority 1030 / 1200", "Time-definite delivery by 10:30 or 12:00 on the next possible business day, select PIN codes.", "Time-Definite Delivery"),
    ("Critical Express", "Day-definite express for critical items such as passports, tenders and property papers (under 32 kg per package).", "Document Courier"),
    ("Air Express Package", "The carrier's air express parcel service.", "Domestic Express"),
    ("Dart Apex / Apex 1200", "Day-definite air delivery for commercial shipments of 10 kg and above; Apex 1200 delivers by 12:00 on select PIN codes.", "Dart Apex"),
    ("Surface / eCom Lite Surface", "Economical road and rail movement, including a surface option for e-commerce parcels.", "Surface &amp; Ground, E-commerce"),
    ("Express Pallet", "Pallet-based movement for heavier consignments.", "Road Freight &amp; Pallets"),
    ("Airport to Airport, Charters, Interline", "Special air cargo options for urgent, large or high-value freight.", "Air Cargo &amp; Charters"),
    ("Temperature Controlled Logistics", "Cold-chain movement for pharma, samples and perishables.", "Temperature-Controlled"),
    ("International Services", "Express documents and parcels to destinations worldwide.", "International Express"),
]


def page_services_index():
    groups = [("air", "plane", "By Air", "Fast door-to-door and cargo options for urgent shipments.", "Air"),
              ("road", "road", "By Road", "Economical surface, pallet and truckload movement.", "Road"),
              ("sea", "ship", "By Ship (Sea Freight)", "Container and cargo shipping to world ports, arranged through partner forwarders.", "Sea"),
              ("business", "building", "Specialised &amp; Business", "Cold chain, e-commerce, reverse pickup and corporate contracts.", None)]
    sec = ""
    n = 0
    for gid, ic, title, sub, mode in groups:
        items = [x for x in SERVICES if (MODE_OF.get(x["slug"]) == mode if mode else MODE_OF.get(x["slug"]) in ("Business", "Specialised"))]
        cards = "".join(svc_card(x, n + i) for i, x in enumerate(items)); n += len(items)
        sec += f'<div class="modehead" id="{gid}">{icon(ic)}<div><h2>{title}</h2><p style="margin:0;color:var(--muted)">{sub}</p></div></div><div class="grid g4">{cards}</div>'
    rows = "".join(f"<tr><td><strong>{a}</strong></td><td>{b}</td><td>{c}</td></tr>" for a, b, c in BD_RANGE)
    body = pagehead([("Services", None)], "Courier services - by air, road &amp; sea", "Domestic and international, documents to heavy cargo, parcels to containers. Choose the mode that matches your deadline and budget.", "truck") + \
        f'''<section class="s"><div class="wrap">{sec}
<div class="prose rv" style="margin-top:50px"><h2>Blue Dart services you can book through us</h2><p>Blue Dart is one of the carriers you can choose on our <a href="/couriers/">courier comparison</a>. The services below are Blue Dart products, depending on the route, PIN codes and your shipment. Names and availability are set by the carrier and can change, so we confirm the exact service when you book or request a quote.</p>
<div class="cmpwrap"><table class="cmp"><thead><tr><th>Carrier service</th><th>What it is</th><th>Our page</th></tr></thead><tbody>{rows}</tbody></table></div>
<h2>How to choose the right service</h2><p>Start with the deadline. If the parcel must arrive fast, pick Domestic Express, Time-Definite or Dart Apex. If cost matters more than speed and the shipment is heavy, road or pallet movement is usually smarter, and for large export or import cargo that is not urgent, sea freight is often the most economical option. Documents have their own service because they are light and often time-critical. Our guide <a href="/guides/air-vs-road-vs-sea-which-courier-mode-to-choose/">air vs road vs sea</a> compares the three modes side by side.</p>
<p>Whatever you choose, declare the contents honestly, pack for a long journey, give a complete address with the correct PIN code and keep the invoice with the parcel. Read the <a href="/policies/prohibited-and-restricted-items/">prohibited items policy</a>, the <a href="/policies/item-wise-shipping-policy/">item-wise shipping policy</a> and the <a href="/policies/freight-cargo-and-sea-shipping-policy/">freight and sea shipping policy</a> before you pack.</p>
<p>Online booking is available for standard domestic parcels. Cargo, sea freight, international, cold-chain, e-commerce and corporate shipments are quoted individually because weight, dimensions, customs paperwork and volumes change the price - <a href="/contact/">contact us</a> and we will reply with a quote. Use the <a href="/calculator/">comparison calculator</a> for instant prices with GST from every courier on the online services.</p></div></div></section>'''
    layout("/services/", "Courier Services - By Air, Road &amp; Sea".replace("&amp;", "&"),
           f"Explore {B['name']} services: courier by air, road and ship - Domestic Priority, Dart Apex, surface, pallets, sea freight, cold chain, international and e-commerce.", body)


def page_service(s, i):
    slug = s["slug"]
    book = f'/book/?svc={slug}' if slug in BOOKABLE else f'/contact/?service={slug}'
    label = "Book online" if slug in BOOKABLE else "Request a quote"
    ideal = "".join(f"<li>{esc(tok(x))}</li>" for x in s["ideal"])
    feat = "".join(f"<li>{esc(tok(x))}</li>" for x in s["features"])
    body_html = add_ids(tok(s["body"])) + f'<h2 id="at-a-glance">At a glance</h2><h3>Best suited for</h3><ul>{ideal}</ul><h3>What you get</h3><ul>{feat}</ul>'
    others = "".join(f'<a href="/services/{o["slug"]}/">{icon(SLUG_ICONS.get(o["slug"], o["icon"]))}<span>{esc(o["title"])}</span></a>' for o in [x for x in SERVICES if x["slug"] != slug][:5])
    side = f'<aside class="side">{cta_box("Book this service" if slug in BOOKABLE else "Need a quote?", "Instant price with GST." if slug in BOOKABLE else "Tell us what you are sending and we will reply with a quote.", book, label)}{toc_html(body_html)}<div class="box"><h4>Other services</h4><div class="related">{others}</div></div></aside>'
    body = pagehead([("Services", "/services/"), (s["title"], None)], esc(s["title"]), esc(tok(s["short"])), SLUG_ICONS.get(slug, s["icon"])) + \
        f'<div class="wrap"><div class="layout"><article class="prose">{body_html}</article>{side}</div></div>'
    svc_ld = {"@context": "https://schema.org", "@type": "Service", "name": s["title"], "description": tok(s["short"]), "provider": {"@id": SITE + "/#org"}, "areaServed": "IN", "serviceType": "Courier service"}
    layout(f"/services/{slug}/", f'{s["title"]}', tok(s["short"]) + f" Book with {B['name']}.",
           body, schema=[svc_ld, crumbs_ld([("Services", "/services/"), (s["title"], f"/services/{slug}/")], "")])


def page_guides_index():
    cards = "".join(guide_card(g, i) for i, g in enumerate(GUIDES))
    body = pagehead([("Guides", None)], "Courier guides &amp; how-tos", "Packing, e-way bills, volumetric weight, prohibited items, claims and international shipping - explained in plain language.", "checklist") + \
        f'<section class="s"><div class="wrap"><div class="grid g3">{cards}</div></div></section>'
    layout("/guides/", "Courier Guides - Packing, E-Way Bill, Charges", f"Free, practical courier guides from {B['name']}: how to pack, calculate charges, handle e-way bills, ship abroad and file claims.", body)


def page_guide(g, i):
    slug = g["slug"]
    body_html = add_ids(tok(g["body"]))
    related = [x for x in GUIDES if x["slug"] != slug][:4]
    rel = "".join(f'<a href="/guides/{x["slug"]}/">{icon(SLUG_ICONS.get(x["slug"], "box"))}<span>{esc(x["title"])}</span></a>' for x in related)
    meta = f'<div class="meta"><span>{icon("clock-small") if False else ""}<b>{esc(g["category"])}</b></span><span>Updated {pretty_date(g["date"])}</span><span>{g["read_min"]} min read</span><span>By the {esc(B["name"])} team</span></div>'
    side = f'<aside class="side">{toc_html(body_html)}{cta_box()}<div class="box"><h4>More guides</h4><div class="related">{rel}</div></div></aside>'
    body = pagehead([("Guides", "/guides/"), (g["title"], None)], esc(g["title"]), esc(tok(g["description"])), SLUG_ICONS.get(slug, "box"), meta) + \
        f'<div class="wrap"><div class="layout"><article class="prose">{body_html}</article>{side}</div></div>'
    art = {"@context": "https://schema.org", "@type": "Article", "headline": g["title"], "description": tok(g["description"]), "datePublished": g["date"], "dateModified": g["date"],
           "author": {"@type": "Organization", "name": B["name"]}, "publisher": {"@id": SITE + "/#org"}, "mainEntityOfPage": SITE + f"/guides/{slug}/",
           "image": SITE + "/assets/icons/og-default.png", "inLanguage": "en-IN"}
    layout(f"/guides/{slug}/", g["title"], tok(g["description"]), body, schema=[art, crumbs_ld([("Guides", "/guides/"), (g["title"], f"/guides/{slug}/")], "")])


def page_policies_index():
    cards = "".join(policy_card(p, i) for i, p in enumerate(POLICIES))
    body = pagehead([("Policies", None)], "Policies &amp; legal information", "Terms, privacy, refunds, shipping, taxes, prohibited items and claims - everything you should know before you ship.", "shield") + \
        f'<section class="s"><div class="wrap"><div class="grid g3">{cards}</div></div></section>'
    layout("/policies/", "Policies - Terms, Privacy, Refunds &amp; Shipping".replace("&amp;", "&"), f"All {B['name']} policies in one place: terms, privacy, refund, shipping, payment, GST, prohibited items, liability and grievance redressal.", body)


def page_policy(p, i):
    slug = p["slug"]
    body_html = add_ids(tok(p["body"]))
    others = "".join(f'<a href="/policies/{x["slug"]}/">{icon(SLUG_ICONS.get(x["slug"], "document"))}<span>{esc(x["title"])}</span></a>' for x in POLICIES if x["slug"] != slug)
    side = f'<aside class="side">{toc_html(body_html)}<div class="box"><h4>Other policies</h4><div class="related">{others}</div></div>{cta_box("Questions?", "Talk to a real person before you ship.", "/contact/", "Contact us")}</aside>'
    meta = f'<div class="meta"><span>Last updated: <b>{esc(tok(p["updated"]))}</b></span></div>'
    body = pagehead([("Policies", "/policies/"), (p["title"], None)], esc(p["title"]), esc(tok(p["description"])), SLUG_ICONS.get(slug, "document"), meta) + \
        f'<div class="wrap"><div class="layout"><article class="prose">{body_html}</article>{side}</div></div>'
    layout(f"/policies/{slug}/", p["title"], tok(p["description"]), body, schema=[crumbs_ld([("Policies", "/policies/"), (p["title"], f"/policies/{slug}/")], "")])


def page_faq():
    body = pagehead([("FAQ", None)], "Frequently asked questions", "Short, honest answers about booking, charges, GST, pickup, tracking, claims and more.", "headset") + \
        f'<section class="s"><div class="wrap"><div class="faq">{faq_items(FAQS)}</div><div class="prose rv" style="max-width:860px;margin:40px auto 0"><h2>Still have a question?</h2><p>If you cannot find your answer here, our team is happy to help. Call <a href="tel:+{B["phone_raw"]}">{esc(B["phone"])}</a>, message us on <a href="{wa_link()}" rel="noopener">WhatsApp</a> or use the <a href="/contact/">contact page</a>. For policy details, see the <a href="/policies/">policies section</a>, and for step-by-step help browse our <a href="/guides/">guides</a>.</p></div></div></section>'
    layout("/faq/", "FAQ - Courier Booking, GST, Pickup &amp; Tracking".replace("&amp;", "&"), f"Answers to common questions about booking couriers with {B['name']}: GST, e-way bill, pickup, tracking, refunds and claims.", body, schema=[faq_ld(FAQS)])


def page_about():
    body = pagehead([("About us", None)], f"About {esc(B['name'])}", "A local courier booking desk with the reach of a national carrier.", "building") + f'''<div class="wrap"><div class="layout"><article class="prose">
<h2 id="who-we-are">Who we are</h2><p>{esc(B["name"])} is the online courier booking brand of {esc(B["legal"])}, based in {esc(B["city"])}, {esc(B["district"])} district, {esc(B["state"])}. {esc(B["legal"])} is the registered trade name that issues your invoice and holds our GST registration. We are an online courier booking platform: you compare prices from several courier companies, choose one, pay online, and a local pickup partner near the sender collects the parcel and hands it to the carrier you chose. We are not owned by or an agent of any carrier, and we say so clearly on every page so there is never any confusion about who you are dealing with.</p>
<h2 id="what-we-do">What we do</h2><p>We take the hard parts of shipping off your plate. You tell us what you are sending and where it is going; we show you the full price with GST, take payment online and schedule a pickup. After pickup the parcel receives a waybill (AWB) number, and we send you e-mail and WhatsApp updates and a tracking page until delivery. For e-commerce sellers and businesses we also arrange recurring pickups and monthly billing.</p>
<h2 id="how-we-work">How we work</h2><ul><li><strong>Transparent charges:</strong> freight, fuel surcharge, pickup fee, optional insurance and GST are listed line by line.</li><li><strong>Pay first:</strong> pickups are created after online payment so bookings stay genuine.</li><li><strong>Honest declarations:</strong> we ask senders to declare contents and value accurately, because wrong declarations cause delays, seizure and rejected claims.</li><li><strong>Human support:</strong> you can call or WhatsApp us when something looks wrong instead of waiting on an automated mailbox.</li></ul>
<h2 id="our-promise">Our promise to customers</h2><p>We will explain what a service can and cannot do, tell you when something is restricted and give you realistic delivery expectations rather than guarantees we cannot control. If a shipment is delayed, damaged or lost we help you raise and follow up the claim with the carrier under the terms described in our <a href="/policies/liability-claims-and-insurance-policy/">liability and claims policy</a>.</p>
<h2 id="business-details">Business details</h2><table><tbody><tr><th>Website brand</th><td>{esc(B["name"])}</td></tr><tr><th>Operated by (trade name)</th><td>{esc(B["legal"])}</td></tr><tr><th>Website</th><td>{esc(SITE)}</td></tr><tr><th>Address</th><td>{esc(B["address"])}</td></tr><tr><th>GSTIN</th><td>{esc(B["gstin"])}</td></tr><tr><th>Phone</th><td>{esc(B["phone"])}, {esc(B["phone2"])}</td></tr><tr><th>Email</th><td>{esc(B["email"])}</td></tr><tr><th>Grievance Officer</th><td>{esc(B["grievance_officer"])} &mdash; {esc(B["grievance_email"])}</td></tr><tr><th>Hours</th><td>{esc(B["hours"])}</td></tr></tbody></table>
<h2 id="trademarks">Trademarks and independence</h2><p>Blue Dart, Delhivery, Xpressbees, DTDC and other carrier names are trademarks of their respective owners. We use them only to describe the carrier whose service you select, and our logo, colours and design are our own. See the <a href="/policies/disclaimer/">disclaimer</a> and our <a href="/policies/courier-partners-and-local-pickup-policy/">courier partners policy</a>.</p>
</article><aside class="side">{cta_box()}<div class="box"><h4>Get in touch</h4><p style="margin:0">{esc(B["phone"])}<br>{esc(B["email"])}</p></div></aside></div></div>'''
    layout("/about/", f"About {B['name']}", f"Learn who {B['name']} is: an online courier comparison and booking platform from {B['city']}, Haryana, with local doorstep pickup and transparent GST pricing.", body, suffix=False)


def page_contact():
    topics = "".join(f'<option value="{s["slug"]}">{esc(s["title"])}</option>' for s in SERVICES)
    body = pagehead([("Contact", None)], "Contact us", "Questions, quotes, bulk contracts or a problem with a shipment? We reply quickly.", "headset") + f'''<div class="wrap"><div class="bookgrid" style="grid-template-columns:minmax(0,1fr) 380px">
<div class="formcard"><h2>Send us a message</h2><form id="contactf" novalidate><div class="fr"><div class="f"><label for="cn">Your name</label><input id="cn" name="name" required autocomplete="name"></div><div class="f"><label for="cp">Mobile number</label><input id="cp" name="phone" inputmode="tel" required autocomplete="tel"></div></div>
<div class="fr"><div class="f"><label for="ce">Email (optional)</label><input id="ce" name="email" type="email" autocomplete="email"></div><div class="f"><label for="ct">Topic</label><select id="ct" name="topic"><option value="general">General enquiry</option>{topics}<option value="claim">Lost / damaged shipment</option></select></div></div>
<div class="fr c1"><div class="f"><label for="cm">How can we help?</label><textarea id="cm" name="msg" rows="5" required></textarea></div></div>
<button class="btn primary" type="submit">{icon("mail")} Send message</button><p class="hint" style="margin-top:12px">By sending this form you agree to be contacted about your enquiry. See our <a href="/policies/privacy-policy/">Privacy Policy</a>.</p></form></div>
<aside class="side"><div class="box"><h4>Reach us directly</h4><div class="related"><a href="tel:+{B["phone_raw"]}">{icon("phone")}<span>{esc(B["phone"])}</span></a><a href="tel:+{B["phone2_raw"]}">{icon("phone")}<span>{esc(B["phone2"])}</span></a><a href="mailto:{esc(B["email"])}">{icon("mail")}<span>{esc(B["email"])}</span></a><a href="{wa_link()}" target="_blank" rel="noopener">{icon("whatsapp")}<span>WhatsApp chat</span></a></div></div>
<div class="box"><h4>Office</h4><p style="margin:0">{esc(B["address"])}<br>{esc(B["hours"])}</p></div>{cta_box("Prefer to book yourself?", "Self-service booking takes about two minutes.", "/book/", "Book online")}</aside></div>
<div class="prose rv" style="margin-bottom:60px"><h2>Visit, call or message us</h2><p>Our office is open {esc(B["hours"])}. Walk-in customers are welcome, but booking online first saves time because your price, pickup slot and payment are already sorted. Urgent questions are fastest by phone or WhatsApp; detailed enquiries with documents are easier by email.</p><h2>Response times</h2><p>We aim to acknowledge every enquiry within one working day and complaints within 48 hours, as described in our grievance policy. Quotes for heavy, international or bulk shipments may take a little longer because we confirm details with the carrier before replying.</p><h2>What to include in your message</h2><p>The faster we have the details, the faster we can help. For a quote, tell us the pickup and delivery PIN codes, the approximate weight and size, what is inside and how urgent it is. For a problem with a shipment, include the waybill (AWB) number, the booking reference and a photo of the parcel if it is damaged. For bulk or e-commerce enquiries, share your average monthly volume and typical parcel weight so we can propose a suitable arrangement.</p><p>Complaints follow our <a href="/policies/grievance-redressal/">grievance redressal process</a>, with acknowledgement and resolution targets stated in that policy. You can also read our <a href="/faq/">FAQs</a> for instant answers.</p></div></div>'''
    layout("/contact/", "Contact Us - Call, WhatsApp or Email", f"Contact {B['name']} for courier quotes, bulk contracts, pickup help or claims. Call {B['phone']}, WhatsApp or send a message online.", body)


def soon_tag(c):
    return "" if c["status"] == "live" else ' <span class="tag soon">On request</span>'


def page_calculator():
    R = C.RATES
    zones = {"city": "Same PIN area (first 3 digits)", "state": "Within the same state", "metro": "Metro to metro (Delhi, Mumbai, Kolkata, Chennai, Bengaluru, Hyderabad, Pune, Ahmedabad)", "national": "Rest of India", "special": "North-East, J&K, Ladakh, Sikkim, islands"}
    body = pagehead([("Compare courier rates", None)], "Compare courier rates &amp; GST", "Enter PIN codes and weight to compare freight, fuel surcharge, pickup fee and the exact GST split from every courier - instantly.", "calc") + f'''<div class="wrap"><div class="calcgrid">
<div class="formcard"><form id="calc" novalidate><div class="fr"><div class="f"><label for="c3">Pickup PIN</label><input id="c3" name="fromPin" inputmode="numeric" maxlength="6" placeholder="6 digits"></div><div class="f"><label for="c4">Delivery PIN</label><input id="c4" name="toPin" inputmode="numeric" maxlength="6" placeholder="6 digits"></div></div>
<div class="fr"><div class="f"><label for="c2">Weight (kg)</label><input id="c2" name="weight" inputmode="decimal" placeholder="e.g. 2.5"></div><div class="f"><label for="c1">Mode</label><select id="c1" name="mode"><option value="all">All couriers</option><option value="air">Air / express</option><option value="surface">Surface / economy</option></select></div></div>
<div class="fr c3"><div class="f"><label for="c5">Length (cm)</label><input id="c5" name="l" inputmode="decimal"></div><div class="f"><label for="c6">Breadth (cm)</label><input id="c6" name="b" inputmode="decimal"></div><div class="f"><label for="c7">Height (cm)</label><input id="c7" name="h" inputmode="decimal"></div></div>
<div class="fr"><div class="f"><label for="c8">Declared value (Rs)</label><input id="c8" name="declared" inputmode="numeric" placeholder="optional"></div><div class="f"><label for="c9">Your GSTIN (optional)</label><input id="c9" name="gstin" maxlength="15" placeholder="for business invoices"></div></div>
<label class="check"><input type="checkbox" name="insure"> Add optional shipment insurance</label></form></div>
<div class="formcard"><h3>Courier comparison</h3><div id="calcout" aria-live="polite"></div></div></div>
<div class="prose rv" style="margin-bottom:40px"><h2>How charges are calculated</h2><p>Each courier&rsquo;s charge is built from five parts. <strong>Freight</strong> depends on the courier and service, the zone between pickup and delivery PIN codes and the chargeable weight, which is the higher of actual weight and volumetric weight (length &times; breadth &times; height in cm divided by the courier&rsquo;s divisor). <strong>Fuel surcharge</strong> is a percentage of freight. A flat <strong>pickup and handling fee</strong> covers the doorstep collection by our local partner. <strong>Insurance</strong> is optional and based on declared value. Finally, <strong>GST</strong> is added on the taxable total.</p>
<h3>Which GST applies?</h3><p>For courier services the place of supply follows the location of the person who books - the registered address on the GSTIN if you give one, otherwise the pickup location. When that state matches our registration state ({esc(B["state"])}), the tax is split into CGST and SGST (UTGST for some Union Territories). When it is a different state, IGST applies. Read the full explanation in our <a href="/policies/tax-charges-and-gst-disclaimer/">tax and charges disclaimer</a>, and remember the final tax invoice always prevails.</p>
<h3>Zones explained</h3><ul>{"".join(f"<li><strong>{k.title()}:</strong> {v}</li>" for k, v in zones.items())}</ul>
<p>Fuel surcharge is currently {R["fuel_percent"]}% and the pickup fee is Rs {R["pickup_fee"]} per booking. Prices change with carrier tariffs, so treat the price shown on the booking page as the amount you will pay. Cargo, international or bulk shipments are quoted individually - <a href="/contact/">request a quote</a>. New to volumetric weight? Read our <a href="/guides/volumetric-weight-and-courier-charges-explained/">volumetric weight guide</a>, or see how to <a href="/guides/compare-courier-companies-in-india/">compare courier companies</a>.</p></div></div>'''
    layout("/calculator/", "Compare Courier Rates & GST Calculator", f"Compare courier prices in India with GST. Instant freight, fuel and CGST/SGST/IGST split. Book with {B['name']}.", body)


def page_track():
    body = pagehead([("Track shipment", None)], "Track your shipment", "Enter your booking reference and the last 4 digits of your mobile number, or a waybill (AWB) number.", "track") + f'''<div class="wrap"><div class="layout" style="grid-template-columns:minmax(0,1fr) 300px"><div><div class="formcard"><form id="trackf" novalidate><div class="fr"><div class="f"><label for="tref">Booking reference or AWB</label><input id="tref" name="ref" placeholder="e.g. FW1A2B3C4D or 12345678901" autocomplete="off"></div><div class="f"><label for="tph">Last 4 digits of mobile (for booking reference)</label><input id="tph" name="phone" inputmode="numeric" maxlength="4" placeholder="1234" autocomplete="off"></div></div><div class="actions" style="justify-content:flex-start"><button class="btn primary" type="submit">{icon("search")} Track</button></div></form><div id="trackout" aria-live="polite" style="margin-top:16px"></div></div>
<div class="prose rv" style="margin-top:28px"><h2>How tracking works</h2><p>When you book, you get a booking reference by e-mail and WhatsApp. Our tracking page shows each step: booked, pickup partner assigned, picked up, in transit, out for delivery and delivered, and it shows the carrier&rsquo;s waybill (AWB) number once the carrier issues it. Because the parcel travels on the carrier&rsquo;s network, the carrier&rsquo;s official tracking page shows the most detailed scans - we link to it on your tracking result.</p>
<h2>If the status does not move</h2><p>Scans can pause for a day or two while a parcel is in a long-haul vehicle or waiting at a hub, especially around weekends, festivals, bad weather or when a shipment is held for paperwork. If there has been no update for more than three working days, call us with the booking reference and we will check with the carrier. For delivery problems please read our <a href="/policies/shipping-and-delivery-policy/">shipping and delivery policy</a>.</p>
<h2>Lost or damaged?</h2><p>Report it as soon as you notice, keep the packaging and photos, and follow the steps in our <a href="/guides/how-to-file-a-courier-claim-for-lost-or-damaged-shipment/">claims guide</a> and <a href="/policies/liability-claims-and-insurance-policy/">liability policy</a>.</p></div></div>
<aside class="side">{cta_box("Need to send something?", "Compare couriers and book a pickup in two minutes.", "/book/", "Book now")}<div class="box"><h4>Helpful links</h4><div class="related"><a href="/faq/">{icon("headset")}<span>FAQs</span></a><a href="/contact/">{icon("phone")}<span>Contact us</span></a></div></div></aside></div></div>'''
    layout("/track/", "Track Your Courier Shipment", f"Track your parcel with your {B['name']} booking reference or AWB number: pickup, in transit and delivery status with e-mail and WhatsApp updates.", body)


def page_eway():
    thr = f'{C.RATES["ewb_threshold"]:,}'
    body = pagehead([("E-way bill", None)], "E-way bill for courier shipments", f"Sending goods worth more than Rs {thr}? Here is how to get the e-way bill free and attach it to your booking.", "receipt") + f'''<div class="wrap"><div class="layout"><article class="prose">
<h2 id="what-is">What is an e-way bill?</h2><p>An e-way bill is an electronic document under GST that records the movement of goods. It carries details such as the supplier, recipient, invoice, goods and transport. Under the general rule, goods worth more than Rs {thr} moving between places need one before they travel. Pure documents and items with no commercial value generally do not.</p>
<h2 id="free">How to generate it for free</h2><ol><li>Open the official government portal at <a href="https://ewaybillgst.gov.in" rel="noopener nofollow" target="_blank">ewaybillgst.gov.in</a> and log in with your GST e-way bill credentials.</li><li>Choose <em>Generate New</em> and fill Part A: supply type, document number and date, from and to GSTIN or address, HSN code, value and tax.</li><li>Fill Part B: transport mode and vehicle or transporter details. For courier movements the carrier's transporter ID or waybill can be used as the transport document.</li><li>Submit. You get a 12-digit e-way bill number. Download or print it.</li></ol><p>The portal is free to use. If you ship often, the same portal supports bulk upload using a JSON file so you can create many bills at once.</p>
<h2 id="with-us">How it fits with your booking</h2><p>Enter the 12-digit number in the booking form when your declared value is above Rs {thr}. We pass it to the carrier with the waybill so the shipment can move legally. If you do not have it yet, tick the option to send it before pickup - the pickup will wait until we receive it. Remember that the courier waybill (AWB) is <strong>not</strong> the same as the GST e-way bill number.</p>
<h2 id="free-vs-paid">Free options and paid options</h2><table><thead><tr><th>Option</th><th>Cost</th><th>What it does</th></tr></thead><tbody><tr><td>Official e-way bill portal</td><td>Free</td><td>Manual or bulk generation by the consignor</td></tr><tr><td>This website's e-way bill checker</td><td>Free</td><td>Tells you whether you probably need one</td></tr><tr><td>GST Suvidha Provider (GSP) API</td><td>Paid (usually per-bill or subscription)</td><td>Automatic generation from software; needs registration with a GSP</td></tr><tr><td>Accounting or billing software</td><td>Often included in plans</td><td>Creates the bill straight from your invoice</td></tr></tbody></table>
<h2 id="penalties">Why it matters</h2><p>Goods that travel without a required e-way bill can be detained and penalised by tax authorities, and the courier may refuse to carry them. State rules differ for movement inside a state, so confirm with your tax professional. Our <a href="/guides/e-way-bill-for-courier-shipments-india/">detailed e-way bill guide</a> covers validity, Part A and Part B and common mistakes.</p>
</article><aside class="side"><div class="box"><h4>Do I need one?</h4><form id="ewcheck" novalidate><div class="f" style="margin-bottom:10px"><label for="ek">What are you sending?</label><select id="ek" name="kind"><option value="goods">Goods</option><option value="documents">Documents only</option></select></div><div class="f" style="margin-bottom:10px"><label for="ev">Invoice value (Rs)</label><input id="ev" name="value" inputmode="numeric" placeholder="e.g. 65000"></div><button class="btn primary sm" type="submit">Check</button></form><div id="ewout" aria-live="polite"></div></div>{cta_box()}</aside></div></div>'''
    layout("/e-way-bill/", "E-Way Bill for Courier - Free Generation Guide", f"How to generate a free GST e-way bill for courier shipments above Rs {thr}, enter it in your booking and avoid delays with {B['name']}.", body)


def page_book():
    svc_opts = ""
    ctypes = "".join(f'<option value="{k}">{esc(v)}</option>' for k, v in C.CONTENT_TYPES)
    slots = "".join(f"<option>{s}</option>" for s in C.PICKUP_SLOTS)
    ts = f'<div class="cf-turnstile" data-sitekey="{esc(C.TURNSTILE_SITE_KEY)}"></div>' if C.TURNSTILE_SITE_KEY else ""
    body = pagehead([("Book a courier", None)], "Book your courier online", "Four quick steps: parcel details, sender, receiver and payment. Your live price with GST updates as you type.", "box") + f'''<div class="wrap"><div class="bookgrid"><div class="formcard">
<ol class="stepper" aria-label="Booking steps"><li class="on">Parcel</li><li>Sender</li><li>Receiver</li><li>Pay</li></ol>
<form id="book" novalidate autocomplete="on">
<section class="pane on"><h2>Parcel &amp; route</h2>
<div class="fr"><div class="f"><label for="b1">Mode</label><select id="b1" name="mode"><option value="all">All couriers</option><option value="air">Air / express</option><option value="surface">Surface / economy</option></select></div><div class="f"><label for="b2">Content type</label><select id="b2" name="ctype">{ctypes}</select></div></div><div id="ctip"></div>
<div class="fr"><div class="f"><label for="b3">Pickup PIN</label><input id="b3" name="fromPin" inputmode="numeric" maxlength="6" autocomplete="postal-code"><span class="hint" id="fromInfo"></span></div><div class="f"><label for="b4">Delivery PIN</label><input id="b4" name="toPin" inputmode="numeric" maxlength="6"><span class="hint" id="toInfo"></span></div></div>
<div class="fr c3"><div class="f"><label for="b5">Weight (kg)</label><input id="b5" name="weight" inputmode="decimal"></div><div class="f"><label for="b6">Length (cm)</label><input id="b6" name="l" inputmode="decimal"></div><div class="f"><label for="b7">Breadth (cm)</label><input id="b7" name="b" inputmode="decimal"></div></div>
<div class="fr"><div class="f"><label for="b8">Height (cm)</label><input id="b8" name="h" inputmode="decimal"></div><div class="f"><label for="b9">Declared value of goods (Rs)</label><input id="b9" name="declared" inputmode="numeric" placeholder="invoice value"></div></div>
<label class="check"><input type="checkbox" name="insure"> Add shipment insurance (recommended for valuable or fragile goods)</label>
<h3 style="margin-top:18px">Choose your courier</h3><div id="offers" class="offers" aria-live="polite"><div class="notice info">Enter both PIN codes and the weight to compare couriers.</div></div><input type="hidden" name="svc">
<div id="ewbox" style="display:none"><div class="notice warn"><b>E-way bill needed.</b> The declared value is above Rs {C.RATES["ewb_threshold"]:,}. <a href="/e-way-bill/" target="_blank">Generate it free</a> on the official portal and enter the 12-digit number.</div>
<div class="f"><label for="b10">E-way bill number</label><input id="b10" name="ewb" inputmode="numeric" maxlength="12" placeholder="12 digits"><span class="err"></span></div><label class="check"><input type="checkbox" name="ewbLater"> I will send the e-way bill before pickup (pickup stays on hold until then)</label></div>
<div class="actions"><span></span><button class="btn primary" type="button" data-next>Next: Sender {icon("arrow", "arr")}</button></div></section>
<section class="pane"><h2>Sender (pickup) details</h2><div class="fr"><div class="f"><label for="s1">Full name / business</label><input id="s1" name="sName" autocomplete="name"><span class="err"></span></div><div class="f"><label for="s2">Mobile</label><input id="s2" name="sPhone" inputmode="tel" autocomplete="tel"><span class="err"></span></div></div>
<div class="fr"><div class="f"><label for="s3">Email</label><input id="s3" name="sEmail" type="email" autocomplete="email"><span class="err"></span></div><div class="f"><label for="s4">GSTIN (optional)</label><input id="s4" name="sGstin" maxlength="15" placeholder="for GST invoice"></div></div>
<div class="fr c1"><div class="f"><label for="s5">Pickup address</label><textarea id="s5" name="sAddr" rows="3" autocomplete="street-address"></textarea><span class="err"></span></div></div>
<div class="fr"><div class="f"><label for="s6">Landmark (optional)</label><input id="s6" name="sLandmark"></div><div class="f"><label for="s7">Pickup date</label><input id="s7" name="pickupDate" type="date"></div></div>
<div class="fr c1"><div class="f"><label for="s8">Pickup time slot</label><select id="s8" name="slot">{slots}</select></div></div>
<div class="actions"><button class="btn ghost" type="button" data-prev>Back</button><button class="btn primary" type="button" data-next>Next: Receiver {icon("arrow", "arr")}</button></div></section>
<section class="pane"><h2>Receiver (delivery) details</h2><div class="fr"><div class="f"><label for="r1">Receiver name</label><input id="r1" name="rName"><span class="err"></span></div><div class="f"><label for="r2">Mobile</label><input id="r2" name="rPhone" inputmode="tel"><span class="err"></span></div></div>
<div class="fr"><div class="f"><label for="r3">Email (optional - for delivery updates)</label><input id="r3" name="rEmail" type="email"></div><div class="f"><label for="r4">Landmark (optional)</label><input id="r4" name="rLandmark"></div></div>
<div class="fr c1"><div class="f"><label for="r5">Delivery address</label><textarea id="r5" name="rAddr" rows="3"></textarea><span class="err"></span></div></div>
<div class="fr c1"><div class="f"><label for="r6">Notes for pickup/delivery (optional)</label><input id="r6" name="notes" placeholder="e.g. call before arriving"></div></div>
<div class="actions"><button class="btn ghost" type="button" data-prev>Back</button><button class="btn primary" type="button" data-next>Review &amp; pay {icon("arrow", "arr")}</button></div></section>
<section class="pane"><h2>Review &amp; pay</h2><div id="review"></div><div id="modeNote"></div>
<label class="check"><input type="checkbox" name="agree"> I agree to the <a href="/policies/terms-and-conditions/" target="_blank">Terms</a>, <a href="/policies/refund-and-cancellation-policy/" target="_blank">Refund policy</a> and <a href="/policies/privacy-policy/" target="_blank">Privacy Policy</a>.</label>
<label class="check"><input type="checkbox" name="consent"> I have the receiver&rsquo;s permission to share their name, address and mobile number with the carrier and local pickup partner, and to send them delivery updates.</label>
<label class="check"><input type="checkbox" name="noProhibited"> I confirm the parcel contains no <a href="/policies/prohibited-and-restricted-items/" target="_blank">prohibited items</a> and that the declared details are true.</label>{ts}
<div class="actions"><button class="btn ghost" type="button" data-prev>Back</button><button class="btn primary" id="payBtn" type="button">{icon("card")} Pay &amp; confirm booking</button><button class="btn wa" id="waBtn" type="button">{icon("whatsapp")} Send request on WhatsApp</button></div></section>
</form></div>
<aside class="summary"><div class="formcard"><h3>Price summary</h3><div id="sum" aria-live="polite"></div><p class="hint" style="margin-top:12px">Secure checkout &middot; GST invoice &middot; E-mail &amp; WhatsApp updates</p></div></aside></div>
<div class="prose rv" style="margin-bottom:50px"><h2>Before you book</h2><p>Measure the parcel after packing, not before, because the carrier charges the higher of actual and volumetric weight. Use the correct PIN codes for both addresses - a wrong PIN is the most common cause of delay. Declare the real value and contents: it protects you if a claim is needed and keeps the shipment legal. If the value is above Rs {C.RATES["ewb_threshold"]:,} you will usually need an <a href="/e-way-bill/">e-way bill</a>.</p>
<p>Not sure about packing or restricted goods? Read the <a href="/policies/item-wise-shipping-policy/">item-wise shipping policy</a> and the <a href="/guides/how-to-book-a-courier-pickup-online-checklist/">booking checklist</a>. Need heavy cargo, international or bulk shipping? <a href="/contact/">Ask for a quote</a>.</p></div></div>'''
    layout("/book/", "Book a Courier Online - Compare, Pay & Track", f"Book a courier online with {B['name']}: compare available courier options, pay securely and schedule a doorstep pickup.", body)


def page_account():
    body = pagehead([("My account", None)], "My account", "Sign in to see your bookings and autofill your details.", "user") + f'''<div class="wrap"><div class="layout" style="grid-template-columns:minmax(0,1fr) 300px"><div class="prose"><div id="acc"><p>Loading your account&hellip;</p></div>
<h2>About signing in</h2><p>Signing in is optional. You can always book as a guest. You can use Google or your email address with a password. With email we send a one-time code to confirm the address, and we store only a protected (hashed) form of the password. When you sign in with Google we receive your name, email address and profile picture from Google so we can show your bookings and fill in the booking form for you. We never receive your Google password. You can sign out at any time, and you can ask us to delete your account data under our <a href="/policies/privacy-policy/">Privacy Policy</a>.</p></div>
<aside class="side">{cta_box("Need to ship something?", "Book in two minutes - signed in or as a guest.", "/book/", "Book now")}</aside></div></div>'''
    layout("/account/", "My Account - Bookings &amp; Sign-in".replace("&amp;", "&"), f"Sign in to view your {B['name']} bookings, autofill the booking form and track your shipments.", body, noindex=True)


def page_sitemap():
    def ul(items):
        return "<ul>" + "".join(f'<li><a href="{u}">{esc(n)}</a></li>' for n, u in items) + "</ul>"
    body = pagehead([("Sitemap", None)], "Sitemap", "Every page on the site in one place.", "route") + f'''<div class="wrap"><div class="prose" style="margin:40px 0 70px"><p>This page lists every section of the {esc(B["name"])} website so you can find what you need quickly. You can book a courier, check prices with GST, track a shipment, learn how e-way bills work, read our practical guides and review each policy. If you cannot find something, the <a href="/faq/">FAQ</a> answers the most common questions and the <a href="/contact/">contact page</a> connects you with our team directly. Search engines also read the machine-readable version of this list in our XML sitemap. All policies are written in plain language, and each one shows the date it was last updated so you always know you are reading the current version.</p><h2>Main pages</h2>{ul([("Home", "/"), ("Book a courier", "/book/"), ("Rate & GST calculator", "/calculator/"), ("Track shipment", "/track/"), ("E-way bill help", "/e-way-bill/"), ("About us", "/about/"), ("Contact", "/contact/"), ("FAQ", "/faq/")])}
<p>Tip: new customers usually start with the <a href="/guides/how-to-book-a-courier-pickup-online-checklist/">booking checklist</a>, then use the calculator to compare services. Regular senders and online sellers can ask about recurring pickups and monthly billing through the corporate and e-commerce service pages listed below.</p><h2>Services</h2>{ul([(s["title"], f'/services/{s["slug"]}/') for s in SERVICES])}<h2>Guides</h2>{ul([(g["title"], f'/guides/{g["slug"]}/') for g in GUIDES])}<h2>Policies</h2>{ul([(p["title"], f'/policies/{p["slug"]}/') for p in POLICIES])}</div></div>'''
    layout("/sitemap/", "Sitemap", f"Browse every page of the {B['name']} website: services, guides, policies, booking, tracking and contact pages.", body)


def page_404():
    body = f'''<section class="s"><div class="wrap" style="text-align:center;max-width:680px"><div style="width:150px;margin:0 auto">{icon("search")}</div><h1>This parcel took a wrong turn</h1>
<p class="lead" style="color:var(--muted)">We could not find the page you were looking for. It may have moved, or the address may be mistyped. Try one of these instead.</p>
<div class="hero-cta" style="justify-content:center"><a class="btn primary" href="/">Go home</a><a class="btn ghost" href="/book/">Book a courier</a><a class="btn ghost" href="/track/">Track shipment</a><a class="btn ghost" href="/contact/">Contact us</a></div></div></section>'''
    layout("/404.html", "Page not found", "This page could not be found. Return to the home page, book a courier or track your shipment.", body, noindex=True)


def page_couriers():
    cards = "".join(f'<div class="card rv {TONES[i % 5]}" data-cid="{esc(c["id"])}"{"" if c["id"] in C.ENABLED_COURIERS else " hidden"}><div class="ico">{icon("truck")}</div><h3>{esc(c["name"])}{soon_tag(c)}</h3><p>{esc(c["kind"])}</p></div>' for i, c in enumerate(C.COURIERS))
    body = pagehead([("Courier companies", None)], "Courier companies you can compare &amp; book", "One booking desk for Indian courier networks - pick the price and speed that suits your parcel.", "truck") + f'''<section class="s"><div class="wrap"><div class="grid g4">{cards}</div>
<div class="prose rv" style="margin-top:46px"><h2>How the comparison works</h2><p>Enter the pickup and delivery PIN codes and the weight of your parcel. We calculate the price for every courier that can carry it and list them with the cheapest and the fastest tagged. Each price already includes freight, fuel surcharge, our pickup and handling fee and GST, so the amount you see is the amount you pay.</p>
<h2>Who picks up the parcel?</h2><p>The moment your payment succeeds, the booking is sent to the local pickup partner that serves the sender&rsquo;s PIN code. The partner collects the parcel in your chosen slot, checks that it is packed and permitted, and hands it to the carrier you selected. If no partner covers your area, our team arranges the pickup or refunds you in full. Read the <a href="/policies/courier-partners-and-local-pickup-policy/">courier partners and local pickup policy</a>.</p>
<h2>What if a courier is not listed for my route?</h2><p>Availability depends on the route, the parcel weight and the carrier&rsquo;s own serviceability. A courier that cannot carry your parcel simply does not appear in the comparison. Companies marked &ldquo;On request&rdquo; are not open for instant online booking yet - <a href="/contact/">contact us</a> and we will check what is possible.</p>
<h2>Independent platform</h2><p>{esc(B["name"])} is operated by {esc(B["legal"])} and is not owned by or an agent of any courier company. Carrier names and marks belong to their owners. Transit liability and delivery conditions follow the selected carrier&rsquo;s conditions of carriage - see the <a href="/policies/liability-claims-and-insurance-policy/">liability policy</a>. New to choosing a carrier? Read <a href="/guides/compare-courier-companies-in-india/">how to compare courier companies in India</a>.</p>
<p><a class="btn primary" href="/book/">Compare &amp; book now</a></p></div></div></section>'''
    layout("/couriers/", "Courier Companies in India - Compare & Book", f"Compare the courier companies available on {B['name']}: instant prices with GST and local doorstep pickup.", body)


def page_partner():
    body = pagehead([("Become a pickup partner", None)], "Become a local pickup partner", f"Own a courier shop, packing store or delivery team? Receive pickups from customers in your area through {esc(B['name'])}.", "pickup") + f'''<div class="wrap"><div class="layout"><article class="prose">
<h2 id="how">How it works</h2><p>Customers book and pay online. The booking is sent straight to the partner whose area covers the sender&rsquo;s PIN code, by Telegram, e-mail and phone. You collect the parcel in the customer&rsquo;s slot, check packing and prohibited items, and update the status on a simple partner screen. You earn the commission agreed in writing on each completed pickup.</p>
<h2 id="who">Who can apply</h2><ul><li>Courier and cargo shops, stationery or packing stores with a fixed address</li><li>Delivery riders or small pickup teams with a registered business</li><li>Existing carrier franchise or agent shops (check your own agreement allows it)</li></ul>
<p>You will need PAN, address proof, a bank account and valid KYC as required by law; GST registration is helpful but depends on your turnover. We do not promise a minimum volume or income. Read the <a href="/guides/become-a-local-pickup-partner/">partner guide</a> and the <a href="/policies/courier-partners-and-local-pickup-policy/">policy</a>.</p>
<h2 id="earn">What partners earn and how payouts work</h2><p>Your commission is a percentage of the service margin on each booking and is agreed with you in writing before the first pickup. It is shown against every booking on your partner screen, becomes payable once the shipment is delivered and weight reconciliation with the carrier is complete, and is settled to your bank account on a fixed monthly cycle with a statement. Partners who are GST-registered issue us a tax invoice for the commission; others are paid as the law and the agreement require. We never promise a fixed income or minimum number of pickups.</p>
<h2 id="duties">What we expect from partners</h2><ul><li>Arrive in the booked slot or call the customer to reschedule</li><li>Weigh and check the parcel, and refuse prohibited or badly packed items</li><li>Keep customer and receiver details confidential and use them only for the shipment</li><li>Update the status honestly so customers get correct messages</li></ul>
<div class="formcard" id="pform"><h2 id="apply">Apply now</h2><form id="partnerf" novalidate><div class="fr"><div class="f"><label for="pn">Your name</label><input id="pn" name="name" autocomplete="name"></div><div class="f"><label for="pp">Mobile</label><input id="pp" name="phone" inputmode="tel" autocomplete="tel"></div></div>
<div class="fr"><div class="f"><label for="pe">Google e-mail (used to sign in)</label><input id="pe" name="email" type="email"></div><div class="f"><label for="ps">Shop / business name</label><input id="ps" name="shop"></div></div>
<div class="fr c1"><div class="f"><label for="pa">Shop address</label><textarea id="pa" name="address" rows="2"></textarea></div></div>
<div class="fr"><div class="f"><label for="pc">City / district</label><input id="pc" name="city"></div><div class="f"><label for="pg">GSTIN (if any)</label><input id="pg" name="gst" maxlength="15"></div></div>
<div class="fr c1"><div class="f"><label for="pz">PIN codes or PIN prefixes you can serve</label><input id="pz" name="pins" placeholder="e.g. 125033, 1250, 1251"></div></div>
<div class="fr c1"><div class="f"><label for="px">Experience / couriers you already handle (optional)</label><textarea id="px" name="experience" rows="2"></textarea></div></div>
<button class="btn primary" type="submit">Send application</button><p class="hint" style="margin-top:10px">We use these details only to review your application. See our <a href="/policies/privacy-policy/">Privacy Policy</a>.</p><div id="pout"></div></form></div>
</article><aside class="side">{cta_box("Prefer to talk?", "Call us and we will explain the partner model.", "/contact/", "Contact us")}</aside></div></div>'''
    layout("/partner/", "Become a Courier Pickup Partner", f"Join {B['name']} as a local courier pickup partner: receive online bookings for your PIN codes, collect parcels and earn an agreed commission.", body)


def page_admin():
    cfg = json.dumps({"base": BASE, "api": C.API_BASE.rstrip("/"), "gid": C.GOOGLE_CLIENT_ID, "biz": B["name"], "legal": B["legal"], "gstin": B["gstin"], "state": B["state"], "site": SITE,
                      "couriers": {c["id"]: c["name"] for c in C.COURIERS}})
    ver = f'?v={file_ver("admin.js")}'
    doc = f'''<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Admin | {esc(B["name"])}</title><link rel="icon" href="/favicon.ico"><meta name="theme-color" content="#6c4dff"><link rel="stylesheet" href="/assets/admin.css?v={file_ver("admin.css")}">
<script>window.ADM={cfg}</script></head><body><div id="app"><div class="boot">Loading admin&hellip;</div></div><script type="module" src="/assets/admin.js{ver}"></script></body></html>'''
    write("admin/index.html", fixbase(doc))


# ------------------------------------------------------------------ static files
def bundle_worker(rates_json):
    """Builds ONE self-contained dist/_worker.js (Cloudflare Pages 'advanced mode'): works with Git deploys AND drag-and-drop uploads.
    /api/* is handled here; every other request goes straight to the static files (and _routes.json keeps static traffic off the worker)."""
    pricing = (ROOT / "server" / "pricing.js").read_text()
    api = (ROOT / "server" / "api.js").read_text()
    pricing = re.sub(r"^export (async function|function|const)", r"\1", pricing, flags=re.M)
    api = re.sub(r'^import .*?;\s*$', "", api, flags=re.M)
    api = re.sub(r"^export (async function|function|const)", r"\1", api, flags=re.M)
    assert "export default {" in api
    api = api.replace("export default {", "const apiHandler = {", 1)
    tail = """
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) return apiHandler.fetch(request, env, ctx);
    return env.ASSETS.fetch(request);
  },
};
"""
    conf = {"name": B["name"], "legal": B["legal"], "address": B["address"], "gstin": B["gstin"], "phone": B["phone"], "email": B["email"], "city": B["city"], "state": B["state"],
            "site": SITE, "admins": [a.lower() for a in C.ADMIN_EMAILS], "couriers": [{"id": c["id"], "name": c["name"], "track": c["track"]} for c in C.COURIERS]}
    return "// AUTO-GENERATED by build.py - do not edit. Source: server/api.js + server/pricing.js\n" + f"const RATES = {json.dumps(rates_json)};\nconst CONF = {json.dumps(conf)};\n" + pricing + "\n" + api + tail


def write_static():
    A = DIST / "assets"
    shutil.copytree(ROOT / "src" / "assets", A, dirs_exist_ok=True)
    shutil.copy(ROOT / "src" / "pricing.js", A / "pricing.js")
    (ROOT / "server").mkdir(exist_ok=True)
    shutil.copy(ROOT / "src" / "pricing.js", ROOT / "server" / "pricing.js")
    rj = json.loads(json.dumps(C.RATES))          # FULL sheet (buy rates + markup): goes only into the private worker
    rj["supplier_state"] = B["state"]
    pub = json.loads(json.dumps(rj))              # PUBLIC sheet: markup folded into the zone rates, buy rates never published
    on = pub.pop("couriers_on", [])
    pub["services"] = {k: v for k, v in pub["services"].items() if v["courier"] in on}
    for sid, sv in pub["services"].items():
        m = 1 + (sv.get("markup_pct") or 0) / 100
        sv["zones"] = {z: [round(a * m, 2), round(b * m, 2)] for z, (a, b) in sv["zones"].items()}
        sv["markup_pct"] = 0
        sv.pop("note", None)
    (A / "rates.json").write_text(json.dumps(pub, indent=1), encoding="utf-8")
    (ROOT / "server" / "rates.json").write_text(json.dumps(rj, indent=1), encoding="utf-8")
    write("assets/icons/favicon.svg", favicon_svg())
    write("assets/icons/maskable.svg", maskable_svg())
    write("assets/icons/og-default.svg", og_svg(B["name"], B["tagline"]))
    ico = ROOT / "src" / "assets" / "icons" / "favicon.ico"
    if ico.exists():
        shutil.copy(ico, DIST / "favicon.ico")
    manifest = {"name": B["name"], "short_name": B["short"], "description": "Online courier booking with doorstep pickup.", "start_url": BASE + "/",
                "scope": BASE + "/", "display": "standalone", "background_color": "#fffdf9", "theme_color": "#6c4dff", "lang": "en-IN",
                "icons": [{"src": BASE + "/assets/icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
                          {"src": BASE + "/assets/icons/icon-512.png", "sizes": "512x512", "type": "image/png"},
                          {"src": BASE + "/assets/icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}]}
    write("site.webmanifest", json.dumps(manifest, indent=1))
    write("robots.txt", f"User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /account/\nDisallow: /admin/\n\nSitemap: {SITE}/sitemap.xml\n")
    urls = "".join(f"<url><loc>{SITE}{p}</loc><lastmod>{lm}</lastmod><priority>{pr}</priority></url>" for p, lm, pr in sorted(PAGES))
    urls = "\n".join(f"<url><loc>{SITE}{p}</loc><lastmod>{lm}</lastmod></url>" for p, lm, pr in sorted(PAGES))
    write("sitemap.xml", f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}\n</urlset>\n')
    write("_worker.js", bundle_worker(rj))
    write("_routes.json", json.dumps({"version": 1, "include": ["/api/*"], "exclude": []}))
    LASTMOD_FILE.write_text(json.dumps(LASTMOD, indent=1, sort_keys=True))
    write(".nojekyll", "")
    write("_headers", "/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: SAMEORIGIN\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(self), microphone=(), geolocation=()\n/assets/*\n  Cache-Control: public, max-age=86400\n/admin/*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n")


def main():
    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir()
    page_home(); page_services_index()
    for i, s in enumerate(SERVICES):
        page_service(s, i)
    page_guides_index()
    for i, g in enumerate(GUIDES):
        page_guide(g, i)
    page_policies_index()
    for i, p in enumerate(POLICIES):
        page_policy(p, i)
    page_faq(); page_about(); page_contact(); page_account(); page_calculator(); page_track(); page_eway(); page_book(); page_couriers(); page_partner(); page_admin(); page_sitemap(); page_404()
    write_static()
    print(f"Built {len(PAGES)} pages into {DIST}  (base path: '{BASE or '/'}', site: {SITE})")
    if "--no-audit" not in sys.argv:
        sys.exit(subprocess.call([sys.executable, str(ROOT / "audit.py")]))


if __name__ == "__main__":
    main()
