// Study Zone Lite - Netlify Function
// /api/*  -> विद्यार्थी + एडमिन API
// /files/* -> अपलोड की गई फ़ाइलें
// डेटा और फ़ाइलें Netlify Blobs में सेव होती हैं (रीडिप्लॉय पर भी नहीं मिटतीं)।

import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";
import { SEED } from "./seed.mjs";
import { RESULT_SCRIPT } from "./inject.mjs";

export const config = { path: ["/api/*", "/files/*"] };

// Netlify Function का buffered payload लगभग 6MB है; इसलिए 4MB chunks में upload करें।
// Netlify Blobs की documented per-object सीमा 5GB है; ऐप की logical file limit भी 5GB रखी गई है।
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024 * 1024;
const CHUNK_SIZE = 4 * 1024 * 1024;
const CHUNK_MAX = 4.5 * 1024 * 1024;
const MAX_PARTS = Math.ceil(MAX_UPLOAD_BYTES / CHUNK_SIZE);
const STORED_RE = /^[a-z0-9]+-[a-f0-9]{8}\.[a-z0-9]+$/;
const fileKey = (name, i) => i ? name + "-p" + i : name;
const deleteFile = mat => Promise.all(Array.from({ length: mat.parts || 1 }, (_, i) => fileStore().delete(fileKey(mat.file, i))));
// ---------- लोगो / तस्वीर (पैक और साइट के लिए) ----------
// एडमिन में चुनी तस्वीर ब्राउज़र में छोटी (320px) होकर आती है; यहाँ सिर्फ़ असली PNG/JPG/WEBP स्वीकार होती है (SVG/HTML नहीं, ताकि कोई स्क्रिप्ट न चल सके)।
const LOGO_RE = /^logo[a-z0-9]+-[a-f0-9]{8}\.(png|jpg|webp)$/;
const MAX_LOGO_BYTES = 400 * 1024;
const LOGO_MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
const cleanLogo = v => LOGO_RE.test(String(v || "").trim()) ? String(v).trim() : "";
function sniffImage(b) {
    if (b.length > 12 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
    if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
    if (b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "webp";
    return "";
}
const CATEGORIES = ["mp-exams"];
const SECTIONS = ["pre", "mains", "syllabus", "test", "pyq", "video"];
const cleanSection = v => SECTIONS.includes(String(v || "").trim()) ? String(v).trim() : "pre";
const ALLOWED_EXT = [".pdf", ".html", ".htm", ".zip", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".jpg", ".jpeg", ".png"];
const MIME = {
    ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8", ".pdf": "application/pdf",
    ".zip": "application/zip", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".doc": "application/msword", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".ppt": "application/vnd.ms-powerpoint", ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".xls": "application/vnd.ms-excel", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
};

const dataStore = () => getStore({ name: "studyzone-data", consistency: "strong" });
const fileStore = () => getStore({ name: "studyzone-files", consistency: "strong" });
// विद्यार्थी / पेमेंट रिकॉर्ड: हर ऑर्डर अलग key में (order_xxx) - रीडिप्लॉय पर भी नहीं मिटते
const orderStore = () => getStore({ name: "studyzone-orders", consistency: "strong" });

const json = (status, obj) => new Response(JSON.stringify(obj), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});
const clean = (v, max = 300) => String(v == null ? "" : v).trim().slice(0, max);
const newId = () => crypto.randomBytes(5).toString("hex");
const isHttpUrl = u => /^https?:\/\/[^\s]+$/i.test(u);
const extOf = n => { const i = String(n).lastIndexOf("."); return i < 0 ? "" : String(n).slice(i).toLowerCase(); };

// ---------- डेटा ----------
// पैक की सूची हर रिक्वेस्ट पर ब्लॉब से न पढ़नी पड़े, इसलिए हर instance में 5 सेकंड मेमोरी में रहती है।
// एडमिन के बदलाव (withPacks / savePacks) पर यह तुरंत खाली होती है; दूसरे instance में 5 सेकंड तक पुरानी रह सकती है।
let _packsCache = { at: 0, data: null };
async function loadPacks(fresh) {
    if (!fresh && _packsCache.data && Date.now() - _packsCache.at < 5000) return _packsCache.data;
    const d = await loadPacksRaw();
    _packsCache = { at: Date.now(), data: d };
    return d;
}
async function loadPacksRaw() {
    const packs = await dataStore().get("packs", { type: "json" });
    if (packs) {
        // Police / Patwari में सिर्फ़ एक पेपर होता है: पुराने "Pre/Mains" वाले विवरण अपने-आप बदलना
        let fixed = false;
        for (const id of ["m01", "m02"]) {
            const p = packs.find(x => x.id === id), sd = SEED.find(x => x.id === id);
            if (p && sd && (p.chips || []).some(c => /pre|mains/i.test(c))) {
                p.description = sd.description; p.chips = sd.chips; p.keywords = sd.keywords; fixed = true;
            }
        }
        if (fixed) await dataStore().setJSON("packs", packs);
        // पुराने डिफ़ॉल्ट पैक (p01..p16, t01..t04) हटाकर नए MP पैक जोड़ना
        const OLD = /^[pt]\d{2}$/;
        if (packs.some(p => OLD.test(p.id))) {
            const keep = packs.filter(p => !OLD.test(p.id));
            const have = new Set(keep.map(p => p.id));
            const merged = [...keep, ...SEED.filter(p => !have.has(p.id))];
            await dataStore().setJSON("packs", merged);
            return merged;
        }
        return packs;
    }
    await dataStore().setJSON("packs", SEED);
    return JSON.parse(JSON.stringify(SEED));
}
const savePacks = packs => { _packsCache.at = 0; return dataStore().setJSON("packs", packs); };

// पैक की पूरी सूची एक ही key में है, इसलिए हर एडमिन बदलाव "जाँचकर लिखो" (ETag) से होता है:
// पढ़ने और लिखने के बीच किसी और ने सूची बदल दी तो हमारा लिखना रुकता है और काम नए डेटा पर दोबारा चलता है,
// यानी दूसरे का बदलाव मिटता नहीं। fn(packs) को {res, save, after} लौटाना है:
//   res = जवाब (Response), save = true तो packs सेव होगा, after = सेव सफल होने के बाद चलने वाला काम (जैसे फ़ाइल डिलीट)।
// fn दोबारा चल सकता है, इसलिए उसमें req की body न पढ़ें (पहले ही पढ़कर बाहर रखें)।
async function withPacks(fn) {
    for (let attempt = 0; attempt < 8; attempt++) {
        await loadPacks(true); // पहली बार seed / पुरानी migration यहीं हो जाती है
        const got = await dataStore().getWithMetadata("packs", { type: "json" });
        const packs = got && Array.isArray(got.data) ? got.data : await loadPacks(true);
        const etag = got && got.etag;
        const r = await fn(packs);
        if (!r.save) return r.res;
        _packsCache.at = 0;
        const w = await dataStore().setJSON("packs", packs, etag ? { onlyIfMatch: etag } : {});
        // पुराने @netlify/blobs में यह विकल्प नहीं चलता (modified नहीं लौटता): तब पहले जैसा ही व्यवहार रहता है
        if (w && w.modified === false) { await new Promise(ok => setTimeout(ok, 40 + Math.random() * 120)); continue; }
        _packsCache.at = 0;
        if (r.after) await Promise.resolve(r.after()).catch(e => console.error("after-save", e));
        return r.res;
    }
    return json(409, { error: "एक साथ बहुत सारे बदलाव हुए, कुछ सेकंड बाद फिर कोशिश करें।" });
}

// एक ही JSON ब्लॉब को कई लोग एक साथ बदलें तो गिनती न खोए: "जाँचकर लिखो" (ETag), टकराव पर दोबारा कोशिश।
// fn(obj) obj को जगह पर बदलता है। सफल होने पर true; बहुत भीड़ में छोड़ना पड़े तो false (गिनती best-effort है)।
async function updateJSON(store, key, fn, tries = 12) {
    for (let i = 0; i < tries; i++) {
        const g = await store.getWithMetadata(key, { type: "json" }).catch(() => null);
        const cur = g && g.data && typeof g.data === "object" && !Array.isArray(g.data) ? g.data : {};
        fn(cur);
        let w;
        try { w = await store.setJSON(key, cur, g && g.etag ? { onlyIfMatch: g.etag } : { onlyIfNew: true }); } catch (e) { w = { modified: false }; }
        if (!w || w.modified !== false) return true;
        await new Promise(ok => setTimeout(ok, 20 + Math.random() * 60 * (i + 1)));  // हर बार थोड़ा ज़्यादा रुकना
    }
    return false;
}

// ---------- Telegram सूचना (वैकल्पिक) ----------
// Netlify Environment variables में TELEGRAM_BOT_TOKEN और TELEGRAM_CHAT_ID डालने पर नई खरीद / रिफ़ंड का संदेश आपके Telegram पर आता है।
// सेट न हों तो कुछ नहीं होता। भेजने में गड़बड़ी हो तो पेमेंट या बाकी काम नहीं रुकता।
const telegramOn = () => !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
async function notify(text) {
    if (!telegramOn()) return false;
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 4000);
    try {
        const r = await fetch("https://api.telegram.org/bot" + process.env.TELEGRAM_BOT_TOKEN + "/sendMessage", {
            method: "POST", headers: { "Content-Type": "application/json" }, signal: ac.signal,
            body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text: String(text).slice(0, 3500), disable_web_page_preview: true })
        });
        if (!r.ok) console.error("telegram", r.status);
        return r.ok;
    } catch (e) { console.error("telegram", e && e.name); return false; } finally { clearTimeout(timer); }
}

// ---------- लॉगिन (stateless token) ----------
const PASSWORD = () => process.env.ADMIN_PASSWORD || "";
const TTL = 12 * 60 * 60 * 1000;
const sign = exp => crypto.createHmac("sha256", process.env.TOKEN_SECRET || ("sz-lite:" + PASSWORD())).update(String(exp)).digest("hex");
// av = "लॉगिन संस्करण": पासवर्ड बदलने या "सभी डिवाइस से लॉगआउट" पर बढ़ता है और पुराने सारे टोकन बेकार हो जाते हैं (av=0 पर पुराना टोकन-रूप ही चलता है)।
const tokSig = (exp, av) => sign(av ? exp + ":" + av : exp);
function makeToken(av) { const exp = Date.now() + TTL; return exp + "." + tokSig(exp, av || 0); }
// एडमिन का अपना पासवर्ड (hash) और av यहाँ रहते हैं; पासवर्ड यहाँ न हो तो Netlify का ADMIN_PASSWORD चलता है।
const adminMeta = () => dataStore().get("adminmeta", { type: "json" }).then(x => x && typeof x === "object" ? x : {}).catch(() => ({}));
async function adminPwOk(pw, meta) {
    pw = String(pw || "");
    if (meta.pw && meta.pw.hash && process.env.ADMIN_FORCE_ENV !== "1") return await checkPw(pw, meta.pw);
    const a = Buffer.from(pw), b = Buffer.from(PASSWORD());
    return b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}
