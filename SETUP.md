# Shri Shyam Courier - सेटअप गाइड (Hindi + English terms)

## 1. साइट कैसे काम करती है
- **सिर्फ ये फाइलें edit करें:** `config.py` (नाम, फोन, GSTIN, रेट, hosting) और `src/content/*.py` (टेक्स्ट)।
- फिर `python3 build.py` चलाएँ → पूरी साइट `dist/` में बन जाती है (40 पेज, sitemap, robots, icons, schema) और **audit अपने-आप चलता है**।
- `dist/` को हाथ से edit न करें।
- Audit जाँचता है: गाइड 800-1200 शब्द, thin content (<300 शब्द), FAQ 10-12, title/description, एक H1, canonical, broken links, JSON-LD, icons, duplicate title।

## 2. सबसे पहले config.py में ये बदलें (ज़रूरी)
`phone, phone_raw, email, address, city, state, pin, gstin` और `RATES` (अभी **SAMPLE रेट** हैं - अपना असली Blue Dart partner rate card डालें)।
`state` वही रखें जिस राज्य में आपका GST रजिस्ट्रेशन है - इसी से तय होता है कि CGST+SGST लगेगा या IGST।

## 3. GitHub Pages (अभी, बिना domain)
1. GitHub पर नया repo बनाएँ, जैसे `shri-shyam-courier`, और यह पूरा फोल्डर push करें।
2. `config.py`: `SITE_URL = "https://आपका-username.github.io"`, `BASE_PATH = "/shri-shyam-courier"`।
3. Repo → Settings → Pages → Source: **GitHub Actions**। `.github/workflows/deploy.yml` हर push पर build + audit + deploy कर देगा।
4. साइट: `https://आपका-username.github.io/shri-shyam-courier/`

## 4. Cloudflare + domain (बाद में)
1. Domain खरीदें → Cloudflare Pages → Connect to Git → वही repo।
   Build command: `python3 build.py --no-audit`, Output directory: `dist`।
2. `config.py`: `SITE_URL = "https://www.आपकाdomain.in"`, `BASE_PATH = ""` → push।
3. Worker के `ALLOWED_ORIGIN` में नया domain डालें।

## 5. Google Search Console
- Search Console में property जोड़ें → "HTML tag" वाला verification code `config.GSC_VERIFICATION` में डालें → build → push।
- Sitemap जमा करें: `.../sitemap.xml`।
- Favicon (48px का गुणज), logo, PWA icons और social card पहले से बने हैं: `src/assets/icons/`। लोगो बदलने पर `icons.py` edit करके `python3 make_icons.py` चलाएँ।

## 6. Online payment + notification (Cloudflare Worker)
Website static है, इसलिए पेमेंट/notification के लिए `worker/` है (Cloudflare free tier काफी है)।
```
cd worker
npm i -g wrangler && wrangler login
wrangler kv namespace create BOOKINGS        # id को wrangler.toml में paste करें
wrangler secret put RAZORPAY_KEY_ID
wrangler secret put RAZORPAY_KEY_SECRET
wrangler secret put RAZORPAY_WEBHOOK_SECRET
wrangler secret put TELEGRAM_BOT_TOKEN       # @BotFather से (फ्री)
wrangler secret put TELEGRAM_CHAT_ID
wrangler deploy
```
फिर Worker URL को `config.API_BASE` में और Razorpay **public** key id को `RAZORPAY_KEY_ID` में डालें, build + push।
Razorpay Dashboard → Webhooks → `https://<worker>/api/razorpay-webhook` (event: `payment.captured`)।
Worker server-side पर price दोबारा निकालता है, इसलिए ग्राहक browser में रेट बदलकर कम पेमेंट नहीं कर सकता।
जब तक `API_BASE` खाली है, Book पेज **"WhatsApp request" mode** में चलता है (ऑनलाइन पेमेंट बंद)।

## 7. FREE बनाम PAID - क्या क्या लगेगा
| चीज़ | Free / Paid | नोट |
|---|---|---|
| GitHub Pages / Cloudflare Pages hosting | Free | |
| Cloudflare Worker + KV | Free tier | रोज़ ~1 लाख requests |
| Telegram notification | Free | Email के लिए Resend free tier |
| Cloudflare Turnstile (spam रोकना) | Free | `TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET` |
| PIN code → शहर/राज्य (`api.postalpincode.in`) | Free | public API; बंद हो तो built-in PIN table चलता है |
| GST e-way bill (सरकारी portal ewaybillgst.gov.in) | **Free** | manual या bulk JSON upload, consignor खुद बनाता है |
| E-way bill **API से अपने-आप** बनाना | **Paid** | GSP (GST Suvidha Provider) के साथ registration चाहिए, per-bill/subscription |
| Razorpay | Free setup, ~2% + GST प्रति transaction | KYC + business bank account चाहिए |
| Blue Dart API (waybill, pickup, tracking) | आपके **Blue Dart account** के credentials चाहिए | Blue Dart से API access माँगें: ClientID, Secret, LoginID, Licence Key, Customer Code |
| Domain (.in) | Paid, लगभग ₹500-800/साल | बाद में |

### E-way bill - साफ़ बात
- GST e-way bill **सिर्फ सरकारी portal / GSP API** से बनता है; कोई static website इसे अपने-आप नहीं बना सकती। इसलिए साइट पर: (1) ग्राहक को बताती है कि ₹50,000 से ऊपर चाहिए, (2) free portal का रास्ता देती है, (3) बुकिंग में 12-अंकों का नंबर लेती है, नहीं है तो "pickup hold" पर रखती है।
- Blue Dart का **AWB/waybill नंबर** अलग चीज़ है। वह Blue Dart API (या आपके Blue Dart panel) से बनता है। Worker में `BLUEDART_AUTOBOOK=true` का code है, पर **default बंद** है: endpoints/payload अपनी Blue Dart API documentation से मिलाकर ही चालू करें। तब तक हर paid booking की पूरी detail Telegram पर आती है और आप waybill manually बनाते हैं।

## 8. और carriers जोड़ना
`config.CARRIERS` में India Post/अन्य "Coming soon" दिख रहे हैं। जब किसी carrier का partner API access मिल जाए, तब `worker/` में उसका adapter जोड़ें और status `active` करें। हर carrier का API अलग और अक्सर account-based होता है, इसलिए बिना approval के उन्हें "Live" दिखाना ठीक नहीं।

## 9. लाइव करने से पहले checklist
- [ ] `python3 build.py` में **PASSED** और कोई placeholder WARN नहीं
- [ ] असली फोन/ईमेल/पता/GSTIN और असली RATES
- [ ] Policies एक बार वकील/CA से जँचवाएँ (ये सामान्य drafts हैं, कानूनी सलाह नहीं)
- [ ] Razorpay test mode में एक पूरी booking आज़माएँ, फिर live key
- [ ] Blue Dart से authorised partner होने की अनुमति/लोगो-उपयोग की शर्तें जाँचें (साइट अपना लोगो इस्तेमाल करती है, Blue Dart का नहीं)
