#!/usr/bin/env python3
"""Site audit - runs automatically after build.py. Exit code 1 if any ERROR is found.
Checks: thin content, guide length (800-1200 words), FAQ count/length, titles, descriptions, h1, canonical,
broken internal links, leftover {{tokens}}, JSON-LD validity, icons, duplicate titles/descriptions, placeholders."""
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).parent.resolve()
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "src"))
import config as C                       # noqa: E402
from content.faqs import FAQS            # noqa: E402

DIST = ROOT / "dist"
BASE = C.BASE_PATH.rstrip("/")
SITE_URL = C.SITE_URL.rstrip("/")
errors, warns = [], []
TOOL_PAGES = {"/book/", "/calculator/", "/track/", "/404.html", "/account/"}
SKIP = {"/admin/"}   # private noindex dashboard, not a public page


class P(HTMLParser):
    def __init__(self):
        super().__init__()
        self.h1 = 0; self.title = ""; self.desc = ""; self.canon = ""; self.links = []; self.ld = []; self.imgs_noalt = 0
        self._t = False; self._ld = False; self._skip = 0; self.text = []; self.in_main = False; self.ids = set(); self.main_text = []
    def handle_starttag(self, tag, a):
        a = dict(a)
        if "id" in a: self.ids.add(a["id"])
        if tag == "title": self._t = True
        if tag == "h1": self.h1 += 1
        if tag == "meta" and a.get("name") == "description": self.desc = a.get("content", "")
        if tag == "link" and a.get("rel") == "canonical": self.canon = a.get("href", "")
        if tag == "a" and a.get("href"): self.links.append(a["href"])
        if tag == "img" and not a.get("alt"): self.imgs_noalt += 1
        if tag == "script":
            self._skip += 1
            if a.get("type") == "application/ld+json": self._ld = True
        if tag in ("style", "svg"): self._skip += 1
        if tag == "main": self.in_main = True
    def handle_endtag(self, tag):
        if tag == "title": self._t = False
        if tag in ("script", "style", "svg"): self._skip = max(0, self._skip - 1)
        if tag == "script": self._ld = False
        if tag == "main": self.in_main = False
    def handle_data(self, d):
        if self._t: self.title += d
        if self._ld: self.ld.append(d)
        if not self._skip and self.in_main: self.main_text.append(d)


def words(htmltext):
    return len(re.sub(r"\s+", " ", htmltext).split())


def err(m): errors.append(m)
def warn(m): warns.append(m)


if not DIST.exists():
    print("dist/ missing - run build.py first"); sys.exit(1)

files = {f: f.relative_to(DIST).as_posix() for f in DIST.rglob("*.html")}
routes = set()
for f, rel in files.items():
    routes.add("/" + (rel[:-10] if rel.endswith("index.html") else rel))
routes |= {"/", "/404.html"}
seen_t, seen_d = {}, {}

for f, rel in sorted(files.items(), key=lambda x: x[1]):
    src = f.read_text(encoding="utf-8")
    path = "/" + (rel[:-10] if rel.endswith("index.html") else rel)
    if path in SKIP:
        if "noindex" not in src: err(f"{path}: private page must be noindex")
        continue
    p = P(); p.feed(src)
    n = words(" ".join(p.main_text))
    if "{{" in src or "}}" in src.replace("}}</script>", ""):
        if re.search(r"\{\{[A-Z]+\}\}", src): err(f"{path}: unreplaced {{{{token}}}}")
    if p.h1 != 1: err(f"{path}: has {p.h1} <h1> (need exactly 1)")
    tl = len(p.title.strip())
    if tl < 15 or tl > 70: warn(f"{path}: title length {tl} (aim 30-65)")
    dl = len(p.desc)
    if dl < 90: err(f"{path}: meta description too short ({dl})")
    elif dl > 175: warn(f"{path}: meta description long ({dl}, aim <=160)")
    if not p.canon: err(f"{path}: no canonical")
    for ld in p.ld:
        try: json.loads(ld)
        except Exception as e: err(f"{path}: invalid JSON-LD ({e})")
    if path not in TOOL_PAGES and n < 300: err(f"{path}: THIN CONTENT - only {n} words in <main> (min 300)")
    elif path in TOOL_PAGES and path not in ("/404.html", "/account/") and n < 200: err(f"{path}: thin tool page ({n} words)")
    if p.title in seen_t: err(f"{path}: duplicate title with {seen_t[p.title]}")
    seen_t[p.title] = path
    if p.desc in seen_d: err(f"{path}: duplicate description with {seen_d[p.desc]}")
    seen_d[p.desc] = path
    if re.search(r'href="[^"]*\.html', src) and path != "/404.html": err(f"{path}: link contains .html (use clean URLs)")
    if p.canon and not p.canon.startswith(SITE_URL): err(f"{path}: canonical host differs from SITE_URL ({p.canon})")
    for h in p.links:
        if h.startswith(("http", "mailto:", "tel:", "#", "javascript:")): continue
        h0 = h.split("#")[0].split("?")[0]
        if BASE and h0.startswith(BASE): h0 = h0[len(BASE):] or "/"
        if h0 and h0 not in routes and not (DIST / h0.lstrip("/")).exists():
            err(f"{path}: broken internal link {h}")
    # guides
    if path.startswith("/guides/") and path != "/guides/":
        art = re.search(r'<article class="prose">(.*?)</article>', src, re.S)
        w = words(re.sub(r"<[^>]+>", " ", art.group(1))) if art else 0
        if not 800 <= w <= 1200: err(f"{path}: guide has {w} words (required 800-1200)")
        if len(re.findall(r'href="(?:/|' + re.escape(BASE) + r'/)[^"]*"', art.group(1) if art else "")) < 3: warn(f"{path}: fewer than 3 internal links")

