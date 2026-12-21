// हर परीक्षा का अपना पेज (/exam/mp-police ...) और अपने-आप बनने वाला sitemap.xml।
// पेज सर्वर पर बनता है, इसलिए Google को नोट्स के नाम सीधे दिखते हैं (SEO)।
import { loadPacks, publicPack } from "./api.mjs";

export const config = { path: ["/exam/*", "/sitemap.xml"] };

const SITE = "https://studyzone-mp.netlify.app";
const KNOWN = { m01: "mp-police", m02: "mp-patwari", m03: "mp-teacher-varg-1", m04: "mp-teacher-varg-2", m05: "mp-teacher-varg-3" };
const slugOf = p => KNOWN[p.id] || ("pack-" + p.id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SEC = { pre: "Pre Exam", mains: "Mains Exam", syllabus: "सिलेबस", test: "टेस्ट", pyq: "पिछले साल के प्रश्न (PYQ)", video: "वीडियो क्लास" };

function sectionOf(m) {
    if (m.section) return m.section;
    const t = m.title || "";
    if (/syllabus|सिलेबस|पाठ्यक्रम/i.test(t)) return "syllabus";
    if (/pyq|पिछले\s*साल|previous\s*year/i.test(t)) return "pyq";
    if (m.kind === "html" || /test|टेस्ट|quiz|mock/i.test(t)) return "test";
    if (/mains|मेन्स|मैन्स/i.test(t)) return "mains";
    return "pre";
}

function page(p, others) {
    const slug = slugOf(p), url = SITE + "/exam/" + slug;
    const mats = p.materials || [];
    const groups = {};
    mats.forEach(m => { (groups[sectionOf(m)] = groups[sectionOf(m)] || []).push(m); });
    const title = p.title + " Notes, Syllabus, PYQ और Test | Study Zone";
    const desc = (p.description || p.title) + " — Study Zone पर " + p.title + " के नोट्स, सिलेबस, टेस्ट सीरीज़ और पिछले साल के प्रश्न एक ही जगह।";
    const total = p.locked ? (p.count || 0) : mats.length;
    const list = Object.keys(SEC).filter(k => groups[k]).map(k => `<h2>${esc(SEC[k])}</h2><ul>${groups[k].map(m => `<li>${esc(m.title)}</li>`).join("")}</ul>`).join("");
    const ld = { "@context": "https://schema.org", "@type": "ItemList", name: p.title, url, numberOfItems: total, itemListElement: mats.slice(0, 50).map((m, i) => ({ "@type": "ListItem", position: i + 1, name: m.title })) };
    return `<!DOCTYPE html><html lang="hi"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}">
<meta name="theme-color" content="#ff416c"><link rel="icon" type="image/svg+xml" href="/favicon.svg">
<meta property="og:type" content="website"><meta property="og:locale" content="hi_IN"><meta property="og:site_name" content="Study Zone"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}/og.png">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
<style>body{margin:0;font-family:'Noto Sans Devanagari','Poppins','Segoe UI',sans-serif;background:#f5f7fa;color:#222;line-height:1.7}
header{background:linear-gradient(135deg,#ff416c,#ff4b2b);color:#fff;padding:22px 16px;text-align:center}header a{color:#fff;text-decoration:none;font-size:.85rem;opacity:.9}
h1{margin:6px 0 4px;font-size:1.5rem}main{max-width:760px;margin:0 auto;padding:16px}
.card{background:#fff;border-radius:14px;padding:16px;margin:12px 0;box-shadow:0 2px 10px rgba(0,0,0,.06)}
.chips span{display:inline-block;background:#ffe8ee;color:#d6244f;border-radius:20px;padding:2px 12px;margin:2px 4px 2px 0;font-size:.85rem}
h2{font-size:1.1rem;color:#d6244f;margin:16px 0 4px}ul{padding-left:20px;margin:4px 0}
.btn{display:block;text-align:center;background:linear-gradient(135deg,#ff416c,#ff4b2b);color:#fff;text-decoration:none;padding:13px;border-radius:12px;font-weight:600;margin:14px 0}
nav a{display:inline-block;margin:4px 8px 4px 0;color:#d6244f}footer{text-align:center;color:#777;font-size:.8rem;padding:20px}</style></head><body>
<header><a href="/">← Study Zone होम</a><h1>${esc(p.title)}</h1><div>${esc(p.description || "")}</div></header>
<main><div class="card"><div class="chips">${(p.chips || []).map(c => `<span>${esc(c)}</span>`).join("")}</div>
<p>${total ? `इस पैक में <b>${total}</b> नोट्स/मटेरियल हैं।` : "जल्द ही मटेरियल जोड़ा जाएगा।"}${p.locked ? ` यह पैक ₹${esc(p.price)} का है; कुछ फ्री सैंपल बिना खरीदे देखे जा सकते हैं।` : " यह पैक फ्री है।"}</p>
<a class="btn" href="/#pack=${esc(p.id)}">नोट्स खोलें →</a></div>
${list ? `<div class="card">${p.locked ? "<b>फ्री सैंपल:</b>" : ""}${list}</div>` : ""}
<div class="card"><b>दूसरी परीक्षाएँ</b><nav>${others.map(o => `<a href="/exam/${slugOf(o)}">${esc(o.title)}</a>`).join("")}</nav></div></main>
<footer>© Study Zone — BY KRAPANSH PRAJAPATI · <a href="/policies.html">Policies</a></footer></body></html>`;
}

export default async (req) => {
    const url = new URL(req.url);
    const packs = (await loadPacks()).map(publicPack);
    if (url.pathname === "/sitemap.xml") {
        const day = new Date().toISOString().slice(0, 10);
        const urls = [[SITE + "/", "1.0"], ...packs.map(p => [SITE + "/exam/" + slugOf(p), "0.8"]), [SITE + "/faq", "0.5"], [SITE + "/policies.html", "0.3"]];
        const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
            urls.map(([u, pr]) => `  <url><loc>${u}</loc><lastmod>${day}</lastmod><changefreq>weekly</changefreq><priority>${pr}</priority></url>`).join("\n") + "\n</urlset>\n";
        return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
    }
    const slug = decodeURIComponent(url.pathname.replace(/^\/exam\//, "").replace(/\/+$/, ""));
    const p = packs.find(x => slugOf(x) === slug || x.id === slug);
    if (!p) return new Response(null, { status: 302, headers: { Location: "/" } });
    return new Response(page(p, packs.filter(x => x.id !== p.id)), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" } });
};
