# Fastway Courier - https://courier.fastway.live - सेटअप गाइड

साइट का नाम: **Fastway Courier** (चलाने वाला: **Shri Shyam Courier**) | पता: **https://courier.fastway.live**
Domain `fastway.live` Cloudflare पर है, सब-डोमेन `courier`। (बदलना हो तो `config.py` में `DOMAIN` / `SUBDOMAIN`)

## 0. दो ज़िप, दोनों का काम
| ज़िप | किसके लिए |
|---|---|
| `fastway-courier-upload.zip` | **सबसे आसान test**: Cloudflare Pages → Direct Upload। इसे **extract करके अंदर की फाइलें** upload करें (`index.html` सबसे ऊपर दिखना चाहिए)। इसमें साइट + backend (`_worker.js`) दोनों हैं। |
| `fastway-courier-project.zip` | पूरा प्रोजेक्ट (GitHub पर डालने के लिए): `config.py`, `build.py`, `src/`, `server/`, `dist/` |

## 1. Cloudflare Pages पर चालू करना
### A) Direct Upload (सीधा test)
Workers & Pages → Create → Pages → **Upload assets** → project नाम `fastway-courier` → **extract किया हुआ फोल्डर** (जिसमें `index.html`, `assets/`, `_worker.js` हों) drag करें → Deploy।
खुलेगा `https://fastway-courier.pages.dev`। फिर Custom domains → `courier.fastway.live`।

### B) GitHub से (हमेशा के लिए)
1. `fastway-courier-project.zip` extract करके GitHub repo में push करें (`dist/` समेत)।
2. Workers & Pages → Create → Pages → Connect to Git → repo।
   **Framework: None | Build command: खाली | Build output directory: `dist` | Root directory: खाली**
3. `config.py` बदलने पर: `python3 build.py` चलाएँ → push (build automatically `dist/` नया बना देता है)।

### Custom domain
Pages project → **Custom domains → Set up a domain → `courier.fastway.live`**। चूँकि `fastway.live` Cloudflare पर है, CNAME और SSL अपने-आप बन जाते हैं।
जाँच: `https://courier.fastway.live/` और `https://courier.fastway.live/api/me` (JSON `{"ok":true,"user":null}` आना चाहिए)।

## 2. अगर साइट अब भी ठीक से नहीं खुल रही - checklist
1. **`*.pages.dev` पर खुलती है पर domain पर नहीं** → DNS: Cloudflare DNS में `courier` का CNAME → `<project>.pages.dev`, **Proxied (नारंगी बादल)**। Zone `fastway.live` का status *Active* होना चाहिए।
2. **सफेद/खाली पेज या 404** → गलत फोल्डर upload हुआ। `index.html` upload के सबसे ऊपर होना चाहिए (zip का बाहरी फोल्डर नहीं)। Git में Output directory `dist` हो।
3. **Style/JS नहीं लग रहे** → Cloudflare Dashboard → Speed → Optimization में **Rocket Loader बंद** करें और **Auto Minify** बंद करें। फिर Caching → **Purge Everything** और browser में Ctrl+Shift+R।
4. **Redirect loop / "too many redirects"** → SSL/TLS → Overview → **Full** (Flexible नहीं)।
5. **पुरानी साइट दिख रही** → Pages → Deployments में latest deployment "Production" हो; Purge cache।
6. **`/api/...` 404** → deployment में `_worker.js` होना चाहिए (Direct Upload में यह फाइल ज़िप में है; Git में `dist/_worker.js` push हुआ हो)।
7. साइट अब Google Fonts का इंतज़ार नहीं करती (non-blocking) और अगर JS न चले तब भी सारा कंटेंट 2.5 सेकंड में दिख जाता है।
8. फिर भी दिक्कत हो तो Chrome में F12 → Console/Network का screenshot भेजें।

## 3. config.py में ये भरें (ज़रूरी)
`phone, phone_raw, email, address, city, state, pin, gstin, grievance_officer` और `RATES` (अभी **SAMPLE**)।
`state` = वह राज्य जहाँ GST रजिस्ट्रेशन है। फिर `python3 build.py` → **PASSED**।
असली फोन/पता भरने तक Google को LocalBusiness की संपर्क-जानकारी **नहीं** भेजी जाती (गलत/नकली डेटा schema में न जाए)।