# faqs
if not 10 <= len(FAQS) <= 12: err(f"FAQ count is {len(FAQS)} (need 10-12)")
for fq in FAQS:
    w = len(fq["a"].split())
    if w < 25 or w > 80: warn(f"FAQ '{fq['q'][:40]}...' answer is {w} words (aim 2-3 lines)")

# assets
need = ["favicon.ico", "assets/icons/favicon.svg", "assets/icons/icon-192.png", "assets/icons/icon-512.png", "assets/icons/apple-touch-icon.png",
        "assets/icons/og-default.png", "assets/icons/maskable-512.png", "assets/style.css", "assets/app.js", "assets/pricing.js", "assets/rates.json",
        "sitemap.xml", "robots.txt", "site.webmanifest", "404.html", "_worker.js", "_routes.json"]
for a in need:
    if not (DIST / a).exists(): err(f"missing file: {a}")
sm = (DIST / "sitemap.xml").read_text() if (DIST / "sitemap.xml").exists() else ""
if sm.count("<url>") != len([r for r in routes if r not in ("/404.html", "/account/", "/admin/")]): warn("sitemap URL count differs from page count")

# placeholders reminder
B = C.BIZ
ph = []
if "example.com" in B["email"]: ph.append("email")
if B["phone"].startswith("+91 90000"): ph.append("phone")
if "Your" in B["address"]: ph.append("address")
if B["gstin"].startswith("00"): ph.append("GSTIN")
if B["grievance_officer"].strip() == "Grievance Officer, Shri Shyam Courier": ph.append("grievance officer name")
if ph: warn("placeholder business details still in config.py: " + ", ".join(ph) + "  (fill before going live)")
if not (C.BACKEND_ENABLED or C.API_BASE): warn("BACKEND_ENABLED is False -> booking runs in WhatsApp-request mode and Google sign-in is hidden")
if C.BACKEND_ENABLED and not C.GOOGLE_CLIENT_ID: warn("GOOGLE_CLIENT_ID empty -> Google sign-in hidden")
warn("RATES in config.py are SAMPLE numbers - enter your real buy rates in Admin > Couriers & Rates before opening bookings")

import subprocess as _sp
if _sp.call(["node", "--check", str(DIST / "_worker.js")]) != 0: err("_worker.js has a syntax error")
left = [str(f.relative_to(DIST)) for f in DIST.rglob("*") if f.is_file() and f.suffix in (".html", ".js", ".json", ".xml", ".css", ".txt", ".webmanifest") and re.search(r"luumiya|YOUR-GITHUB", f.read_text(errors="ignore"), re.I)]
if left: err("old brand/domain text found in: " + ", ".join(left))
print(f"\nAudited {len(files)} HTML pages")
for w_ in warns: print("  WARN  ", w_)
for e_ in errors: print("  ERROR ", e_)
print(f"\n{'FAILED' if errors else 'PASSED'}: {len(errors)} errors, {len(warns)} warnings")
sys.exit(1 if errors else 0)