function checkToken(token, av) {
    if (!PASSWORD() || !token) return false;
    const [exp, sig] = String(token).split(".");
    if (!exp || !sig || Number(exp) < Date.now()) return false;
    const a = Buffer.from(tokSig(exp, av || 0)), b = Buffer.from(sig);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const isAdmin = async req => checkToken((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""), (await adminMeta()).av);
// एडमिन गतिविधि लॉग: आख़िरी 500 बदलाव (कौन-सा काम, कब, किस IP से)
async function audit(action, detail, ip) {
    try { await updateJSON(dataStore(), "audit", o => { const a = Array.isArray(o.items) ? o.items : []; a.push({ t: Date.now(), a: clean(action, 40), d: clean(detail, 160), ip: String(ip || "").slice(0, 45) }); o.items = a.slice(-500); }); } catch (e) { console.error("audit", e); }
}
// /api/hit पर भीड़ की रोक (हर instance में, हर IP पर मिनट में 30; बेकार गिनती/खर्च से बचाव)
const _hitRl = new Map();
function hitLimited(ip) {
    const now = Date.now(); let e = _hitRl.get(ip);
    if (!e || e.u < now) { e = { c: 0, u: now + 60000 }; if (_hitRl.size > 5000) _hitRl.clear(); _hitRl.set(ip, e); }
    return ++e.c > 30;
}

// ---------- गलत कोशिशों की रोक (Netlify Blobs में, ताकि सारे सर्वर-instances एक ही गिनती देखें) ----------
// हर key (जैसे "sl"+IP, "rp"+PaymentID) पर गलत कोशिशें गिनी जाती हैं; max पार होने पर LIMIT_WINDOW तक रोक।
// हर नई गलत कोशिश रोक की अवधि आगे बढ़ाती है; शांत रहने के बाद गिनती अपने-आप शून्य हो जाती है।
// सही लॉगिन IP की गिनती शून्य नहीं करता (वरना हमलावर अपने सही खाते से बीच-बीच में गिनती मिटा सकता है)।
// ध्यान: कोई एक उपयोगकर्ता सीमा से ज़्यादा भेजे तो ही रुकता है; Blobs चल न रहा हो तो रोक नहीं लगती (fail-open)।
const LIMIT_WINDOW = 10 * 60 * 1000;
const limitStore = () => getStore({ name: "studyzone-limits", consistency: "strong" });
const rlKey = k => "rl-" + crypto.createHash("sha256").update(String(k)).digest("hex").slice(0, 32);
async function blocked(k, max = 5) {
    const a = await limitStore().get(rlKey(k), { type: "json" }).catch(() => null);
    return !!a && a.c >= max && a.u > Date.now();
}
async function noteLogin(k, ok) {
    if (ok) return;
    const st = limitStore(), key = rlKey(k);
    for (let i = 0; i < 10; i++) {
        if (i) await new Promise(ok => setTimeout(ok, Math.random() * 40));
        const got = await st.getWithMetadata(key, { type: "json" }).catch(() => null);
        let a = got && got.data;
        if (!a || !(a.u > Date.now())) a = { c: 0, u: 0 };
        a.c++; a.u = Date.now() + LIMIT_WINDOW;
        const w = await st.setJSON(key, a, got && got.etag ? { onlyIfMatch: got.etag } : { onlyIfNew: true }).catch(() => null);
        if (!w || w.modified !== false) return;
    }
}
const clearLimit = k => limitStore().delete(rlKey(k)).catch(() => {});

function packFromBody(b, existing) {
    const title = clean(b.title, 120);
    if (!title) throw new Error("नाम ज़रूरी है");
    const chips = (Array.isArray(b.chips) ? b.chips : clean(b.chips, 400).split(","))
        .map(s => clean(s, 40)).filter(Boolean).slice(0, 8);
    const icon = /^fas fa-[a-z0-9-]+$/.test(clean(b.icon, 50)) ? clean(b.icon, 50) : "fas fa-book";
    const description = clean(b.description, 300);
    return {
        category: CATEGORIES.includes(b.category) ? b.category : (existing ? existing.category : "mp-exams"),
        title, description, icon, chips,
        price: Math.max(0, Math.min(50000, Math.floor(Number(b.price) || 0))),
        badge: clean(b.badge, 30) || title.slice(0, 20),
        banner: b.banner === undefined ? !!(existing && existing.banner) : !!b.banner,
        // logo न भेजा गया हो (जैसे सिर्फ़ कीमत बदलते समय) तो पुराना बना रहे; खाली भेजा तो हट जाए
        logo: b.logo === undefined ? cleanLogo(existing && existing.logo) : cleanLogo(b.logo),
        keywords: [...new Set(((existing && existing.keywords ? existing.keywords + " " : "") + [title, description, ...chips].join(" ")).toLowerCase().split(/\s+/).filter(Boolean))].join(" ").slice(0, 1000)
    };
}


// ---------- पेमेंट (Razorpay) ----------
// Netlify → Environment variables: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET (Secret कभी कोड में न डालें)
const RZP_KEY = () => process.env.RAZORPAY_KEY_ID || "";
const RZP_SECRET = () => process.env.RAZORPAY_KEY_SECRET || "";
async function rzp(method, path, body) {
    const auth = "Basic " + Buffer.from(RZP_KEY() + ":" + RZP_SECRET()).toString("base64");
    const r = await fetch("https://api.razorpay.com/v1" + path, {
        method, headers: { Authorization: auth, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { console.error("razorpay", r.status, JSON.stringify(d && d.error)); throw new Error("पेमेंट सेवा में गड़बड़ी, थोड़ी देर बाद कोशिश करें"); }
    return d;
}
const accessSign = (packId, payId) => crypto.createHmac("sha256", process.env.TOKEN_SECRET || ("sz-access:" + RZP_SECRET())).update(packId + ":" + payId).digest("hex").slice(0, 32);
const makeAccess = (packId, payId) => payId + "." + accessSign(packId, payId);
function checkAccess(packId, token) {
    if (!RZP_SECRET() || !token) return false;
    const [pay, sig] = String(token).split(".");
    if (!/^pay_[A-Za-z0-9]{6,30}$/.test(pay || "") || !sig) return false;
    const a = Buffer.from(accessSign(packId, pay)), b = Buffer.from(sig);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const isPaid = p => Number(p && p.price) > 0;
// आम विद्यार्थियों को पेड पैक की फ़ाइलों/लिंक की सूची नहीं दिखती
// जिस नोट्स के नाम में "सैंपल" या "sample" हो, वह पेड पैक में भी सबको फ्री दिखता है
const isSample = m => /सैंपल|sample|(?<![\p{L}\p{M}])(free|demo|फ्री|फ़्री|डेमो)(?![\p{L}\p{M}])/iu.test((m && m.title) || "");
// ड्राफ्ट (hidden) मटेरियल विद्यार्थी की सूची, गिनती और sitemap में नहीं आते
const isShown = m => !(m && m.hidden);
const publicPack = p => {
    const shown = (p.materials || []).filter(isShown);
    if (isPaid(p)) return Object.assign({}, p, { locked: true, count: shown.length, materials: shown.filter(isSample) });
    return shown.length === (p.materials || []).length ? p : Object.assign({}, p, { materials: shown });
};
const cleanPhone = v => String(v || "").replace(/\D/g, "").slice(-10);
const PHONE_RE = /^[6-9]\d{9}$/;
const ORDER_RE = /^order_[A-Za-z0-9]{6,30}$/, PAY_RE = /^pay_[A-Za-z0-9]{6,30}$/;

// ---------- कूपन कोड ----------
// हर कूपन dataStore में अपनी अलग key "cpn_<CODE>" में रहता है। used (कितनी बार चला) तब बढ़ता है जब पेमेंट पूरा हो जाए (markPaid),
// ऑर्डर बनाते समय नहीं। इसलिए कोई ऑर्डर बनाकर छोड़ दे तो कूपन की गिनती नहीं घटती।
const CPN_RE = /^[A-Z0-9]{3,20}$/;
const cpnCode = v => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
const getCoupon = code => CPN_RE.test(code || "") ? dataStore().get("cpn_" + code, { type: "json" }).catch(() => null) : Promise.resolve(null);
// कूपन चलने लायक न हो तो वजह (हिंदी में), ठीक हो तो खाली
function couponError(c, pack) {
    if (!c || c.active === false) return "यह कूपन कोड सही नहीं है";
    if (c.expires && Date.parse(c.expires + "T23:59:59+05:30") < Date.now()) return "यह कूपन खत्म हो चुका है";
    if (c.maxUses > 0 && (c.used || 0) >= c.maxUses) return "इस कूपन की सीमा पूरी हो चुकी है";
    if (Array.isArray(c.packs) && c.packs.length && !c.packs.includes(pack.id)) return "यह कूपन इस पैक पर नहीं चलता";
    return "";
}
// छूट के बाद कीमत: Razorpay में कम से कम ₹1 का ऑर्डर बनता है, इसलिए पूरी (100%) छूट नहीं दी जाती
function priceWith(pack, c) {
    const list = Math.round(Number(pack.price) || 0);
    if (!c) return { list, discount: 0, final: list };
    let d = c.type === "percent" ? Math.floor(list * Number(c.value) / 100) : Math.round(Number(c.value) || 0);
    d = Math.max(0, Math.min(d, list - 1));
    return { list, discount: d, final: list - d };
}
async function bumpCoupon(code) {
    if (!CPN_RE.test(code || "")) return;
    for (let i = 0; i < 6; i++) {
        const got = await dataStore().getWithMetadata("cpn_" + code, { type: "json" }).catch(() => null);
        if (!got || !got.data) return;
        const c = got.data; c.used = (c.used || 0) + 1;
        const w = await dataStore().setJSON("cpn_" + code, c, got.etag ? { onlyIfMatch: got.etag } : {}).catch(() => null);
        if (!(w && w.modified === false)) return;
        await new Promise(ok => setTimeout(ok, 40 + Math.random() * 120));
    }
}
async function listCoupons() {
    const l = await dataStore().list({ prefix: "cpn_" });
    const got = await Promise.all(l.blobs.map(b => dataStore().get(b.key, { type: "json" }).catch(() => null)));
    return got.filter(Boolean).sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
}

// ---------- रसीद (Invoice) ----------
const escH = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inr = n => "₹" + (Math.round(Number(n) * 100) / 100).toLocaleString("en-IN");
function invoiceNo(rec) {
    const t = new Date(Date.parse(rec.paidAt || rec.createdAt) + 19800000), d = isNaN(t) ? new Date() : t;
    return "SZ-" + d.toISOString().slice(0, 10).replace(/-/g, "") + "-" + String(rec.orderId || "").slice(-6).toUpperCase();
}
function invoiceHtml(rec, st) {
    st = st || {};
    const seller = clean(st.invoiceName, 80) || "Study Zone - Krapansh Prajapati";
    const addr = clean(st.invoiceAddress, 200), gst = clean(st.invoiceGstin, 20).toUpperCase();
    const contact = clean(st.invoiceContact, 120) || "kripanshofficial@gmail.com · +91 7869952173";
    const list = Number(rec.listPrice) || Number(rec.amount) || 0, disc = Number(rec.discount) || 0, paid = Number(rec.amount) || 0;
    const refunded = rec.status === "refunded";
    const when = new Date(Date.parse(rec.paidAt || rec.createdAt) || Date.now()).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    return `<!DOCTYPE html><html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Receipt ${escH(invoiceNo(rec))}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f4f6;font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Devanagari",sans-serif;color:#1f2937;font-size:14px}
.in{max-width:720px;margin:16px auto;background:#fff;padding:24px;border-radius:10px;box-shadow:0 2px 10px rgba(0,0,0,.08);position:relative}
h1{margin:0;font-size:20px}.mut{color:#6b7280;font-size:12.5px}.top{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;border-bottom:2px solid #ff416c;padding-bottom:12px;margin-bottom:14px}
.two{display:flex;gap:16px;flex-wrap:wrap;margin-bottom:14px}.two>div{flex:1 1 220px}.lb{font-size:11.5px;color:#6b7280;text-transform:uppercase;letter-spacing:.04em;margin-bottom:3px}
table{width:100%;border-collapse:collapse;margin:8px 0}th,td{padding:9px 8px;border-bottom:1px solid #e5e7eb;text-align:left;vertical-align:top}th{background:#f9fafb;font-size:12.5px}td.r,th.r{text-align:right;white-space:nowrap}
.tot td{font-weight:700;font-size:15px;border-bottom:0}.stamp{display:inline-block;padding:3px 10px;border-radius:6px;font-weight:700;font-size:12.5px;margin-top:6px;${refunded ? "background:#fde8e8;color:#b42318" : "background:#e6f4ea;color:#1a7f37"}}
.pid{overflow-wrap:anywhere}.note{margin-top:16px;font-size:12px;color:#6b7280;line-height:1.6}
.btn{display:inline-block;margin:0 auto 14px;padding:10px 18px;background:#ff416c;color:#fff;border:0;border-radius:8px;font-size:14px;font-weight:600;cursor:pointer}
@media print{body{background:#fff}.in{box-shadow:none;margin:0;max-width:none}.noprint{display:none}}
</style></head><body><div class="in">
<div class="noprint" style="text-align:center"><button class="btn" onclick="window.print()">🖨️ Print / PDF सेव करें</button></div>
<div class="top"><div><h1>रसीद / Payment Receipt</h1><div class="mut">Receipt No: <b>${escH(invoiceNo(rec))}</b><br>Date: ${escH(when)} (IST)</div><div class="stamp">${refunded ? "REFUNDED / रिफ़ंड" : "PAID / भुगतान हुआ"}</div></div>
<div style="text-align:right"><b>${escH(seller)}</b>${addr ? "<br><span class=\"mut\">" + escH(addr) + "</span>" : ""}${gst ? "<br><span class=\"mut\">GSTIN: " + escH(gst) + "</span>" : ""}<br><span class="mut">${escH(contact)}</span></div></div>
<div class="two"><div><div class="lb">खरीदार / Billed to</div><b>${escH(rec.name)}</b><br>${PHONE_RE.test(rec.phone || "") ? "📱 " + escH(rec.phone) : ""}${rec.email ? "<br>✉️ " + escH(rec.email) : ""}</div>
<div><div class="lb">भुगतान / Payment</div>Razorpay<br><span class="pid">Payment ID: ${escH(rec.paymentId)}<br>Order ID: ${escH(rec.orderId)}</span></div></div>
<table><thead><tr><th>विवरण / Item</th><th class="r">कीमत</th></tr></thead><tbody>
<tr><td>${escH(rec.packTitle)}<div class="mut">Study Zone डिजिटल नोट्स पैक</div></td><td class="r">${inr(list)}</td></tr>
${disc > 0 ? `<tr><td>कूपन छूट${rec.coupon ? " (" + escH(rec.coupon) + ")" : ""}</td><td class="r">- ${inr(disc)}</td></tr>` : ""}
<tr class="tot"><td>कुल चुकाया / Total paid</td><td class="r">${inr(paid)}</td></tr></tbody></table>
<div class="note">यह कंप्यूटर से बनी रसीद है, इसमें हस्ताक्षर की ज़रूरत नहीं।${refunded ? " इस भुगतान का रिफ़ंड हो चुका है।" : ""} रिफ़ंड और नियमों की जानकारी साइट के \"नियम, प्राइवेसी व रिफ़ंड नीति\" पेज पर है।</div>
</div></body></html>`;
}
const htmlResp = html => new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

// ---------- विद्यार्थी / खरीद रिकॉर्ड ----------
// समय-क्रम की सूची (नए ऊपर) बिना हर रिकॉर्ड पढ़े बनाने के लिए हर ऑर्डर/खाते का एक हल्का "पॉइंटर" key रखा जाता है:
// <prefix><13 अंकों का समय>_<रिकॉर्ड की key>। वह हमेशा एक ही बनता है, इसलिए बार-बार लिखने पर नया नहीं जुड़ता और टकराव भी नहीं होता।
const ptrTs = iso => String(Math.max(0, Date.parse(iso) || Date.now())).padStart(13, "0");
async function saveOrderRecord(rec) {
    await orderStore().setJSON(rec.orderId, rec);
    await orderStore().set("oidx_" + ptrTs(rec.createdAt) + "_" + rec.orderId, "1").catch(e => console.error("oidx", e));
    return rec;
}
// एडमिन की लंबी सूचियाँ पेज-दर-पेज: सिर्फ़ key-सूची (सस्ती) से क्रम बनता है और सिर्फ़ उसी पेज के रिकॉर्ड पढ़े जाते हैं।
// पॉइंटर वाले (नए) रिकॉर्ड पहले, नए से पुराने; पॉइंटर से पहले के पुराने रिकॉर्ड सबसे बाद में।
async function pagedRecords(store, recPrefix, ptrPrefix, cursor, limit) {
    const [pk, rk] = await Promise.all([store.list({ prefix: ptrPrefix }), store.list({ prefix: recPrefix })]);
    const fromPtr = [...new Set(pk.blobs.map(b => b.key).sort().reverse().map(k => k.slice(ptrPrefix.length + 14)))];
    const have = new Set(fromPtr);
    const seq = fromPtr.concat(rk.blobs.map(b => b.key).filter(k => !have.has(k)).sort());
    const start = Math.max(0, Math.min(seq.length, Math.floor(Number(cursor)) || 0)), size = Math.max(1, Math.min(100, Math.floor(Number(limit)) || 50));
    const keys = seq.slice(start, start + size), items = [];
    for (let i = 0; i < keys.length; i += 20) {
        const got = await Promise.all(keys.slice(i, i + 20).map(k => store.get(k, { type: "json" }).catch(() => null)));
        items.push(...got.filter(Boolean));
    }
    return { items, total: seq.length, next: start + size < seq.length ? start + size : null };
}
// पेमेंट पूरा होने पर रिकॉर्ड "paid" करना (verify, webhook और restore तीनों यहीं आते हैं)
async function markPaid(order, pid) {
    const n = order.notes || {};
    let rec = await orderStore().get(order.id, { type: "json" }).catch(() => null);
    if (!rec) rec = { orderId: order.id, packId: n.pack || "", packTitle: n.packTitle || "", name: n.name || "", phone: cleanPhone(n.phone), email: n.email || "", coupon: n.coupon || "", amount: Math.round((order.amount || 0) / 100), createdAt: order.created_at ? new Date(order.created_at * 1000).toISOString() : new Date().toISOString() };
    // लॉगिन वाले विद्यार्थी का ऑर्डर (notes.acct=1) उसके खाते में हमेशा के लिए जुड़ जाता है
    const attach = () => (n.acct === "1" && n.pack) ? attachPurchase(cleanPhone(n.phone), n.pack, pid).catch(e => console.error("attach", e)) : null;
    // payment ID → (खरीदार का मोबाइल, पैक) की खोज-सूची, ताकि बाद में पता चले कि यह खरीद किस खाते की है
    await orderStore().setJSON("payidx_" + pid, { orderId: order.id, phone: cleanPhone(n.phone), packId: n.pack || "" }).catch(e => console.error("payidx", e));
    if (rec.status === "paid" && rec.paymentId === pid) { await attach(); return rec; }
    rec.status = "paid"; rec.paymentId = pid; rec.paidAt = rec.paidAt || new Date().toISOString();
    // कूपन की गिनती एक ऑर्डर के लिए सिर्फ़ एक बार बढ़ती है (verify, webhook, restore तीनों यहीं आते हैं)
    const countCpn = !!(rec.coupon && !rec.couponCounted);
    if (countCpn) rec.couponCounted = true;
    const notifyNow = !rec.notified; rec.notified = true;  // verify और webhook दोनों आएँ तो भी सूचना एक बार
    const mailNow = !rec.receiptMailed && mailReady(); if (mailNow) rec.receiptMailed = true;  // रसीद ईमेल भी एक ही बार
    const saved = await saveOrderRecord(rec); await attach();
    if (mailNow) await mailReceipt(saved, n).catch(e => console.error("receipt", e));
    if (notifyNow) await notify("💰 नई खरीद\n" + (rec.packTitle || rec.packId) + " · ₹" + rec.amount + (rec.coupon ? " (कूपन " + rec.coupon + ")" : "") + "\n" + (rec.name || "-") + " · " + (rec.phone || "-"));
    if (countCpn) await bumpCoupon(rec.coupon).catch(e => console.error("coupon count", e));
    return saved;
}
// ---------- रसीद PDF (अंग्रेज़ी में; सिर्फ़ pdf-lib के बिल्ट-इन फ़ॉन्ट, इसलिए हिंदी अक्षर PDF में नहीं आते) ----------
const pdfTxt = (v, fb) => { const t = String(v == null ? "" : v).replace(/[^\x20-\x7E]/g, "").replace(/\s+/g, " ").trim(); return t || fb || ""; };
const pdfRs = n => "Rs. " + (Math.round(Number(n) * 100) / 100).toLocaleString("en-IN");
async function receiptPdf(rec, st) {
    const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
    st = st || {};
    const doc = await PDFDocument.create(), page = doc.addPage([595, 842]);
    const f = await doc.embedFont(StandardFonts.Helvetica), fb = await doc.embedFont(StandardFonts.HelveticaBold);
    const ink = rgb(0.13, 0.1, 0.2), mut = rgb(0.4, 0.4, 0.46), brand = rgb(0.42, 0.2, 0.75), line = rgb(0.85, 0.85, 0.9);
    const L = 50, R = 545; let y = 790;
    const T = (s, x, yy, size, font, color) => page.drawText(pdfTxt(s), { x, y: yy, size: size || 10, font: font || f, color: color || ink });
    const TR = (s, yy, size, font, color) => { const t = pdfTxt(s), w = (font || f).widthOfTextAtSize(t, size || 10); page.drawText(t, { x: R - w, y: yy, size: size || 10, font: font || f, color: color || ink }); };
    const seller = pdfTxt(st.invoiceName, "Study Zone - Krapansh Prajapati"), addr = pdfTxt(st.invoiceAddress), gst = pdfTxt(st.invoiceGstin).toUpperCase();
    const contact = pdfTxt(st.invoiceContact, "kripanshofficial@gmail.com | +91 7869952173");
    const refunded = rec.status === "refunded";
    const when = new Date(Date.parse(rec.paidAt || rec.createdAt) || Date.now()).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    T("Payment Receipt", L, y, 22, fb, brand);
    TR(refunded ? "REFUNDED" : "PAID", y + 3, 14, fb, refunded ? rgb(0.8, 0.2, 0.2) : rgb(0.1, 0.55, 0.3));
    y -= 22; T("Receipt No: " + invoiceNo(rec), L, y, 10, fb); y -= 14; T("Date: " + when + " (IST)", L, y, 10, f, mut);
    y -= 14; page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 1, color: line });
    y -= 24; T("FROM", L, y, 8, fb, mut); T("BILLED TO", 320, y, 8, fb, mut);
    y -= 14; T(seller, L, y, 11, fb);
    const realPhone = /^[6-9]\d{9}$/.test(rec.phone || "");
    T(pdfTxt(rec.name, "Student"), 320, y, 11, fb);
    let ya = y - 14, yb = y - 14;
    if (addr) { T(addr.slice(0, 48), L, ya, 9, f, mut); ya -= 12; }
    if (gst) { T("GSTIN: " + gst, L, ya, 9, f, mut); ya -= 12; }
    T(contact.slice(0, 52), L, ya, 9, f, mut); ya -= 12;
    if (rec.email) { T(String(rec.email).slice(0, 40), 320, yb, 9, f, mut); yb -= 12; }
    if (realPhone) { T("Mobile: " + rec.phone, 320, yb, 9, f, mut); yb -= 12; }
    y = Math.min(ya, yb) - 14;
    page.drawRectangle({ x: L, y: y - 6, width: R - L, height: 22, color: rgb(0.95, 0.93, 0.99) });
    T("Item", L + 8, y, 10, fb, brand); TR("Amount", y, 10, fb, brand);
    y -= 26; const pt = pdfTxt(rec.packTitle); T((pt.length >= 6 ? pt : "Study Zone Notes Pack" + (rec.packId ? " (" + pdfTxt(rec.packId) + ")" : "")).slice(0, 70), L + 8, y, 11, f); TR(pdfRs(Number(rec.listPrice) || Number(rec.amount) || 0), y, 11);
    const disc = Number(rec.discount) || 0;
    if (disc > 0) { y -= 20; T("Discount" + (rec.coupon ? " (coupon " + pdfTxt(rec.coupon) + ")" : ""), L + 8, y, 10, f, mut); TR("- " + pdfRs(disc), y, 10, f, mut); }
    y -= 12; page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 1, color: line });
    y -= 22; T("Total paid", L + 8, y, 13, fb); TR(pdfRs(Number(rec.amount) || 0), y, 13, fb, brand);
    y -= 34; T("Payment details", L, y, 9, fb, mut);
    y -= 15; T("Payment ID: " + pdfTxt(rec.paymentId, "-"), L, y, 10);
    y -= 14; T("Order ID: " + pdfTxt(rec.orderId, "-"), L, y, 10);
    y -= 14; T("Payment method: Razorpay (online)", L, y, 10);
    y -= 40; T("This is a computer-generated receipt and does not need a signature.", L, y, 9, f, mut);
    y -= 12; T("For any help, contact: " + contact.slice(0, 60), L, y, 9, f, mut);
    return Buffer.from(await doc.save());
}

// पेमेंट की रसीद विद्यार्थी की ईमेल पर (अटैचमेंट के साथ, ताकि Gmail में हमेशा सुरक्षित रहे और प्रिंट हो सके)
async function mailReceipt(rec, n) {
    let to = MAIL_RE.test(rec.email || "") ? rec.email : "";
    if (!to) { const s = await getStudent(cleanPhone(rec.phone || (n && n.phone))); if (s && MAIL_RE.test(s.email || "")) to = s.email; }
    const undo = async () => { rec.receiptMailed = false; await saveOrderRecord(rec); };
    if (!to) return undo();
    try {
        const settings = (await dataStore().get("settings", { type: "json" }).catch(() => null)) || {};
        const html = invoiceHtml(rec, settings), no = invoiceNo(rec);
        let files;
        try { files = [{ filename: "Receipt-" + no + ".pdf", content: await receiptPdf(rec, settings), contentType: "application/pdf" }]; }
        catch (e) { console.error("receipt pdf", e); files = [{ filename: "Receipt-" + no + ".html", content: html, contentType: "text/html; charset=utf-8" }]; }
        await sendMail(to, "Study Zone रसीद " + no + " · " + (rec.packTitle || "") + " · ₹" + rec.amount,
            "नमस्ते " + (rec.name || "") + ",\n\nआपके पेमेंट के लिए धन्यवाद। रसीद (" + no + ") PDF के रूप में इस ईमेल के साथ लगी है। इसे प्रिंट भी कर सकते हैं। रसीद वेबसाइट में लॉगिन करके \"मेरा खाता\" से भी खुल जाती है।\n\n- Study Zone",
            html, files);
    } catch (e) { console.error("receipt mail", e); await undo(); }
}
// किसी Payment ID की खरीद किसके मोबाइल और किस पैक की है (अपनी सूची से, न मिले तो Razorpay से पूछकर सेव)
async function paymentOwner(pid) {
    if (!PAY_RE.test(pid || "")) return null;
    const idx = await orderStore().get("payidx_" + pid, { type: "json" }).catch(() => null);
    if (idx && idx.phone && idx.packId) return idx;
    try {
        const pay = await rzp("GET", "/payments/" + pid);
        if (!ORDER_RE.test(pay.order_id || "")) return null;
        const order = await rzp("GET", "/orders/" + pay.order_id), n = order.notes || {};
        const o = { orderId: order.id, phone: cleanPhone(n.phone), packId: n.pack || "" };
        if (!o.phone || !o.packId) return null;
        await orderStore().setJSON("payidx_" + pid, o).catch(() => {});
        return o;
    } catch (e) { return null; }
}
const revokedKey = pid => "revoked-" + pid;
const isRevoked = async pid => !!(await orderStore().getMetadata(revokedKey(pid)).catch(() => null));
// टोकन सही हो और पेमेंट रिफ़ंड/बंद न किया गया हो
async function hasAccess(packId, token) {
    if (!checkAccess(packId, token)) return false;
    return !(await isRevoked(String(token).split(".")[0]));
}
// ---- फ़ाइल खोलने का छोटी अवधि वाला टोकन ----
// खरीद वाला टोकन (pay_xxx.sig) अब सिर्फ़ "खरीद का सबूत" है और फ़ाइल सीधे नहीं खोलता। फ़ाइल /files/...?t= में सिर्फ़ यह टोकन चलता है,
// जो /api/unlock से मिलता है: उसके लिए खरीदने वाले खाते में लॉगिन ज़रूरी है, और वह FILE_TTL बाद अपने-आप बेकार हो जाता है।
// इसलिए लीक हुआ लिंक/टोकन हमेशा नहीं चलता।
const FILE_TTL = 6 * 60 * 60 * 1000;
const fileSig = (packId, pid, exp) => crypto.createHmac("sha256", process.env.TOKEN_SECRET || ("sz-access:" + RZP_SECRET())).update("f:" + packId + ":" + pid + ":" + exp).digest("hex").slice(0, 32);
const makeFileToken = (packId, pid) => { const exp = Date.now() + FILE_TTL; return exp + "." + pid + "." + fileSig(packId, pid, exp); };
async function checkFileToken(packId, token) {
    if (!RZP_SECRET() || !token) return false;
    const [exp, pid, sig] = String(token).split(".");
    if (!/^\d{10,15}$/.test(exp || "") || Number(exp) < Date.now() || !PAY_RE.test(pid || "") || !sig) return false;
    const a = Buffer.from(fileSig(packId, pid, exp)), b = Buffer.from(sig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    return !(await isRevoked(pid));
}
async function setRefunded(orderId, pid, on) {
    const rec = await orderStore().get(orderId, { type: "json" }).catch(() => null);
    if (rec) { rec.status = on ? "refunded" : "paid"; if (on) rec.refundedAt = new Date().toISOString(); else delete rec.refundedAt; await saveOrderRecord(rec); }
    if (on) await orderStore().set(revokedKey(pid), "1"); else await orderStore().delete(revokedKey(pid));
    return rec;
}


// ---------- Gmail से ईमेल (पासवर्ड रीसेट कोड) ----------
// Netlify env: GMAIL_USER = आपका Gmail पता, GMAIL_APP_PASSWORD = Google "App password" (16 अक्षर; 2-Step Verification चालू होना ज़रूरी)।
const mailReady = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
async function sendMail(to, subject, text, html, attachments) {
    const nm = await import("nodemailer");
    const tr = (nm.default || nm).createTransport({ service: "gmail", auth: { user: process.env.GMAIL_USER, pass: String(process.env.GMAIL_APP_PASSWORD).replace(/\s+/g, "") } });
    await tr.sendMail({ from: '"Study Zone" <' + process.env.GMAIL_USER + ">", to, subject, text, html, attachments });
}
const resetHash = (code, salt) => crypto.createHash("sha256").update(salt + ":" + code + ":" + STUDENT_SECRET()).digest("hex");
const MAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// खाते की पहचान (भीतर "phone" नाम से): असली मोबाइल (6-9 से शुरू) या, मोबाइल न देने पर, 1 से शुरू होने वाला अपने-आप बना 10 अंकों का नंबर
const UID_RE = /^[1-9]\d{9}$/;
const emailKey = email => crypto.createHash("sha256").update("em:" + email).digest("hex").slice(0, 32);
// ईमेल से खाता ढूँढना: पहले सूची (em_), न मिले तो सभी खातों में खोज और फिर सूची में दर्ज
const findStudentByEmail = async email => {
    const eh = emailKey(email), st = studentStore();
    const ix = await st.get("em_" + eh, { type: "json" }).catch(() => null);
    if (ix && ix.u) { const x = await getStudent(ix.u); if (x && String(x.email || "").toLowerCase() === email) return x; }
    let cur = 0, best = null;
    for (let i = 0; i < 200; i++) {
        const pg = await pagedRecords(st, "u_", "sidx_", cur, 100);
        for (const x of pg.items) if (x && String(x.email || "").toLowerCase() === email && (!best || String(x.lastLogin || "") > String(best.lastLogin || ""))) best = x;
        if (pg.next == null) break; cur = pg.next;
    }
    if (best) await st.setJSON("em_" + eh, { u: best.phone }).catch(() => {});
    return best;
};
const setEmailIndex = (email, uid) => email ? studentStore().setJSON("em_" + emailKey(email), { u: uid }).catch(() => {}) : null;

// ---------- विद्यार्थी खाते (मोबाइल + पासवर्ड) ----------
// खाता: studyzone-students में u_<मोबाइल> (नाम, पासवर्ड hash, खरीदे पैक), प्रगति: d_<मोबाइल>
const studentStore = () => getStore({ name: "studyzone-students", consistency: "strong" });
const STUDENT_SECRET = () => process.env.TOKEN_SECRET || (PASSWORD() ? "sz-student:" + PASSWORD() : "");
const STUDENT_TTL = 365 * 24 * 60 * 60 * 1000;
const getStudent = phone => studentStore().get("u_" + phone, { type: "json" }).catch(() => null);
const putStudent = s => studentStore().setJSON("u_" + s.phone, s);
const hashPw = (pw, salt) => new Promise((ok, no) => crypto.scrypt(String(pw), salt, 32, (e, k) => e ? no(e) : ok(k.toString("hex"))));
async function checkPw(pw, s) {
    const a = Buffer.from(await hashPw(pw, s.salt)), b = Buffer.from(s.hash || "");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}
async function setPw(s, pw) { s.salt = crypto.randomBytes(16).toString("hex"); s.hash = await hashPw(pw, s.salt); s.pv = (s.pv || 0) + 1; s.fails = 0; s.lockUntil = 0; }
const studentSig = body => crypto.createHmac("sha256", STUDENT_SECRET()).update(body).digest("hex");
function makeStudentToken(s) {
    const body = Buffer.from(JSON.stringify({ p: s.phone, v: s.pv || 1, e: Date.now() + STUDENT_TTL })).toString("base64url");
    return body + "." + studentSig(body);
}
async function studentFromReq(req) {
    if (!STUDENT_SECRET()) return null;
    const [body, sig] = String(req.headers.get("x-student-token") || "").split(".");
    if (!body || !sig) return null;
    const a = Buffer.from(studentSig(body)), b = Buffer.from(sig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    let t; try { t = JSON.parse(Buffer.from(body, "base64url").toString()); } catch (e) { return null; }
    if (!t || !UID_RE.test(t.p || "") || Number(t.e) < Date.now()) return null;
    const s = await getStudent(t.p);
    return s && (s.pv || 1) === t.v ? s : null;
}
const publicStudent = s => ({ name: s.name, phone: PHONE_RE.test(s.phone || "") ? s.phone : "", email: s.email || "", createdAt: s.createdAt });
async function attachPurchase(phone, packId, pid) {
    if (!UID_RE.test(phone || "") || !packId || !PAY_RE.test(pid || "")) return;
    const s = await getStudent(phone);
    if (!s) return;
    s.purchases = s.purchases || {};
    if (s.purchases[packId] === pid) return;
    s.purchases[packId] = pid; await putStudent(s);
}
async function accessMap(s) {
    const out = {};
    for (const [packId, pid] of Object.entries(s.purchases || {})) if (!(await isRevoked(pid))) out[packId] = makeAccess(packId, pid);
    return out;
}

// प्रगति (देखे हुए नोट्स, क्विज़ स्ट्रीक/इतिहास, सेव किए नोट्स) - हमेशा के लिए खाते में
const ID_RE = /^[a-z0-9]{4,20}$/;
const int = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
function cleanData(d) {
    d = d && typeof d === "object" ? d : {};
    const ids = (a, n) => [...new Set((Array.isArray(a) ? a : []).map(x => String(x)).filter(x => ID_RE.test(x)))].slice(-n);
    const st = d.streak && typeof d.streak === "object" ? d.streak : {};
    const history = (Array.isArray(d.history) ? d.history : []).map(h => ({ d: int(h && h.d, 99999), s: int(h && h.s, 50), t: int(h && h.t, 50) })).filter(h => h.d > 0 && h.t > 0).slice(-120);
    return { seen: ids(d.seen, 2000), saved: ids(d.saved, 500), streak: { n: int(st.n, 9999), last: int(st.last, 99999) }, quizDone: int(d.quizDone, 99999), history };
}
function mergeData(oldD, incD, first) {
    const o = cleanData(oldD), n = cleanData(incD);
    const byDay = new Map();
    for (const h of [...o.history, ...n.history]) { const p = byDay.get(h.d); if (!p || h.s > p.s) byDay.set(h.d, h); }
    return {
        seen: [...new Set([...o.seen, ...n.seen])].slice(-2000),
        saved: first ? [...new Set([...o.saved, ...n.saved])].slice(-500) : n.saved,
        streak: (n.streak.last > o.streak.last || (n.streak.last === o.streak.last && n.streak.n > o.streak.n)) ? n.streak : o.streak,
        quizDone: Math.max(o.quizDone, n.quizDone),
        history: [...byDay.values()].sort((a, b) => a.d - b.d).slice(-120)
    };
}
const getResults = phone => studentStore().get("r_" + phone, { type: "json" }).then(a => Array.isArray(a) ? a : []).catch(() => []);
const sint = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
function cleanResult(b) {
    const parts = {};
    for (const [k, v] of Object.entries(b.parts && typeof b.parts === "object" ? b.parts : {}).slice(0, 8)) parts[clean(k, 30)] = { t: sint(v && v.t, 0, 500), c: sint(v && v.c, 0, 500), w: sint(v && v.w, 0, 500), u: sint(v && v.u, 0, 500) };
    return { id: clean(b.rid, 30), testId: clean(b.testId, 80).replace(/[^A-Za-z0-9._-]/g, ""), title: clean(b.title, 120), marks: sint(b.marks, -9999, 9999), max: sint(b.max, 0, 9999), correct: sint(b.correct, 0, 500), wrong: sint(b.wrong, 0, 500), skipped: sint(b.skipped, 0, 500), total: sint(b.total, 0, 500), used: sint(b.used, 0, 86400), parts, at: new Date().toISOString() };
}
// टेस्ट लीडरबोर्ड: हर टेस्ट का एक रिकॉर्ड {मोबाइल: {n: पहला नाम, m: अंक, x: कुल अंक, u: समय}}, हर विद्यार्थी का सबसे अच्छा प्रयास
const lbKey = t => "lb_" + t;
async function lbUpdate(testId, phone, name, e) {
    const st = studentStore(), key = lbKey(testId);
    const ent = { n: String(name || "").trim().split(/\s+/)[0].slice(0, 14), m: e.marks, x: e.max, u: e.used };
    for (let i = 0; i < 5; i++) {
        const g = await st.getWithMetadata(key, { type: "json" }).catch(() => null);
        const map = g && g.data && typeof g.data === "object" ? g.data : {};
        const old = map[phone];
        if (old && (old.m > ent.m || (old.m === ent.m && old.u <= ent.u))) return;
        map[phone] = ent;
        const ks = Object.keys(map);
        if (ks.length > 5000) { ks.sort((x, y) => map[x].m - map[y].m); delete map[ks[0]]; }
        const r = await st.setJSON(key, map, g && g.etag ? { onlyIfMatch: g.etag } : { onlyIfNew: true });
        if (!r || r.modified !== false) return;
    }
}
const getData = phone => studentStore().get("d_" + phone, { type: "json" }).catch(() => null);

// ---------- फ़ाइल दिखाना ----------
async function serveFile(name, priv, dl, title) {
    const safe = name.replace(/[^A-Za-z0-9._-]/g, "");
    const got = await fileStore().getWithMetadata(safe, { type: "stream" });
    if (!got) return new Response("Not found", { status: 404 });
    const meta = got.metadata || {};
    const ct = meta.contentType || MIME[extOf(safe)] || "application/octet-stream";
    const parts = Math.min(Number(meta.parts) || 1, MAX_PARTS);
    let body = got.data;
    if (parts > 1) {
        body = new ReadableStream({
            async start(controller) {
                try {
                    for (let i = 0; i < parts; i++) {
                        const part = i === 0 ? got.data : await fileStore().get(fileKey(safe, i), { type: "stream" });
                        if (!part) throw new Error("part missing");
                        const reader = part.getReader();
                        for (;;) { const { done, value } = await reader.read(); if (done) break; controller.enqueue(value); }
                    }
                    controller.close();
                } catch (e) { controller.error(e); }
            }
        });
    }
    if (/^text\/html/i.test(ct)) {
        const src = body, enc = new TextEncoder();
        body = new ReadableStream({
            async start(controller) {
                try {
                    const reader = src.getReader();
                    for (;;) { const { done, value } = await reader.read(); if (done) break; controller.enqueue(value); }
                    controller.enqueue(enc.encode("\n" + RESULT_SCRIPT));
                    controller.close();
                } catch (e) { controller.error(e); }
            }
        });
    }
    // ?dl=1 पर फ़ाइल डाउनलोड होती है (नाम = मटेरियल का शीर्षक); बिना dl के सिर्फ़ खुलती है
    let disp = "inline";
    if (dl) {
        const ext = extOf(safe) || "";
        const nice = (String(title || "").replace(/[\\/:*?"<>|\r\n]+/g, " ").trim().slice(0, 80) || safe.replace(/\.[^.]+$/, "")) + ext;
        disp = `attachment; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(nice)}`;
    }
    const headers = { "Content-Type": ct, "Content-Disposition": disp, "X-Content-Type-Options": "nosniff", "Cache-Control": (priv ? "private" : "public") + ", max-age=3600" };
    // अपलोड की गई HTML टेस्ट sandbox में चलती है: साइट के localStorage / टोकन / cookies तक नहीं पहुँच सकती
    // (allow-same-origin जानबूझकर नहीं दिया)। रिज़ल्ट /test.html रैपर के ज़रिए postMessage से सेव होता है।
    if (/^text\/html/i.test(ct)) headers["Content-Security-Policy"] = "sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads";
    return new Response(body, { status: 200, headers });
}

// ---------- मुख्य हैंडलर ----------
// पूरा backup (एडमिन के बटन और रोज़ के अपने-आप backup दोनों यही बनाते हैं)
const backupStore = () => getStore({ name: "studyzone-backups", consistency: "strong" });
const BACKUP_RE = /^backup-\d{4}-\d{2}-\d{2}\.json$/;
async function buildBackup() {
    const all = async (store, rp, pp) => { const out = []; let cur = 0; for (let i = 0; i < 200; i++) { const pg = await pagedRecords(store, rp, pp, cur, 100); out.push(...pg.items); if (pg.next == null) break; cur = pg.next; } return out; };
    const students = (await all(studentStore(), "u_", "sidx_")).map(s => ({ name: s.name, phone: s.phone, email: s.email || "", createdAt: s.createdAt, lastLogin: s.lastLogin || "", purchases: s.purchases || {} }));
    const out = {
        app: "study-zone", exportedAt: new Date().toISOString(),
        note: "अपलोड की गई PDF/टेस्ट फ़ाइलों की वास्तविक सामग्री इसमें नहीं है (सिर्फ़ उनकी सूची)। पासवर्ड हैश जानबूझकर शामिल नहीं। ऑनलाइन परीक्षा की सूची और सेव किए गए attempts शामिल हैं।",
        packs: await loadPacks(),
        stats: (await dataStore().get("stats", { type: "json" }).catch(() => null)) || {},
        settings: (await dataStore().get("settings", { type: "json" }).catch(() => null)) || {},
        insights: (await dataStore().get("insights", { type: "json" }).catch(() => null)) || {},
        coupons: await listCoupons().catch(() => []),
        orders: await all(orderStore(), "order_", "oidx_"), students,
        questionBank: (await getStore({ name: "studyzone-questions", consistency: "strong" }).get("bank", { type: "json" }).catch(() => null)) || { questions: [] },
        // v4.5 compatibility backup: include online exam definitions and every saved attempt.
        exams: (await getStore({ name: "studyzone-exams", consistency: "strong" }).get("list", { type: "json" }).catch(() => null)) || [],
        examAttempts: await (async () => {
            const store = getStore({ name: "studyzone-exams", consistency: "strong" });
            const { blobs = [] } = await store.list({ prefix: "attempt_" });
            const keys = blobs.map(x => x.key).filter(k => /^attempt_[a-z0-9]+$/i.test(k));
            const records = [];
            for (let i = 0; i < keys.length; i += 20) {
                const batch = await Promise.all(keys.slice(i, i + 20).map(k => store.get(k, { type: "json" }).catch(() => null)));
                records.push(...batch.filter(Boolean));
            }
            return records;
        })()
    };
    return out;
}

export { loadPacks, publicPack, buildBackup, backupStore, BACKUP_RE, notify };
export default async (req, context) => {
    try {
        const url = new URL(req.url);
        const p = decodeURIComponent(url.pathname);
        const m = req.method;
        const ip = (context && context.ip) || req.headers.get("x-nf-client-connection-ip") || "x";

        if (p.startsWith("/files/") && (m === "GET" || m === "HEAD")) {
            const fname = p.slice(7).replace(/[^A-Za-z0-9._-]/g, "");
            const base = fname.replace(/-p\d+$/, "");
            const owner = (await loadPacks()).find(x => (x.materials || []).some(y => y.file === base));
            const sampleMat = owner && (owner.materials || []).find(y => y.file === base);
            const paid = isPaid(owner) && !isSample(sampleMat);
            if (paid && !(await checkFileToken(owner.id, url.searchParams.get("t")))) return new Response("यह मटेरियल पेड है। खरीदने वाले खाते में लॉगिन करके Study Zone का पेज ताज़ा करें और यहाँ से दोबारा खोलें (लिंक कुछ घंटे ही चलता है)।", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
            return await serveFile(fname, paid, url.searchParams.get("dl") === "1", sampleMat && sampleMat.title);
        }

        if (m === "GET" && p === "/api/packs") {
            const r = json(200, (await loadPacks()).map(publicPack));
            r.headers.set("Cache-Control", "public, max-age=10");
            // Netlify CDN पर 30 सेकंड (फिर 2 मिनट तक पुरानी दिखाकर पीछे से नई लाना): भीड़ में फ़ंक्शन पर बोझ कम
            r.headers.set("Netlify-CDN-Cache-Control", "public, s-maxage=30, stale-while-revalidate=120");
            return r;
        }

        if (m === "GET" && p === "/api/settings") {
            const st = (await dataStore().get("settings", { type: "json" }).catch(() => null)) || {};
            const r = json(200, { channelUrl: isHttpUrl(st.channelUrl || "") ? st.channelUrl : "", channelLabel: clean(st.channelLabel, 40), siteLogo: cleanLogo(st.siteLogo) });
            r.headers.set("Cache-Control", "public, max-age=60");
            return r;
        }

        // खुलने की गिनती (सिर्फ़ मौजूद मटेरियल की)
        if (m === "POST" && p === "/api/hit") {
            if (hitLimited(ip)) return json(429, { error: "slow down" });
            const b = await req.json().catch(() => ({}));
            // पेज व्यू (दिन के हिसाब से) और लोगों की सर्च - बिना किसी बाहरी analytics के
            if (b.v || b.q) {
                const day = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
                const q = clean(b.q, 40).toLowerCase().replace(/\s+/g, " ");
                await updateJSON(dataStore(), "insights", ins => {
                    ins.views = ins.views || {}; ins.searches = ins.searches || {};
                    if (b.v) {
                        ins.views[day] = (ins.views[day] || 0) + 1;
                        Object.keys(ins.views).sort().slice(0, -60).forEach(k => delete ins.views[k]);
                    }
                    if (q.length >= 2) {
                        ins.searches[q] = (ins.searches[q] || 0) + 1;
                        const keys = Object.keys(ins.searches);
                        if (keys.length > 300) keys.sort((x, y) => ins.searches[x] - ins.searches[y]).slice(0, keys.length - 300).forEach(k => delete ins.searches[k]);
                    }
                });
                return json(200, { ok: true });
            }
            const id = clean(b.mat, 20);
            if (!/^[a-z0-9]{4,20}$/.test(id)) return json(400, { error: "bad id" });
            const packs = await loadPacks();
            if (!packs.some(x => (x.materials || []).some(y => y.id === id))) return json(404, { error: "not found" });
            await updateJSON(dataStore(), "stats", stats => { stats[id] = (stats[id] || 0) + 1; });
            return json(200, { ok: true });
        }


        // ---- पेमेंट: ऑर्डर बनाना ----
        if (m === "POST" && p === "/api/pay/order") {
            if (!RZP_KEY() || !RZP_SECRET()) return json(503, { error: "पेमेंट अभी चालू नहीं है।" });
            const stu = await studentFromReq(req);
            if (!stu) return json(401, { error: "खरीदने से पहले अपने खाते में लॉगिन करें।" });
            const b = await req.json().catch(() => ({}));
            const pack = (await loadPacks()).find(x => x.id === clean(b.packId, 20));
            if (!pack || !isPaid(pack)) return json(404, { error: "पैक नहीं मिला" });
            const name = stu.name, phone = stu.phone, email = clean(b.email || stu.email, 100).toLowerCase();
            if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(400, { error: "सही ईमेल डालें या खाली छोड़ें" });
            if (name.length < 2) return json(400, { error: "अपना नाम लिखें" });
            if (!UID_RE.test(phone)) return json(400, { error: "खाता नहीं मिला, दोबारा लॉगिन करें" });
            // कूपन (हो तो): यहीं सर्वर पर जाँचकर कीमत तय होती है, ब्राउज़र से आई कीमत पर भरोसा नहीं किया जाता
            const cin = cpnCode(b.coupon);
            let cpn = null;
            if (cin) {
                if (await blocked("cpn" + phone, 15)) return json(429, { error: "कूपन की बहुत गलत कोशिशें हुईं। 10 मिनट बाद फिर कोशिश करें।" });
                cpn = await getCoupon(cin);
                const ce = couponError(cpn, pack);
                if (ce) { await noteLogin("cpn" + phone, false); return json(400, { error: ce }); }
            }
            const pr = priceWith(pack, cpn), usedCode = cpn ? cin : "";
            const order = await rzp("POST", "/orders", {
                amount: Math.round(pr.final * 100), currency: "INR", receipt: "sz_" + newId(),
                notes: { pack: pack.id, packTitle: clean(pack.title, 60), name, phone, email, acct: "1", coupon: usedCode }
            });
            await saveOrderRecord({ orderId: order.id, packId: pack.id, packTitle: clean(pack.title, 120), name, phone, email, amount: pr.final, listPrice: pr.list, discount: pr.discount, coupon: usedCode, status: "created", createdAt: new Date().toISOString() }).catch(e => console.error("order save", e));
            return json(200, { orderId: order.id, amount: order.amount, keyId: RZP_KEY(), title: pack.title });
        }

        // ---- कूपन जाँचना (कीमत दिखाने के लिए; असली कीमत ऑर्डर बनते समय फिर सर्वर पर तय होती है) ----
        if (m === "POST" && p === "/api/pay/coupon") {
            const stu = await studentFromReq(req);
            if (!stu) return json(401, { error: "कूपन लगाने से पहले लॉगिन करें।" });
            if (await blocked("cpn" + stu.phone, 15)) return json(429, { error: "कूपन की बहुत गलत कोशिशें हुईं। 10 मिनट बाद फिर कोशिश करें।" });
            const b = await req.json().catch(() => ({}));
            const pack = (await loadPacks()).find(x => x.id === clean(b.packId, 20));
            if (!pack || !isPaid(pack)) return json(404, { error: "पैक नहीं मिला" });
            const cin = cpnCode(b.code);
            if (!cin) return json(400, { error: "कूपन कोड लिखें" });
            const cpn = await getCoupon(cin), ce = couponError(cpn, pack);
            if (ce) { await noteLogin("cpn" + stu.phone, false); return json(400, { error: ce }); }
            const pr = priceWith(pack, cpn);
            return json(200, { ok: true, code: cin, list: pr.list, discount: pr.discount, final: pr.final });
        }

        // ---- पेमेंट: चुकाने के बाद जाँच (signature) ----
        if (m === "POST" && p === "/api/pay/verify") {
            if (!RZP_SECRET()) return json(503, { error: "पेमेंट अभी चालू नहीं है।" });
            const b = await req.json().catch(() => ({}));
            const oid = clean(b.razorpay_order_id, 40), pid = clean(b.razorpay_payment_id, 40), sig = clean(b.razorpay_signature, 128);
            if (!ORDER_RE.test(oid) || !PAY_RE.test(pid) || !sig) return json(400, { error: "गलत अनुरोध" });
            const want = Buffer.from(crypto.createHmac("sha256", RZP_SECRET()).update(oid + "|" + pid).digest("hex")), got = Buffer.from(sig);
            if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return json(400, { error: "पेमेंट की जाँच नहीं हो पाई" });
            const order = await rzp("GET", "/orders/" + oid);
            const packId = order.notes && order.notes.pack;
            if (order.status !== "paid" || !packId) return json(402, { error: "पेमेंट अभी पूरा नहीं दिख रहा। Payment ID " + pid + " के साथ हमसे संपर्क करें।" });
            await markPaid(order, pid).catch(e => console.error("markPaid", e));
            const buyer = await studentFromReq(req);
            if (buyer && cleanPhone((order.notes || {}).phone) === buyer.phone) await attachPurchase(buyer.phone, packId, pid).catch(e => console.error("attach", e));
            return json(200, { token: makeAccess(packId, pid), packId });
        }

        // ---- Razorpay webhook: ग्राहक पेमेंट के बाद ब्राउज़र बंद कर दे तब भी रिकॉर्ड सेव हो जाए ----
        // Razorpay Dashboard → Settings → Webhooks: URL = https://आपकी-साइट/api/pay/webhook, Event = payment.captured + refund.processed, Secret = RAZORPAY_WEBHOOK_SECRET
        if (m === "POST" && p === "/api/pay/webhook") {
            const secret = process.env.RAZORPAY_WEBHOOK_SECRET || "";
            if (!secret) return json(503, { error: "webhook secret सेट नहीं है" });
            const raw = await req.text();
            const want = Buffer.from(crypto.createHmac("sha256", secret).update(raw).digest("hex")), got = Buffer.from(req.headers.get("x-razorpay-signature") || "");
            if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return json(400, { error: "bad signature" });
            const ev = JSON.parse(raw || "{}");
            const pay = ev && ev.payload && ev.payload.payment && ev.payload.payment.entity;
            if (pay && ev.event === "refund.processed" && PAY_RE.test(pay.id || "") && ORDER_RE.test(pay.order_id || "")) {
                // पूरा रिफ़ंड होने पर ही एक्सेस बंद (आंशिक रिफ़ंड पर नहीं)
                if (pay.amount_refunded >= pay.amount) { await setRefunded(pay.order_id, pay.id, true); await notify("↩️ पूरा रिफ़ंड हुआ, एक्सेस बंद\nPayment ID: " + pay.id + " · ₹" + Math.round((pay.amount || 0) / 100)); }
                return json(200, { ok: true });
            }
            if (pay && PAY_RE.test(pay.id || "") && ORDER_RE.test(pay.order_id || "") && (ev.event === "payment.captured" || ev.event === "order.paid")) {
                const order = await rzp("GET", "/orders/" + pay.order_id);
                if (order.notes && order.notes.pack) await markPaid(order, pay.id);
            }
            return json(200, { ok: true });
        }

        // ---- दूसरे फ़ोन/ब्राउज़र में एक्सेस वापस पाना ----
        if (m === "POST" && p === "/api/pay/restore") {
            if (!RZP_KEY() || !RZP_SECRET()) return json(503, { error: "पेमेंट अभी चालू नहीं है।" });
            if (await blocked("r" + ip, 20)) return json(429, { error: "बहुत ज़्यादा कोशिशें। 10 मिनट बाद फिर कोशिश करें।" });
            const b = await req.json().catch(() => ({}));
            const pid = clean(b.paymentId, 40), phone = cleanPhone(b.phone), packId = clean(b.packId, 20);
            if (!PAY_RE.test(pid) || !PHONE_RE.test(phone)) return json(400, { error: "Payment ID और मोबाइल नंबर सही डालें" });
            // एक ही Payment ID पर नंबर अंदाज़े से आज़माने की रोक (किसी भी IP से)
            if (await blocked("rp" + pid, 8)) return json(429, { error: "इस Payment ID पर बहुत ज़्यादा गलत कोशिशें हुईं। 10 मिनट बाद फिर कोशिश करें।" });
            const stu = await studentFromReq(req);
            let ok = false;
            try {
                const idx = await orderStore().get("payidx_" + pid, { type: "json" }).catch(() => null);
                const rec = idx && ORDER_RE.test(idx.orderId || "") ? await orderStore().get(idx.orderId, { type: "json" }).catch(() => null) : null;
                const mine = rec && rec.status === "paid" && rec.paymentId === pid && rec.phone === phone && rec.packId === packId;
                if (mine && !(await isRevoked(pid))) { await clearLimit("rp" + pid); if (stu) await attachPurchase(stu.phone, packId, pid); return json(200, { token: makeAccess(packId, pid), packId }); }
            } catch (e) { /* अपना रिकॉर्ड न मिले तो Razorpay से जाँचें */ }
            try {
                const pay = await rzp("GET", "/payments/" + pid);
                if (pay.status === "captured" && ORDER_RE.test(pay.order_id || "")) {
                    const order = await rzp("GET", "/orders/" + pay.order_id);
                    const n = order.notes || {};
                    ok = n.pack === packId && cleanPhone(n.phone) === phone;
                    if (ok) await markPaid(order, pid).catch(() => {});
                }
            } catch (e) { ok = false; }
            if (ok) await clearLimit("rp" + pid); else { await noteLogin("r" + ip, false); await noteLogin("rp" + pid, false); }
            if (ok && await isRevoked(pid)) ok = false;
            if (!ok) return json(404, { error: "इस Payment ID और नंबर से कोई खरीद नहीं मिली" });
            if (stu) await attachPurchase(stu.phone, packId, pid);
            return json(200, { token: makeAccess(packId, pid), packId });
        }

        // ---- खरीदा हुआ पैक खोलना ----
        if (m === "POST" && p === "/api/unlock") {
            const b = await req.json().catch(() => ({}));
            const pack = (await loadPacks()).find(x => x.id === clean(b.packId, 20));
            if (!pack) return json(404, { error: "पैक नहीं मिला" });
            if (!isPaid(pack)) return json(200, { materials: pack.materials || [] });
            // पेड पैक: खरीदने वाले खाते में लॉगिन ज़रूरी। (सिर्फ़ टोकन किसी को भेज देने से अब पैक नहीं खुलता)
            const stu = await studentFromReq(req);
            const deny = () => json(401, { error: "एक्सेस नहीं मिला। पैक खरीदने वाले खाते में लॉगिन करें, या \"एक्सेस वापस पाएँ\" से खरीद अपने खाते में जोड़ें।" });
            if (!stu) return deny();
            let pid = (stu.purchases || {})[pack.id];
            if (!pid) {
                // खाते में जुड़ना किसी वजह से रह गया हो: टोकन सही हो और खरीद इसी मोबाइल की हो तो अभी जोड़ दें
                const t = clean(b.token, 80), cand = t.split(".")[0];
                if (t && await hasAccess(pack.id, t)) {
                    const o = await paymentOwner(cand);
                    if (o && o.packId === pack.id && o.phone === stu.phone) { await attachPurchase(stu.phone, pack.id, cand); pid = cand; }
                }
            }
            if (!pid || await isRevoked(pid)) return deny();
            return json(200, { materials: pack.materials || [], ft: makeFileToken(pack.id, pid) });
        }

        // ---- विद्यार्थी खाता ----
        if (p.startsWith("/api/student/")) {
            if (!STUDENT_SECRET()) return json(503, { error: "लॉगिन अभी चालू नहीं है (Netlify में TOKEN_SECRET या ADMIN_PASSWORD सेट करें)।" });
            if (m === "POST" && p === "/api/student/register") {
                if (await blocked("sr" + ip, 20)) return json(429, { error: "बहुत ज़्यादा कोशिशें। 10 मिनट बाद फिर कोशिश करें।" });
                await noteLogin("sr" + ip, false);
                const b = await req.json().catch(() => ({}));
                const name = clean(b.name, 60), phone = cleanPhone(b.phone), email = clean(b.email, 100).toLowerCase(), pw = String(b.password || "");
                if (name.length < 2) return json(400, { error: "अपना नाम लिखें" });
                if (!MAIL_RE.test(email)) return json(400, { error: "सही ईमेल आईडी डालें" });
                if (phone && !PHONE_RE.test(phone)) return json(400, { error: "सही 10 अंकों का मोबाइल नंबर डालें या खाली छोड़ें" });
                if (pw.length < 6 || pw.length > 64) return json(400, { error: "पासवर्ड कम से कम 6 अक्षर का रखें" });
                if (await findStudentByEmail(email)) return json(409, { error: "इस ईमेल से खाता पहले से है। लॉगिन करें। पासवर्ड भूल गए हों तो \"पासवर्ड भूल गए\" से रीसेट करें।" });
                let uid = phone;
                if (phone) { if (await getStudent(phone)) return json(409, { error: "इस नंबर से खाता पहले से है। लॉगिन करें।" }); }
                else { for (let i = 0; i < 6 && !uid; i++) { const c = "1" + String(crypto.randomInt(0, 1000000000)).padStart(9, "0"); if (!(await getStudent(c))) uid = c; } if (!uid) return json(500, { error: "खाता नहीं बन पाया, दोबारा कोशिश करें" }); }
                const s = { phone: uid, name, email, createdAt: new Date().toISOString(), lastLogin: new Date().toISOString(), purchases: {}, pv: 0 };
                await setPw(s, pw); await putStudent(s);
                await studentStore().set("sidx_" + ptrTs(s.createdAt) + "_u_" + s.phone, "1").catch(e => console.error("sidx", e));
                await setEmailIndex(email, s.phone);
                return json(200, { token: makeStudentToken(s), user: publicStudent(s) });
            }
            if (m === "POST" && p === "/api/student/login") {
                const b = await req.json().catch(() => ({}));
                const ident = String(b.id || b.email || b.phone || "").trim().toLowerCase(), pw = String(b.password || "");
                if (await blocked("sl" + ip, 30)) return json(429, { error: "बहुत ज़्यादा गलत कोशिशें। 10 मिनट बाद फिर कोशिश करें।" });
                const s = ident.includes("@") ? (MAIL_RE.test(ident) ? await findStudentByEmail(ident) : null) : (PHONE_RE.test(cleanPhone(ident)) ? await getStudent(cleanPhone(ident)) : null);
                if (s && s.lockUntil > Date.now()) return json(429, { error: "इस खाते पर बहुत गलत कोशिशें हुईं। 15 मिनट बाद फिर कोशिश करें।" });
                const ok = !!s && pw.length > 0 && await checkPw(pw, s);
                await noteLogin("sl" + ip, ok);
                if (!ok) {
                    if (s) { s.fails = (s.fails || 0) + 1; if (s.fails >= 8) { s.fails = 0; s.lockUntil = Date.now() + 15 * 60 * 1000; } await putStudent(s); }
                    return json(401, { error: "ईमेल / मोबाइल नंबर या पासवर्ड गलत है" });
                }
                s.fails = 0; s.lastLogin = new Date().toISOString(); await putStudent(s);
                return json(200, { token: makeStudentToken(s), user: publicStudent(s) });
            }
            // ---- पासवर्ड भूल गए: सिर्फ़ ईमेल से, 6 अंकों का कोड (मोबाइल नंबर नहीं पूछा जाता) ----
            if (m === "POST" && p === "/api/student/forgot") {
                const b = await req.json().catch(() => ({})), email = clean(b.email, 100).toLowerCase();
                if (!MAIL_RE.test(email)) return json(400, { error: "सही ईमेल आईडी डालें" });
                if (!mailReady()) return json(503, { error: "ईमेल से रीसेट अभी चालू नहीं है। WhatsApp पर बताएँ।" });
                const eh = emailKey(email);
                if (await blocked("fi" + ip, 10) || await blocked("fp" + eh, 3)) return json(429, { error: "बहुत ज़्यादा कोशिशें। 10 मिनट बाद फिर कोशिश करें।" });
                await noteLogin("fi" + ip, false); await noteLogin("fp" + eh, false);
                const generic = { ok: true, message: "अगर इस ईमेल से कोई खाता जुड़ा है तो 6 अंकों का कोड भेज दिया गया है (15 मिनट चलेगा)। Spam फ़ोल्डर भी देखें।" };
                const s = await findStudentByEmail(email);
                if (!s) return json(200, generic);
                const code = String(crypto.randomInt(100000, 1000000)), salt = crypto.randomBytes(8).toString("hex");
                await studentStore().setJSON("pr_" + eh, { phone: s.phone, salt, h: resetHash(code, salt), exp: Date.now() + 15 * 60 * 1000, tries: 0 });
                try {
                    await sendMail(email, "Study Zone पासवर्ड रीसेट कोड: " + code,
                        "नमस्ते " + (s.name || "") + ",\n\nआपका Study Zone पासवर्ड रीसेट कोड: " + code + "\nयह 15 मिनट तक चलेगा। आपने नहीं मँगवाया तो इसे अनदेखा करें, किसी को कोड न बताएँ।\n\n- Study Zone",
                        "<p>नमस्ते " + (s.name || "").replace(/[<>&]/g, "") + ",</p><p>आपका Study Zone पासवर्ड रीसेट कोड:</p><p style=\"font-size:28px;letter-spacing:6px;font-weight:700\">" + code + "</p><p>यह 15 मिनट तक चलेगा। आपने नहीं मँगवाया तो इसे अनदेखा करें, किसी को कोड न बताएँ।</p><p>- Study Zone</p>");
                } catch (e) { console.error("mail", e); return json(502, { error: "ईमेल भेजने में दिक्कत हुई। कुछ देर बाद कोशिश करें या WhatsApp पर बताएँ।" }); }
                return json(200, generic);
            }
            if (m === "POST" && p === "/api/student/reset") {
                const b = await req.json().catch(() => ({})), email = clean(b.email, 100).toLowerCase(), code = String(b.code || "").replace(/\D/g, ""), np = String(b.newPassword || "");
                if (!MAIL_RE.test(email) || code.length !== 6) return json(400, { error: "ईमेल और 6 अंकों का कोड डालें" });
                if (np.length < 6 || np.length > 64) return json(400, { error: "नया पासवर्ड कम से कम 6 अक्षर का रखें" });
                if (await blocked("fr" + ip, 20)) return json(429, { error: "बहुत ज़्यादा गलत कोशिशें। 10 मिनट बाद फिर कोशिश करें।" });
                const bad = () => json(400, { error: "कोड गलत है या समय खत्म हो गया। नया कोड मँगवाएँ।" });
                const eh = emailKey(email);
                const rec = await studentStore().get("pr_" + eh, { type: "json" }).catch(() => null), s = rec && rec.phone ? await getStudent(rec.phone) : null;
                if (!rec || !s || String(s.email || "").toLowerCase() !== email || rec.exp < Date.now() || rec.tries >= 5) return bad();
                const a = Buffer.from(resetHash(code, rec.salt)), c = Buffer.from(String(rec.h));
                if (a.length !== c.length || !crypto.timingSafeEqual(a, c)) { rec.tries = (rec.tries || 0) + 1; await studentStore().setJSON("pr_" + eh, rec); await noteLogin("fr" + ip, false); return bad(); }
                await studentStore().delete("pr_" + eh).catch(() => {});
                await setPw(s, np); await putStudent(s);
                return json(200, { token: makeStudentToken(s), user: publicStudent(s) });
            }
            const stu = await studentFromReq(req);
            if (!stu) return json(401, { error: "लॉगिन करें" });

            // ---- प्रकाशित ऑनलाइन परीक्षा: सही उत्तर ब्राउज़र को नहीं भेजे जाते ----
            const examStore = () => getStore({ name: "studyzone-exams", consistency: "strong" });
            const examList = await examStore().get("list", { type: "json" }).catch(() => null) || [];
            if (m === "GET" && p === "/api/student/exams") {
                return json(200, { exams: (Array.isArray(examList) ? examList : []).filter(e => e.published).map(e => ({ id: e.id, title: e.title, subject: e.subject, description: e.description, duration: e.duration, total: e.questionIds.length, marks: e.marks, negative: e.negative })) });
            }
            if (m === "POST" && p === "/api/student/exam/start") {
                const b = await req.json().catch(() => ({})), id = clean(b.examId, 40);
                const ex = (Array.isArray(examList) ? examList : []).find(e => e.id === id && e.published);
                if (!ex) return json(404, { error: "परीक्षा उपलब्ध नहीं है" });
                const bank = await getStore({ name: "studyzone-questions", consistency: "strong" }).get("bank", { type: "json" }).catch(() => null) || {};
                const byId = new Map((bank.questions || []).map(q => [q.id, q]));
                const qs = ex.questionIds.map(qid => byId.get(qid)).filter(Boolean);
                if (!qs.length) return json(409, { error: "इस परीक्षा के प्रश्न उपलब्ध नहीं हैं" });
                const attemptId = newId() + newId();
                await examStore().setJSON("attempt_" + attemptId, { id: attemptId, examId: ex.id, phone: stu.phone, startedAt: Date.now(), duration: ex.duration, submitted: false, questionIds: qs.map(q => q.id) });
                return json(200, { attemptId, title: ex.title, duration: ex.duration, marks: ex.marks, negative: ex.negative, questions: qs.map(q => ({ id: q.id, questionHi: q.questionHi, questionEn: q.questionEn, options: q.options })) });
            }
            if (m === "POST" && p === "/api/student/exam/submit") {
                const b = await req.json().catch(() => ({})), attemptId = clean(b.attemptId, 40);
                const attempt = await examStore().get("attempt_" + attemptId, { type: "json" }).catch(() => null);
                if (!attempt || attempt.phone !== stu.phone) return json(404, { error: "परीक्षा प्रयास नहीं मिला" });
                if (attempt.submitted) return json(409, { error: "यह परीक्षा पहले ही जमा हो चुकी है" });
                const elapsed = Math.max(0, Math.floor((Date.now() - attempt.startedAt) / 1000));
                const ex = (Array.isArray(examList) ? examList : []).find(e => e.id === attempt.examId);
                if (!ex) return json(404, { error: "परीक्षा उपलब्ध नहीं है" });
                if (elapsed > attempt.duration * 60 + 120) return json(400, { error: "परीक्षा का समय समाप्त हो चुका है" });
                const bank = await getStore({ name: "studyzone-questions", consistency: "strong" }).get("bank", { type: "json" }).catch(() => null) || {};
                const byId = new Map((bank.questions || []).map(q => [q.id, q]));
                const answers = b.answers && typeof b.answers === "object" ? b.answers : {};
                let correct = 0, wrong = 0, skipped = 0, score = 0, max = 0;
                const review = [];
                for (const qid of attempt.questionIds) {
                    const q = byId.get(qid); if (!q) continue;
                    const positive = Number.isFinite(Number(ex.marks)) && Number(ex.marks) > 0 ? Number(ex.marks) : (Number(q.marks) > 0 ? Number(q.marks) : 1), negative = Number.isFinite(Number(ex.negative)) ? Math.max(0, Number(ex.negative)) : Math.max(0, Number(q.negative) || 0);
                    max += positive;
                    const ans = answers[qid];
                    review.push({ id: q.id, questionHi: q.questionHi || "", questionEn: q.questionEn || "", options: q.options, answer: q.answer, chosen: (ans === undefined || ans === null || ans === "") ? -1 : Number(ans), explanationHi: q.explanationHi || "", explanationEn: q.explanationEn || "" });
                    if (ans === undefined || ans === null || ans === "") skipped++;
                    else if (Number(ans) === q.answer) { correct++; score += positive; }
                    else { wrong++; score -= negative; }
                }
                score = Math.round(score * 100) / 100;
                attempt.submitted = true; attempt.submittedAt = Date.now(); attempt.score = score;
                await examStore().setJSON("attempt_" + attemptId, attempt);
                const result = { id: attemptId, testId: attempt.examId, title: ex.title, marks: score, max: Math.round(max * 100) / 100, correct, wrong, skipped, total: correct + wrong + skipped, used: Math.min(attempt.duration * 60, elapsed), parts: {} };
                const all = await getResults(stu.phone);
                if (!all.some(x => x.id === result.id)) { all.push({ ...result, at: new Date().toISOString() }); await studentStore().setJSON("r_" + stu.phone, all.slice(-200)); await lbUpdate(result.testId, stu.phone, stu.name, result).catch(err => console.error("lb", err)); }
                return json(200, { result, review });
            }

            // खरीदे पैक की रसीद (सिर्फ़ उसी खाते को जिसने खरीदा)
            if (m === "GET" && p === "/api/student/invoice") {
                const packId = clean(url.searchParams.get("pack"), 20);
                const pid = (stu.purchases || {})[packId];
                if (!pid) return json(404, { error: "इस पैक की खरीद आपके खाते में नहीं मिली" });
                const own = await paymentOwner(pid);
                const rec = own && own.orderId ? await orderStore().get(own.orderId, { type: "json" }).catch(() => null) : null;
                if (!rec || rec.paymentId !== pid || cleanPhone(rec.phone) !== stu.phone || (rec.status !== "paid" && rec.status !== "refunded")) return json(404, { error: "इस खरीद की रसीद अभी उपलब्ध नहीं है। WhatsApp पर संपर्क करें।" });
                return htmlResp(invoiceHtml(rec, (await dataStore().get("settings", { type: "json" }).catch(() => null)) || {}));
            }
            if (m === "GET" && p === "/api/student/me") {
                return json(200, { user: publicStudent(stu), data: mergeData(await getData(stu.phone), {}, false), access: await accessMap(stu), results: (await getResults(stu.phone)).slice(-50) });
            }
            if (m === "PUT" && p === "/api/student/data") {
                const b = await req.json().catch(() => ({}));
                const merged = mergeData(await getData(stu.phone), b.data, b.first === true);
                await studentStore().setJSON("d_" + stu.phone, merged);
                return json(200, { data: merged });
            }
            // टेस्ट का रिज़ल्ट खाते में सेव करना (टेस्ट फ़ाइल में जुड़ी स्क्रिप्ट से आता है)
            if (m === "POST" && p === "/api/student/result") {
                const b = await req.json().catch(() => ({}));
                const e = cleanResult(b);
                if (!e.id || !e.testId || e.total < 1) return json(400, { error: "गलत रिज़ल्ट" });
                const all = await getResults(stu.phone);
                if (!all.some(x => x.id === e.id)) { all.push(e); await studentStore().setJSON("r_" + stu.phone, all.slice(-200)); await lbUpdate(e.testId, stu.phone, stu.name, e).catch(err => console.error("lb", err)); }
                return json(200, { ok: true });
            }
            // किसी टेस्ट में इस विद्यार्थी की रैंक + टॉप 5 (सिर्फ़ पहला नाम और अंक दिखते हैं)
            if (m === "GET" && p === "/api/student/rank") {
                const t = clean(url.searchParams.get("f"), 80).replace(/[^A-Za-z0-9._-]/g, "");
                const map = (await studentStore().get(lbKey(t), { type: "json" }).catch(() => null)) || {};
                const rows = Object.entries(map).map(([ph, v]) => ({ ph, ...v })).sort((x, y) => y.m - x.m || x.u - y.u);
                const idx = rows.findIndex(r => r.ph === stu.phone);
                return json(200, { total: rows.length, rank: idx < 0 ? 0 : idx + 1, top: rows.slice(0, 5).map(r => ({ n: r.n, m: r.m, x: r.x, me: r.ph === stu.phone })) });
            }
            // इस फ़ोन में पहले से सेव खरीद-टोकन खाते से जोड़ना (पुराने खरीदारों के लिए)
            if (m === "POST" && p === "/api/student/claim") {
                const b = await req.json().catch(() => ({}));
                const tokens = b.tokens && typeof b.tokens === "object" ? b.tokens : {};
                for (const [packId, t] of Object.entries(tokens).slice(0, 30)) {
                    if (!ID_RE.test(packId) || typeof t !== "string") continue;
                    if (!(await hasAccess(packId, t))) continue;
                    const cand = t.split(".")[0], o = await paymentOwner(cand);
                    // सिर्फ़ वही खरीद जुड़ती है जो इसी खाते के मोबाइल से की गई थी (लीक हुआ टोकन किसी और के खाते में नहीं जुड़ेगा)
                    if (o && o.packId === packId && o.phone === stu.phone) await attachPurchase(stu.phone, packId, cand);
                }
                const fresh = (await getStudent(stu.phone)) || stu;
                return json(200, { access: await accessMap(fresh) });
            }
            // ईमेल जोड़ना/बदलना (पासवर्ड रीसेट के लिए ज़रूरी); पासवर्ड से पुष्टि
            if (m === "POST" && p === "/api/student/email") {
                if (await blocked("em" + stu.phone, 8)) return json(429, { error: "बहुत ज़्यादा गलत कोशिशें। 10 मिनट बाद फिर कोशिश करें।" });
                const b = await req.json().catch(() => ({})), email = clean(b.email, 100).toLowerCase();
                if (!MAIL_RE.test(email)) return json(400, { error: "सही ईमेल डालें" });
                if (!(await checkPw(String(b.password || ""), stu))) { await noteLogin("em" + stu.phone, false); return json(401, { error: "पासवर्ड गलत है" }); }
                const other = await findStudentByEmail(email);
                if (other && other.phone !== stu.phone) return json(409, { error: "यह ईमेल किसी और खाते में जुड़ा है" });
                stu.email = email; await putStudent(stu); await setEmailIndex(email, stu.phone);
                return json(200, { user: publicStudent(stu) });
            }
            if (m === "POST" && p === "/api/student/password") {
                const b = await req.json().catch(() => ({}));
                const np = String(b.newPassword || "");
                if (!(await checkPw(String(b.oldPassword || ""), stu))) return json(401, { error: "पुराना पासवर्ड गलत है" });
                if (np.length < 6 || np.length > 64) return json(400, { error: "नया पासवर्ड कम से कम 6 अक्षर का रखें" });
                await setPw(stu, np); await putStudent(stu);
                return json(200, { token: makeStudentToken(stu) });
            }
            return json(404, { error: "not found" });
        }

        if (m === "POST" && p === "/api/admin/login") {
            if (!PASSWORD()) return json(503, { error: "Netlify में ADMIN_PASSWORD सेट नहीं है (Site settings → Environment variables)।" });
            if (await blocked("al" + ip) || await blocked("al-all", 100)) return json(429, { error: "बहुत ज़्यादा गलत कोशिशें। 10 मिनट बाद फिर कोशिश करें।" });
            const body = await req.json().catch(() => ({}));
            const meta = await adminMeta();
            const ok = await adminPwOk(body.password, meta);
            await audit(ok ? "login" : "login-fail", ok ? "एडमिन लॉगिन सफल" : "गलत पासवर्ड", ip);
            if (ok) { await clearLimit("al" + ip); await notify("🔐 एडमिन लॉगिन हुआ\nसमय: " + new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) + "\nIP: " + ip + "\nआपने नहीं किया तो तुरंत एडमिन पासवर्ड बदलें (एडमिन → सुरक्षा → \"सभी डिवाइस से लॉगआउट\")।"); } else { await noteLogin("al" + ip, false); await noteLogin("al-all", false); }
            return ok ? json(200, { token: makeToken(meta.av) }) : json(401, { error: "पासवर्ड गलत है" });
        }

        let r;
        if (!p.startsWith("/api/admin/")) return json(404, { error: "not found" });
        if (!(await isAdmin(req))) return json(401, { error: "लॉगिन करें" });
        if (m !== "GET" && !/\/upload-part$/.test(p) && !/\/admin\/password$/.test(p)) await audit(m, p, ip);
        if (m === "GET" && p === "/api/admin/audit") { const o = await dataStore().get("audit", { type: "json" }).catch(() => null); return json(200, { items: ((o && o.items) || []).slice(-200).reverse() }); }
        if (m === "POST" && p === "/api/admin/password") {
            if (await blocked("ap" + ip, 5)) return json(429, { error: "बहुत ज़्यादा गलत कोशिशें। 10 मिनट बाद फिर कोशिश करें।" });
            const b = await req.json().catch(() => ({})), np = String(b.newPassword || "");
            const meta = await adminMeta();
            if (!(await adminPwOk(b.oldPassword, meta))) { await noteLogin("ap" + ip, false); return json(401, { error: "पुराना पासवर्ड गलत है" }); }
            if (np.length < 10 || np.length > 100) return json(400, { error: "नया पासवर्ड कम से कम 10 अक्षर का रखें (अक्षर + अंक मिलाकर)।" });
            if (np === String(b.oldPassword || "")) return json(400, { error: "नया पासवर्ड पुराने से अलग रखें।" });
            const salt = crypto.randomBytes(16).toString("hex"), hash = await hashPw(np, salt);
            let av = 0;
            const okSave = await updateJSON(dataStore(), "adminmeta", o => { o.pw = { salt, hash }; o.av = (o.av || 0) + 1; av = o.av; });
            if (!okSave) return json(409, { error: "अभी व्यस्त है, कुछ सेकंड बाद फिर कोशिश करें।" });
            await audit("password", "एडमिन पासवर्ड बदला", ip);
            await notify("🔑 एडमिन पासवर्ड बदला गया\nIP: " + ip + "\nआपने नहीं किया तो तुरंत एडमिन → सुरक्षा → \"सभी डिवाइस से लॉगआउट\" दबाएँ।");
            return json(200, { ok: true, token: makeToken(av) });
        }
        if (m === "POST" && p === "/api/admin/logout-all") {
            let av = 0;
            const okSave = await updateJSON(dataStore(), "adminmeta", o => { o.av = (o.av || 0) + 1; av = o.av; });
            if (!okSave) return json(409, { error: "अभी व्यस्त है, कुछ सेकंड बाद फिर कोशिश करें।" });
            return json(200, { ok: true, token: makeToken(av) });
        }
        if (m === "GET" && p === "/api/admin/check") {
            const warnings = [];
            if (!process.env.TOKEN_SECRET) warnings.push("TOKEN_SECRET सेट नहीं है: Netlify → Environment variables में कोई लंबी रैंडम स्ट्रिंग जोड़ें, फिर एक बार Deploy करें।");
            if (!(await adminMeta()).pw && PASSWORD().length < 10) warnings.push("ADMIN_PASSWORD छोटा है: कम से कम 10-12 अक्षर का (अक्षर + अंक) रखें।");
            return json(200, { ok: true, warnings });
        }
        // ---- प्रश्न बैंक (पुराने पैक/पेमेंट डेटा से अलग Netlify Blobs store) ----
        const questionStore = () => getStore({ name: "studyzone-questions", consistency: "strong" });
        if (m === "GET" && p === "/api/admin/questions") {
            const stored = await questionStore().get("bank", { type: "json" }).catch(() => null) || {};
            const qs = Array.isArray(stored) ? stored : (stored.questions || []);
            const q = clean(url.searchParams.get("q"), 80).toLowerCase();
            const rows = q ? qs.filter(x => [x.subject, x.topic, x.questionHi, x.questionEn].join(" ").toLowerCase().includes(q)) : qs;
            return json(200, { total: rows.length, questions: rows.slice(0, 500) });
        }
        if (m === "POST" && p === "/api/admin/questions") {
            const b = await req.json().catch(() => ({}));
            const incoming = Array.isArray(b.questions) ? b.questions : [b];
            if (!incoming.length || incoming.length > 100) return json(400, { error: "एक बार में 1 से 100 प्रश्न जोड़ें" });
            const cleanQuestion = x => {
                const opts = Array.isArray(x.options) ? x.options.slice(0, 6).map(v => clean(v, 500)) : [];
                const answer = Number(x.answer);
                const hi = clean(x.questionHi, 2000), en = clean(x.questionEn, 2000);
                if ((!hi && !en) || opts.length < 2 || opts.some(v => !v) || !Number.isInteger(answer) || answer < 0 || answer >= opts.length) throw new Error("हर प्रश्न में हिंदी/English प्रश्न, कम से कम 2 विकल्प और सही विकल्प क्रमांक दें");
                return { id: /^[a-z0-9]{8,24}$/.test(String(x.id || "")) ? x.id : newId() + newId(), subject: clean(x.subject, 80) || "सामान्य", topic: clean(x.topic, 100), questionHi: hi, questionEn: en, options: opts, answer, explanationHi: clean(x.explanationHi, 1500), explanationEn: clean(x.explanationEn, 1500), marks: Math.max(0, Math.min(10, Number(x.marks) || 1)), negative: Math.max(0, Math.min(10, Number(x.negative) || 0)), updatedAt: new Date().toISOString() };
            };
            let prepared;
            try { prepared = incoming.map(cleanQuestion); } catch (e) { return json(400, { error: e.message }); }
            let total = 0;
            const updated = await updateJSON(questionStore(), "bank", bank => {
                const rows = Array.isArray(bank.questions) ? bank.questions : [];
                for (const item of prepared) { const i = rows.findIndex(x => x.id === item.id); if (i >= 0) rows[i] = item; else rows.push(item); }
                bank.questions = rows.slice(-10000); total = bank.questions.length;
            });
            if (!updated) return json(409, { error: "प्रश्न बैंक अभी व्यस्त है। कुछ सेकंड बाद फिर कोशिश करें।" });
            const bank = await questionStore().get("bank", { type: "json" }).catch(() => null) || {};
            return json(200, { ok: true, saved: prepared.length, total: (bank.questions || []).length });
        }
        if (m === "DELETE" && p.startsWith("/api/admin/questions/")) {
            const id = clean(p.split("/").pop(), 30);
            let removed = false;
            const updated = await updateJSON(questionStore(), "bank", bank => { bank.questions = (Array.isArray(bank.questions) ? bank.questions : []).filter(x => { if (x.id === id) { removed = true; return false; } return true; }); });
            if (!updated) return json(409, { error: "प्रश्न बैंक अभी व्यस्त है। कुछ सेकंड बाद फिर कोशिश करें।" });
            return json(removed ? 200 : 404, { ok: removed, error: removed ? undefined : "प्रश्न नहीं मिला" });
        }


        // ---- ऑनलाइन परीक्षा प्रबंधन ----
        const examStore = () => getStore({ name: "studyzone-exams", consistency: "strong" });
        if (m === "GET" && p === "/api/admin/exams") {
            const saved = await examStore().get("list", { type: "json" }).catch(() => null) || [];
            return json(200, { exams: Array.isArray(saved) ? saved : [] });
        }
        if (m === "POST" && p === "/api/admin/exams") {
            const b = await req.json().catch(() => ({}));
            const title = clean(b.title, 120), subject = clean(b.subject, 80);
            const ids = Array.isArray(b.questionIds) ? [...new Set(b.questionIds.map(x => clean(x, 30)).filter(x => /^[a-z0-9]{8,24}$/.test(x)))].slice(0, 500) : [];
            const duration = Math.max(1, Math.min(300, Number(b.duration) || 30));
            const marks = Math.max(0, Math.min(10, Number(b.marks) || 1));
            const negative = Math.max(0, Math.min(10, Number(b.negative) || 0));
            if (title.length < 3 || !ids.length) return json(400, { error: "परीक्षा का नाम और कम से कम एक प्रश्न चुनें" });
            const bank = await questionStore().get("bank", { type: "json" }).catch(() => null) || {};
            const available = new Set((bank.questions || []).map(x => x.id));
            if (ids.some(id => !available.has(id))) return json(400, { error: "कुछ चुने हुए प्रश्न अब उपलब्ध नहीं हैं; प्रश्न फिर चुनें" });
            const exam = { id: newId() + newId(), title, subject, description: clean(b.description, 500), duration, marks, negative, questionIds: ids, published: b.published === true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
            let list = await examStore().get("list", { type: "json" }).catch(() => null) || [];
            list = Array.isArray(list) ? list : []; list.unshift(exam);
            await examStore().setJSON("list", list.slice(0, 500));
            return json(200, { ok: true, exam });
        }
        if (m === "PUT" && p.startsWith("/api/admin/exams/")) {
            const id = clean(p.split("/").pop(), 40), b = await req.json().catch(() => ({}));
            let list = await examStore().get("list", { type: "json" }).catch(() => null) || [];
            list = Array.isArray(list) ? list : [];
            const cur = list.find(e => e.id === id);
            if (!cur) return json(404, { error: "परीक्षा नहीं मिली" });
            const nx = { ...cur, updatedAt: new Date().toISOString() };
            if (b.published !== undefined) nx.published = b.published === true;
            if (b.title !== undefined) { // पूरी परीक्षा में बदलाव (नाम, समय, अंक, प्रश्न)
                const title = clean(b.title, 120);
                const ids = Array.isArray(b.questionIds) ? [...new Set(b.questionIds.map(x => clean(x, 30)).filter(x => /^[a-z0-9]{8,24}$/.test(x)))].slice(0, 500) : [];
                if (title.length < 3 || !ids.length) return json(400, { error: "परीक्षा का नाम और कम से कम एक प्रश्न चुनें" });
                const bank = await questionStore().get("bank", { type: "json" }).catch(() => null) || {};
                const available = new Set((bank.questions || []).map(x => x.id));
                if (ids.some(q => !available.has(q))) return json(400, { error: "कुछ चुने हुए प्रश्न अब उपलब्ध नहीं हैं; प्रश्न फिर चुनें" });
                Object.assign(nx, { title, subject: clean(b.subject, 80), description: clean(b.description, 500), duration: Math.max(1, Math.min(300, Number(b.duration) || 30)), marks: Math.max(0, Math.min(10, Number(b.marks) || 1)), negative: Math.max(0, Math.min(10, Number(b.negative) || 0)), questionIds: ids });
            }
            await examStore().setJSON("list", list.map(e => e.id === id ? nx : e)); return json(200, { ok: true, exam: nx });
        }
        // परीक्षा के नतीजे: किसने कितने अंक पाए (सबसे ऊपर टॉपर)
        const resM = p.match(/^\/api\/admin\/exams\/([A-Za-z0-9]+)\/results$/);
        if (m === "GET" && resM) {
            const st = examStore(), keys = (await st.list({ prefix: "attempt_" })).blobs.map(x => x.key).slice(0, 3000), rows = [];
            for (let k = 0; k < keys.length; k += 25) {
                const part = await Promise.all(keys.slice(k, k + 25).map(key => st.get(key, { type: "json" }).catch(() => null)));
                for (const at of part) if (at && at.examId === resM[1] && at.submitted) rows.push(at);
            }
            const names = {};
            for (const ph of [...new Set(rows.map(x => x.phone))]) { const s = await getStudent(ph); names[ph] = s ? s.name : ""; }
            const items = rows.map(x => ({ name: names[x.phone] || "", phone: x.phone, score: x.score, at: x.submittedAt, used: Math.min(x.duration * 60, Math.max(0, Math.round(((x.submittedAt || 0) - x.startedAt) / 1000))) })).sort((x, y) => y.score - x.score || x.used - y.used);
            const avg = items.length ? Math.round(items.reduce((s, x) => s + (Number(x.score) || 0), 0) / items.length * 100) / 100 : 0;
            return json(200, { total: items.length, avg, top: items.length ? items[0].score : 0, items: items.slice(0, 300) });
        }
        if (m === "DELETE" && p.startsWith("/api/admin/exams/")) {
            const id = clean(p.split("/").pop(), 40);
            const list = await examStore().get("list", { type: "json" }).catch(() => null) || [];
            const next = (Array.isArray(list) ? list : []).filter(e => e.id !== id);
            if (next.length === (Array.isArray(list) ? list.length : 0)) return json(404, { error: "परीक्षा नहीं मिली" });
            await examStore().setJSON("list", next); return json(200, { ok: true });
        }

        if (m === "GET" && p === "/api/admin/insights") {
            const ins = (await dataStore().get("insights", { type: "json" }).catch(() => null)) || {};
            const searches = Object.entries(ins.searches || {}).sort((a, b) => b[1] - a[1]).slice(0, 25);
            const views = Object.entries(ins.views || {}).sort().slice(-14);
            return json(200, { searches, views });
        }
        // लोगो / तस्वीर अपलोड: कच्ची तस्वीर body में (ब्राउज़र पहले ही छोटी कर देता है), नाम लौटता है
        if (m === "POST" && p === "/api/admin/logo") {
            const buf = Buffer.from(await req.arrayBuffer());
            if (!buf.length) return json(400, { error: "तस्वीर खाली है" });
            if (buf.length > MAX_LOGO_BYTES) return json(413, { error: "तस्वीर बहुत बड़ी है (400KB तक)" });
            const kind = sniffImage(buf);
            if (!kind) return json(400, { error: "सिर्फ़ PNG, JPG या WEBP तस्वीर चलेगी" });
            const name = "logo" + Date.now().toString(36) + "-" + crypto.randomBytes(4).toString("hex") + "." + kind;
            await fileStore().set(name, buf, { metadata: { contentType: LOGO_MIME[kind], parts: 1 } });
            return json(200, { name });
        }
        if (m === "GET" && p === "/api/admin/settings") return json(200, (await dataStore().get("settings", { type: "json" }).catch(() => null)) || {});
        if (m === "PUT" && p === "/api/admin/settings") {
            const b = await req.json().catch(() => ({}));
            const url2 = clean(b.channelUrl, 300);
            if (url2 && !isHttpUrl(url2)) return json(400, { error: "लिंक https:// से शुरू होना चाहिए" });
            const old = (await dataStore().get("settings", { type: "json" }).catch(() => null)) || {};
            const st = { channelUrl: url2, channelLabel: clean(b.channelLabel, 40), invoiceName: clean(b.invoiceName, 80), invoiceAddress: clean(b.invoiceAddress, 200), invoiceGstin: clean(b.invoiceGstin, 20), invoiceContact: clean(b.invoiceContact, 120),
                siteLogo: b.siteLogo === undefined ? cleanLogo(old.siteLogo) : cleanLogo(b.siteLogo) };
            await dataStore().setJSON("settings", st);
            if (old.siteLogo && old.siteLogo !== st.siteLogo) await fileStore().delete(old.siteLogo).catch(() => {});
            return json(200, st);
        }
        // पूरा backup (JSON): पैक, गिनती, सेटिंग, ऑर्डर, विद्यार्थी (पासवर्ड हैश के बिना)
        if (m === "GET" && p === "/api/admin/backup") {
            const out = await buildBackup();
            return new Response(JSON.stringify(out, null, 1), { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Content-Disposition": 'attachment; filename="study-zone-backup-' + new Date().toISOString().slice(0, 10) + '.json"' } });
        }
        // रोज़ का अपने-आप backup (backup.mjs) - आख़िरी 7 की सूची और डाउनलोड
        if (m === "GET" && p === "/api/admin/backups") {
            const { blobs } = await backupStore().list({ prefix: "backup-" });
            return json(200, { telegram: telegramOn(), items: blobs.map(x => x.key).filter(k => BACKUP_RE.test(k)).sort().reverse() });
        }
        if (m === "GET" && (r = p.match(/^\/api\/admin\/backups\/(backup-\d{4}-\d{2}-\d{2}\.json)$/))) {
            const body = await backupStore().get(r[1], { type: "text" });
            if (body == null) return json(404, { error: "नहीं मिला" });
            return new Response(body, { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Content-Disposition": 'attachment; filename="study-zone-' + r[1] + '"' } });
        }
        // Telegram सूचना चालू है या नहीं, जाँचने के लिए एक परीक्षण संदेश
        if (m === "POST" && p === "/api/admin/notify-test") {
            if (!telegramOn()) return json(400, { error: "TELEGRAM_BOT_TOKEN और TELEGRAM_CHAT_ID Netlify में सेट नहीं हैं।" });
            const ok = await notify("✅ Study Zone: Telegram सूचना चालू है।");
            return ok ? json(200, { ok: true }) : json(502, { error: "संदेश नहीं गया। Token / Chat ID जाँचें और बॉट को एक बार /start भेजें।" });
        }
        // ---- कूपन कोड (एडमिन) ----
        if (m === "GET" && p === "/api/admin/coupons") return json(200, await listCoupons());
        if (m === "PUT" && p === "/api/admin/coupons") {
            const b = await req.json().catch(() => ({}));
            const code = cpnCode(b.code);
            if (!CPN_RE.test(code)) return json(400, { error: "कोड 3 से 20 अक्षर/अंक का रखें (जैसे DIWALI50)" });
            const type = b.type === "flat" ? "flat" : "percent", value = Math.round(Number(b.value));
            if (!(value >= 1) || (type === "percent" && value > 90) || value > 100000) return json(400, { error: type === "percent" ? "प्रतिशत 1 से 90 के बीच रखें" : "छूट की रकम सही डालें" });
            const paidIds = new Set((await loadPacks()).filter(isPaid).map(x => x.id));
            const cpPacks = (Array.isArray(b.packs) ? b.packs : []).map(x => clean(x, 20)).filter(x => paidIds.has(x));
            const maxUses = Math.max(0, Math.min(1000000, Math.floor(Number(b.maxUses)) || 0));
            const expires = clean(b.expires, 10);
            if (expires && !/^\d{4}-\d{2}-\d{2}$/.test(expires)) return json(400, { error: "आख़िरी तारीख सही डालें" });
            const old = await getCoupon(code);
            const c = { code, type, value, packs: cpPacks, maxUses, expires, active: b.active !== false, used: old ? (old.used || 0) : 0, createdAt: old && old.createdAt ? old.createdAt : new Date().toISOString() };
            await dataStore().setJSON("cpn_" + code, c);
            return json(200, c);
        }
        if (m === "DELETE" && (r = p.match(/^\/api\/admin\/coupons\/([A-Z0-9]{3,20})$/))) {
            await dataStore().delete("cpn_" + r[1]);
            return json(200, { ok: true });
        }
        // किसी भी भुगतान की रसीद (एडमिन)
        if (m === "GET" && (r = p.match(/^\/api\/admin\/orders\/(order_[A-Za-z0-9]+)\/invoice$/))) {
            const rec = await orderStore().get(r[1], { type: "json" }).catch(() => null);
            if (!rec || !rec.paymentId || (rec.status !== "paid" && rec.status !== "refunded")) return json(404, { error: "यह ऑर्डर अभी पेड नहीं है" });
            return htmlResp(invoiceHtml(rec, (await dataStore().get("settings", { type: "json" }).catch(() => null)) || {}));
        }
        if (m === "GET" && p === "/api/admin/packs") return json(200, await loadPacks(true));
        if (m === "GET" && p === "/api/admin/orders") return json(200, await pagedRecords(orderStore(), "order_", "oidx_", url.searchParams.get("cursor"), url.searchParams.get("limit")));
        if (m === "POST" && (r = p.match(/^\/api\/admin\/orders\/(order_[A-Za-z0-9]+)\/(revoke|allow)$/))) {
            const rec = await orderStore().get(r[1], { type: "json" }).catch(() => null);
            if (!rec || !rec.paymentId) return json(404, { error: "रिकॉर्ड नहीं मिला" });
            await setRefunded(rec.orderId, rec.paymentId, r[2] === "revoke");
            return json(200, { ok: true });
        }
        if (m === "GET" && p === "/api/admin/students") {
            const pg = await pagedRecords(studentStore(), "u_", "sidx_", url.searchParams.get("cursor"), url.searchParams.get("limit"));
            pg.items = pg.items.map(s => ({ name: s.name, phone: s.phone, email: s.email || "", createdAt: s.createdAt, lastLogin: s.lastLogin || "", packs: Object.keys(s.purchases || {}).length }));
            return json(200, pg);
        }
        if (m === "POST" && (r = p.match(/^\/api\/admin\/students\/(\d{10})\/reset$/))) {
            const s = await getStudent(r[1]);
            if (!s) return json(404, { error: "खाता नहीं मिला" });
            const temp = String(crypto.randomInt(10000000, 99999999));
            await setPw(s, temp); await putStudent(s);
            return json(200, { password: temp });
        }
        if (m === "GET" && p === "/api/admin/stats") return json(200, (await dataStore().get("stats", { type: "json" })) || {});

        // नया पैक
        if (m === "POST" && p === "/api/admin/packs") {
            const fields = packFromBody(await req.json().catch(() => ({})));
            return await withPacks(packs => {
                const pack = Object.assign({ id: newId(), materials: [] }, fields);
                packs.push(pack);
                return { save: true, res: json(200, pack) };
            });
        }

        // पैक एडिट / डिलीट
        if ((m === "PUT" || m === "DELETE") && (r = p.match(/^\/api\/admin\/packs\/([a-z0-9]+)$/))) {
            const body = m === "PUT" ? await req.json().catch(() => ({})) : null;
            return await withPacks(packs => {
                const pack = packs.find(x => x.id === r[1]);
                if (!pack) return { res: json(404, { error: "पैक नहीं मिला" }) };
                if (m === "PUT") {
                    const oldLogo = pack.logo;
                    Object.assign(pack, packFromBody(body, pack));
                    return { save: true, res: json(200, pack), after: oldLogo && oldLogo !== pack.logo ? () => fileStore().delete(oldLogo) : undefined };
                }
                const files = (pack.materials || []).filter(x => x.file);
                packs.splice(packs.indexOf(pack), 1);
                return { save: true, res: json(200, { ok: true }), after: () => Promise.all([...files.map(deleteFile), pack.logo ? fileStore().delete(pack.logo) : null]) };
            });
        }

        // लिंक जोड़ना
        if (m === "POST" && (r = p.match(/^\/api\/admin\/packs\/([a-z0-9]+)\/link$/))) {
            const b = await req.json().catch(() => ({}));
            const title = clean(b.title, 120), link = clean(b.url, 1000), section = cleanSection(b.section);
            return await withPacks(packs => {
                const pack = packs.find(x => x.id === r[1]);
                if (!pack) return { res: json(404, { error: "पैक नहीं मिला" }) };
                if (!title) return { res: json(400, { error: "नाम ज़रूरी है" }) };
                if (!isHttpUrl(link)) return { res: json(400, { error: "सही लिंक डालें (https:// से शुरू)" }) };
                const mat = { id: newId(), title, section, kind: "link", url: link, addedAt: new Date().toISOString() };
                pack.materials.push(mat);
                return { save: true, res: json(200, mat) };
            });
        }

        // ---- फ़ाइल अपलोड (टुकड़ों में: start → part × N → finish) ----
        if (m === "POST" && (r = p.match(/^\/api\/admin\/packs\/([a-z0-9]+)\/upload-start$/))) {
            const packs = await loadPacks();
            if (!packs.some(x => x.id === r[1])) return json(404, { error: "पैक नहीं मिला" });
            const b = await req.json().catch(() => ({}));
            const ext = extOf(clean(b.filename, 200)), size = Number(b.size);
            if (!ALLOWED_EXT.includes(ext)) return json(400, { error: "ये फ़ाइल टाइप अनुमति में नहीं है। अनुमति: " + ALLOWED_EXT.join(" ") });
            if (!(size > 0)) return json(400, { error: "फ़ाइल खाली है" });
            if (size > MAX_UPLOAD_BYTES) return json(413, { error: "फ़ाइल 5GB से बड़ी है। अधिकतम समर्थित सीमा 5GB है।" });
            const name = Date.now().toString(36) + "-" + crypto.randomBytes(4).toString("hex") + ext;
            return json(200, { name, total: Math.ceil(size / CHUNK_SIZE), chunk: CHUNK_SIZE });
        }
        if (m === "POST" && p === "/api/admin/upload-part") {
            const name = req.headers.get("x-name") || "", idx = Number(req.headers.get("x-index")), total = Number(req.headers.get("x-total"));
            if (!STORED_RE.test(name) || !Number.isInteger(idx) || !Number.isInteger(total) || total < 1 || total > MAX_PARTS || idx < 0 || idx >= total) return json(400, { error: "गलत अनुरोध" });
            const buf = Buffer.from(await req.arrayBuffer());
            if (!buf.length) return json(400, { error: "फ़ाइल खाली है" });
            if (buf.length > CHUNK_MAX) return json(413, { error: "टुकड़ा बहुत बड़ा है" });
            const opts = idx === 0 ? { metadata: { contentType: MIME[extOf(name)] || "application/octet-stream", parts: total } } : {};
            await fileStore().set(fileKey(name, idx), buf, opts);
            return json(200, { ok: true });
        }
        if (m === "POST" && (r = p.match(/^\/api\/admin\/packs\/([a-z0-9]+)\/upload-finish$/))) {
            const b = await req.json().catch(() => ({}));
            const name = clean(b.name, 80), total = Number(b.total), orig = clean(b.filename, 200) || "file";
            if (!STORED_RE.test(name) || !Number.isInteger(total) || total < 1 || total > MAX_PARTS) return json(400, { error: "गलत अनुरोध" });
            const section = cleanSection(b.section), titleIn = clean(b.title, 120), sizeIn = Number(b.size) || 0;
            return await withPacks(async packs => {
                const pack = packs.find(x => x.id === r[1]);
                if (!pack) return { res: json(404, { error: "पैक नहीं मिला" }) };
                for (let i = 0; i < total; i++) {
                    if (!(await fileStore().getMetadata(fileKey(name, i)))) return { res: json(400, { error: "फ़ाइल पूरी अपलोड नहीं हुई, फिर कोशिश करें" }) };
                }
                const ext = extOf(name);
                const kind = ext === ".html" || ext === ".htm" ? "html" : ext === ".pdf" ? "pdf" : "file";
                const mat = { id: newId(), section, title: titleIn || orig.replace(/\.[^.]+$/, ""), kind, file: name, parts: total, originalName: orig, size: sizeIn, addedAt: new Date().toISOString() };
                if (b.hidden === true) mat.hidden = true;
                pack.materials.push(mat);
                return { save: true, res: json(200, mat) };
            });
        }

        // मटेरियल एडिट (नाम / सेक्शन / लिंक)
        if (m === "PUT" && (r = p.match(/^\/api\/admin\/packs\/([a-z0-9]+)\/materials\/([a-z0-9]+)$/))) {
            const b = await req.json().catch(() => ({}));
            const title = clean(b.title, 120), section = cleanSection(b.section), link = clean(b.url, 1000);
            return await withPacks(packs => {
                const pack = packs.find(x => x.id === r[1]);
                const mat = pack && pack.materials.find(x => x.id === r[2]);
                if (!mat) return { res: json(404, { error: "नहीं मिला" }) };
                if (!title) return { res: json(400, { error: "नाम ज़रूरी है" }) };
                if (mat.kind === "link" && !isHttpUrl(link)) return { res: json(400, { error: "सही लिंक डालें (https:// से शुरू)" }) };
                mat.title = title;
                mat.section = section;
                if (typeof b.hidden === "boolean") { if (b.hidden) mat.hidden = true; else delete mat.hidden; }
                if (mat.kind === "link") mat.url = link;
                return { save: true, res: json(200, mat) };
            });
        }

        // पैक ऊपर / नीचे करना
        if (m === "POST" && (r = p.match(/^\/api\/admin\/packs\/([a-z0-9]+)\/move$/))) {
            const b = await req.json().catch(() => ({}));
            return await withPacks(packs => {
                const i = packs.findIndex(x => x.id === r[1]);
                if (i < 0) return { res: json(404, { error: "पैक नहीं मिला" }) };
                const j = b.dir === "up" ? i - 1 : i + 1;
                if (j < 0 || j >= packs.length) return { res: json(200, { ok: true }) };
                [packs[i], packs[j]] = [packs[j], packs[i]];
                return { save: true, res: json(200, { ok: true }) };
            });
        }

        // मटेरियल ऊपर / नीचे करना
        // चुने हुए मटेरियल को दी गई क्रम-सूची में सजाना (बाकी अपनी जगह रहते हैं)
        if (m === "POST" && (r = p.match(/^\/api\/admin\/packs\/([a-z0-9]+)\/materials-order$/))) {
            const b = await req.json().catch(() => ({}));
            const want = Array.isArray(b.ids) ? b.ids.map(x => String(x)).filter(x => /^[a-z0-9]+$/.test(x)).slice(0, 500) : [];
            return await withPacks(packs => {
                const pack = packs.find(x => x.id === r[1]);
                if (!pack) return { res: json(404, { error: "पैक नहीं मिला" }) };
                const mats = pack.materials || [], byId = new Map(mats.map(x => [x.id, x]));
                const order = want.filter((id, i) => byId.has(id) && want.indexOf(id) === i);
                const slots = []; mats.forEach((x, i) => { if (order.includes(x.id)) slots.push(i); });
                slots.forEach((slot, k) => { mats[slot] = byId.get(order[k]); });
                return { save: true, res: json(200, { ok: true, count: order.length }) };
            });
        }
        if (m === "POST" && (r = p.match(/^\/api\/admin\/packs\/([a-z0-9]+)\/materials\/([a-z0-9]+)\/move$/))) {
            const b = await req.json().catch(() => ({}));
            return await withPacks(packs => {
                const pack = packs.find(x => x.id === r[1]);
                const i = pack ? pack.materials.findIndex(x => x.id === r[2]) : -1;
                if (i < 0) return { res: json(404, { error: "नहीं मिला" }) };
                const j = b.dir === "up" ? i - 1 : i + 1;
                if (j < 0 || j >= pack.materials.length) return { res: json(200, { ok: true }) };
                [pack.materials[i], pack.materials[j]] = [pack.materials[j], pack.materials[i]];
                return { save: true, res: json(200, { ok: true }) };
            });
        }

        // कई मटेरियल एक साथ: डिलीट / दूसरे पैक में भेजना / जगह (सेक्शन) बदलना
        if (m === "POST" && (r = p.match(/^\/api\/admin\/packs\/([a-z0-9]+)\/bulk$/))) {
            const b = await req.json().catch(() => ({}));
            const action = String(b.action || "");
            const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(x => String(x)).filter(x => /^[a-z0-9]+$/.test(x)))].slice(0, 200) : [];
            if (!ids.length) return json(400, { error: "पहले कुछ मटेरियल चुनें" });
            if (!["delete", "move", "section", "hide", "show"].includes(action)) return json(400, { error: "गलत अनुरोध" });
            const hasMainsTitle = t => /वर्ग\s*[123]/.test(String(t || ""));
            return await withPacks(packs => {
                const pack = packs.find(x => x.id === r[1]);
                if (!pack) return { res: json(404, { error: "पैक नहीं मिला" }) };
                const chosen = (pack.materials || []).filter(x => ids.includes(x.id));
                if (!chosen.length) return { res: json(404, { error: "चुने हुए मटेरियल नहीं मिले" }) };
                const rest = (pack.materials || []).filter(x => !ids.includes(x.id));
                if (action === "delete") {
                    pack.materials = rest;
                    const files = chosen.filter(x => x.file);
                    return { save: true, res: json(200, { ok: true, count: chosen.length }), after: () => Promise.all(files.map(deleteFile)) };
                }
                if (action === "hide" || action === "show") {
                    chosen.forEach(x => { if (action === "hide") x.hidden = true; else delete x.hidden; });
                    return { save: true, res: json(200, { ok: true, count: chosen.length }) };
                }
                if (action === "section") {
                    let sec = cleanSection(b.section);
                    if (sec === "mains" && !hasMainsTitle(pack.title)) sec = "pre";
                    chosen.forEach(x => { x.section = sec; });
                    return { save: true, res: json(200, { ok: true, count: chosen.length }) };
                }
                const dest = packs.find(x => x.id === clean(b.toPack, 40));
                if (!dest || dest.id === pack.id) return { res: json(400, { error: "जिस पैक में भेजना है उसे चुनें" }) };
                pack.materials = rest;
                if (!Array.isArray(dest.materials)) dest.materials = [];
                chosen.forEach(x => {
                    if (x.section === "mains" && !hasMainsTitle(dest.title)) x.section = "pre";
                    dest.materials.push(x);
                });
                return { save: true, res: json(200, { ok: true, count: chosen.length }) };
            });
        }

        // मटेरियल डिलीट
        if (m === "DELETE" && (r = p.match(/^\/api\/admin\/packs\/([a-z0-9]+)\/materials\/([a-z0-9]+)$/))) {
            return await withPacks(packs => {
                const pack = packs.find(x => x.id === r[1]);
                const mat = pack && pack.materials.find(x => x.id === r[2]);
                if (!mat) return { res: json(404, { error: "नहीं मिला" }) };
                pack.materials = pack.materials.filter(x => x.id !== mat.id);
                return { save: true, res: json(200, { ok: true }), after: () => mat.file ? deleteFile(mat) : null };
            });
        }

        return json(404, { error: "not found" });
    } catch (e) {
        const known = e && (e.message === "नाम ज़रूरी है");
        if (!known) console.error(e);
        return json(known ? 400 : 500, { error: known ? e.message : "सर्वर में गड़बड़ी" });
    }
};