## 4. Google Search Console और SEO नीति
- Search Console → **Add property → Domain → `fastway.live`** → Cloudflare DNS में TXT record जोड़ें (इससे `courier.fastway.live` भी कवर)।
- Sitemaps: `https://courier.fastway.live/sitemap.xml` जमा करें। (`lastmod` सिर्फ तब बदलता है जब पेज असल में बदले - `lastmod.json` इसे संभालता है; इसे repo में रखें।)
- पहले से अनुपालन: साफ़ Title/Description, एक H1, canonical + hreflang en-IN, Open Graph/Twitter, JSON-LD (LocalBusiness, FAQPage, Article, Breadcrumb, Service) जो पेज के दिखने वाले कंटेंट से मेल खाते हैं, `noindex` केवल `/account/` और 404 पर, `robots.txt` में `/api/` और `/account/` blocked, मूल (original) उपयोगी कंटेंट, About/Contact/Policies/Grievance पेज, mobile-friendly, तेज़ लोडिंग (कोई भारी इमेज/ब्लॉकिंग स्क्रिप्ट नहीं), clean URL (`.html` नहीं), favicon (SVG + 48px ICO + 192/512 PNG + apple-touch)।
- नकली reviews/ratings/आँकड़े साइट पर नहीं हैं (Google की spam policy के अनुसार)।

## 5. Google से Sign-In (फ्री)
1. console.cloud.google.com → project → **OAuth consent screen**: App name `Fastway Courier`, **Authorized domain `fastway.live`**, Privacy policy `https://courier.fastway.live/policies/privacy-policy/`, Terms `https://courier.fastway.live/policies/terms-and-conditions/`; scopes सिर्फ `openid email profile` → Publish।
2. **Credentials → OAuth client ID → Web application**, *Authorized JavaScript origins*: `https://courier.fastway.live` (Client secret नहीं चाहिए)।
3. Client ID को `config.py` → `GOOGLE_CLIENT_ID` में डालें और Pages में वही `GOOGLE_CLIENT_ID` variable भी।

## 6. Backend चालू करना (पेमेंट + Google sign-in + notification)
Pages project → **Settings → Variables and Secrets** (Production):
| Name | कहाँ से |
|---|---|
| `SESSION_SECRET` | कोई 40+ अक्षर का random secret |
| `GOOGLE_CLIENT_ID` | सेक्शन 5 |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay → API keys (पहले test keys) |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay → Webhooks → `https://courier.fastway.live/api/razorpay-webhook`, event `payment.captured` |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | @BotFather (फ्री notification) |
| `RESEND_API_KEY`, `NOTIFY_EMAIL`, `MAIL_FROM` | वैकल्पिक email |
| `TURNSTILE_SECRET` | वैकल्पिक spam-रोक |
और **Settings → Bindings → KV namespace** → Variable name `BOOKINGS` (Workers KV में नया namespace बनाएँ)।
फिर `config.py`: `BACKEND_ENABLED = True`, `RAZORPAY_KEY_ID = "rzp_test_..."` (public key) → `python3 build.py` → नया deploy। एक test बुकिंग से Telegram notification जाँचें, फिर live keys।
(Backend का कोड मैंने नकली Razorpay/KV के साथ चलाकर जाँचा: order बनना, सही/गलत signature, गलत Origin रोकना, गलत PIN रोकना सब सही चला। असली Razorpay/Google से टेस्ट आपको करना होगा।)

## 7. FREE बनाम PAID
| चीज़ | Free / Paid |
|---|---|
| Cloudflare Pages + Functions + KV, GitHub | Free tier |
| Google Sign-In, Search Console, Telegram, Turnstile | Free |
| PIN → शहर (`api.postalpincode.in`) | Free (बंद हो तो built-in table) |
| GST e-way bill सरकारी पोर्टल (ewaybillgst.gov.in) | **Free**, consignor खुद बनाता है |
| E-way bill **API से अपने-आप** | **Paid** (GSP चाहिए) |
| Razorpay | setup free, ~2% + GST प्रति transaction |
| Blue Dart API (AWB/pickup/tracking) | आपके Blue Dart account के credentials; code बंद (`BLUEDART_AUTOBOOK`), पहले उनके docs से मिलाएँ |
| Sea freight / और carriers | quote-based, partner approval के बाद |

## 8. लाइव से पहले checklist
- [ ] `python3 build.py` → PASSED, placeholder WARN खत्म
- [ ] असली फोन/ईमेल/पता/GSTIN/grievance officer का नाम/RATES
- [ ] पॉलिसियाँ (GST, liability, sea freight, privacy) CA/वकील से जँचवाएँ; बदलने पर `LEGAL_UPDATED` की तारीख बदलें
- [ ] "Fastway" नाम पर ट्रेडमार्क खोज करवा लें (दुनिया में इसी नाम से कई कोरियर कंपनियाँ हैं) - ज़रूरत हो तो `config.py` में `BIZ["name"]` बदलकर rebuild करें
- [ ] Razorpay test बुकिंग + Google sign-in test
