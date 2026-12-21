/* Study Zone – Formula Book splitter (browser + node). बड़ी HTML बुक → चैप्टर-वार फ़ोल्डर + ZIP */
(function (root) {
    'use strict';
    const unesc = s => String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');
    const strip = s => unesc(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const pad = n => String(n).padStart(2, '0');
    const slug = s => String(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const enc = s => new TextEncoder().encode(s), dec = b => new TextDecoder('utf-8').decode(b);

    // ---------- बुक को चैप्टर में तोड़ना ----------
    function parseBook(html) {
        const warnings = [];
        const css = (html.match(/<style[^>]*>[\s\S]*?<\/style>/g) || []).join('\n');
        const scripts = (html.match(/<script[^>]*>[\s\S]*?<\/script>/g) || []).join('\n');
        const pages = html.match(/<section class="page[^"]*"[^>]*>[\s\S]*?<\/section>/g) || [];
        const map = new Map();
        let lang = 'hi', skipped = 0;
        pages.forEach(pg => {
            const chn = pg.match(/<div class="chn"><small>CHAPTER<\/small><b>(\d+)<\/b>/);
            if (!chn) { skipped++; return; }          // कवर / इंडेक्स पेज
            const n = parseInt(chn[1], 10);
            const id = (pg.match(/^<section[^>]*\bid="([^"]*)"/) || [])[1] || '';
            if (/-hi$/.test(id)) lang = 'hi'; else if (/-en$/.test(id)) lang = 'en';   // बिना id वाला पेज = पिछली भाषा का अगला पेज
            if (!map.has(n)) map.set(n, { n, hi: [], en: [], h1: '', h2hi: '', h2en: '' });
            const c = map.get(n);
            c[lang].push(pg);
            const h1 = strip((pg.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1]), h2 = strip((pg.match(/<h2>([\s\S]*?)<\/h2>/) || [])[1]).replace(/^\(|\)$/g, '');
            if (!c.h1 && h1) c.h1 = h1;
            if (lang === 'hi' && !c.h2hi && h2) c.h2hi = h2;
            if (lang === 'en' && !c.h2en && h2) c.h2en = h2;
        });
        const chapters = [...map.values()].sort((a, b) => a.n - b.n).map(c => {
            if (!c.hi.length) warnings.push(`Chapter ${pad(c.n)}: हिंदी पेज नहीं मिला`);
            if (!c.en.length) warnings.push(`Chapter ${pad(c.n)}: English पेज नहीं मिला`);
            return { n: c.n, key: 'chapter-' + pad(c.n), nameEn: c.h1, nameHi: c.h2hi, nameEn2: c.h2en, hiPages: c.hi, enPages: c.en, formulas: formulaJson(c) };
        });
        return { css, scripts, chapters, warnings, skippedPages: skipped, totalPages: pages.length };
    }

    // हर "box" (सूत्र का डिब्बा) से शीर्षक + पंक्तियाँ: सिर्फ़ मूल सामग्री का टेक्स्ट, कुछ जोड़ा नहीं जाता
    function formulaJson(c) {
        const one = pages => {
            const out = [];
            pages.forEach(pg => {
                const body = pg.replace(/<svg[\s\S]*?<\/svg>/g, ' ');
                body.split(/<div class="box\b/).slice(1).forEach(b => {
                    const num = strip((b.match(/<span class="num">([\s\S]*?)<\/span>/) || [])[1]);
                    const title = strip((b.match(/<div class="bh">([\s\S]*?)<\/div>/) || [])[1]).replace(/^\d+\s*/, '');
                    const bb = (b.split(/<div class="bb">/)[1] || '');
                    const lines = [];
                    bb.replace(/<(li|tr|p|div class="(?:f|ex)")[^>]*>([\s\S]*?)<\/(?:li|tr|p|div)>/g, (m, t, inner) => { const x = strip(inner); if (x && !lines.includes(x)) lines.push(x); return m; });
                    if (!lines.length) { const x = strip(bb); if (x) lines.push(x); }
                    out.push({ no: num, title, lines });
                });
            });
            return out;
        };
        return { hindi: one(c.hi), english: one(c.en) };
    }

    function pageHtml(book, ch, lang, cssMode) {
        const pages = lang === 'hi' ? ch.hiPages : ch.enPages;
        const name = lang === 'hi' ? `${ch.nameEn} (${ch.nameHi})` : `${ch.nameEn}`;
        const head = cssMode === 'link'
            ? '<link rel="stylesheet" href="../../assets/css/book.css">'
            : book.css;
        const script = cssMode === 'link' ? '<script src="../../assets/js/book.js"></script>' : book.scripts;
        return `<!DOCTYPE html>\n<html lang="${lang === 'hi' ? 'hi' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ch ${pad(ch.n)} – ${name.replace(/</g, '&lt;')} | Maths Formula Booster</title>\n${head}\n<style>@media screen{body{background:#e9e9ef;margin:0;overflow-x:hidden}.page{margin:8px auto}}@media print{.page{zoom:1 !important}}</style></head>\n<body data-done="1">\n${pages.join('\n')}\n${script}\n<script>(function(){function z(){var w=document.documentElement.clientWidth,pw=210*96/25.4+16,k=Math.min(1,w/pw);document.querySelectorAll('.page').forEach(function(p){p.style.zoom=k<1?k:''})}addEventListener('resize',z);addEventListener('load',z);z();})();</script>\n</body></html>\n`;
    }

    // ---------- ZIP बनाना (बिना बाहरी लाइब्रेरी) ----------
    const T = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
    const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
    async function zipBuild(files, deflate) {          // files: [{name, data:Uint8Array}]
        const parts = [], cd = []; let off = 0;
        const u16 = v => [v & 255, (v >> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
        for (const f of files) {
            const nm = enc(f.name), raw = f.data, crc = crc32(raw);
            let data = raw, method = 0;
            if (deflate && raw.length > 200) { const d = await deflate(raw); if (d.length < raw.length) { data = d; method = 8; } }
            const lh = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(method), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(raw.length), ...u16(nm.length), ...u16(0)]);
            parts.push(lh, nm, data);
            cd.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(method), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(raw.length), ...u16(nm.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nm);
            off += lh.length + nm.length + data.length;
        }
        let cdl = 0; cd.forEach(x => cdl += x.length);
        const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cdl), ...u32(off), 0, 0]);
        return new Blob([...parts, ...cd, end], { type: 'application/zip' });
    }
    async function zipRead(buf, inflate) {           // buf: Uint8Array → Map(name → Uint8Array)
        const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
        let e = buf.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
        if (e < 0) throw new Error('यह सही ZIP फ़ाइल नहीं है');
        const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = new Map();
        for (let i = 0; i < n; i++) {
            if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP खराब है');
            const method = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
            const name = dec(buf.subarray(p + 46, p + 46 + nl)); p += 46 + nl + el + cl;
            if (name.endsWith('/')) continue;
            const ln = dv.getUint16(lo + 26, true), le = dv.getUint16(lo + 28, true), st = lo + 30 + ln + le, raw = buf.subarray(st, st + csz);
            out.set(name, method === 0 ? raw : await inflate(raw));
        }
        return out;
    }

    // ---------- पूरा प्रोजेक्ट (ZIP के अंदर की फ़ाइलें) ----------
    function projectFiles(book, meta) {
        const files = [];
        const add = (name, text) => files.push({ name: 'Maths-Formula-Booster/' + name, data: typeof text === 'string' ? enc(text) : text });
        const manifestCh = book.chapters.map(c => ({
            order: c.n, id: c.key, name_en: c.nameEn, name_hi: c.nameHi,
            files: { hindi: `chapters/${c.key}/Hindi.html`, english: `chapters/${c.key}/English.html`, formulas: `chapters/${c.key}/formulas.json` },
            pages: { hindi: c.hiPages.length, english: c.enPages.length }, formula_boxes: { hindi: c.formulas.hindi.length, english: c.formulas.english.length }
        }));
        const stamp = new Date().toISOString();
        add('manifest.json', JSON.stringify({ project: 'Maths Formula Booster', version: 1, generated_at: stamp, source: meta && meta.source || '', total_chapters: manifestCh.length, chapters: manifestCh }, null, 2));
        add('index.json', JSON.stringify(manifestCh.map(c => ({ order: c.order, id: c.id, name_en: c.name_en, name_hi: c.name_hi })), null, 2));
        add('README.md', `# Maths Formula Booster\n\nकुल अध्याय: ${manifestCh.length}\n\n- \`manifest.json\` : सभी अध्यायों की सूची, क्रम, हिंदी/English नाम और फ़ाइल लोकेशन\n- \`chapters/chapter-NN/\` : Hindi.html, English.html, formulas.json\n- \`assets/css/book.css\`, \`assets/js/book.js\` : सब अध्यायों का साझा डिज़ाइन\n\nStudy Zone Admin → 📐 फ़ॉर्मूला बुक में यही ZIP (या सीधे बड़ी HTML) अपलोड करें। नए अध्याय जुड़ने पर सिर्फ़ नए/बदले हुए अध्याय ही वेबसाइट पर जुड़ते हैं।\n`);
        add('assets/css/book.css', book.css.replace(/<\/?style[^>]*>/g, '\n'));
        add('assets/js/book.js', book.scripts.replace(/<\/?script[^>]*>/g, '\n'));
        add('assets/images/.keep', '');
        book.chapters.forEach(c => {
            add(`chapters/${c.key}/Hindi.html`, pageHtml(book, c, 'hi', 'link'));
            add(`chapters/${c.key}/English.html`, pageHtml(book, c, 'en', 'link'));
            add(`chapters/${c.key}/formulas.json`, JSON.stringify({ chapter: c.n, name_en: c.nameEn, name_hi: c.nameHi, hindi: c.formulas.hindi, english: c.formulas.english }, null, 2));
        });
        return files;
    }

    // ZIP से वापस book मॉडल (ताकि पहले बनी ZIP भी अपलोड हो सके)
    async function bookFromZip(buf, inflate) {
        const m = await zipRead(buf, inflate);
        const find = suffix => [...m.keys()].find(k => k.endsWith(suffix));
        const mf = find('manifest.json'); if (!mf) throw new Error('ZIP में manifest.json नहीं मिली');
        const root = mf.slice(0, -'manifest.json'.length), man = JSON.parse(dec(m.get(mf)));
        const css = m.get(root + 'assets/css/book.css'), js = m.get(root + 'assets/js/book.js');
        const book = { css: css ? '<style>' + dec(css) + '</style>' : '', scripts: js ? '<script>' + dec(js) + '</script>' : '', chapters: [], warnings: [] };
        for (const c of man.chapters || []) {
            const hi = m.get(root + c.files.hindi), en = m.get(root + c.files.english);
            if (!hi) book.warnings.push(`Chapter ${pad(c.order)}: Hindi.html नहीं मिली`);
            if (!en) book.warnings.push(`Chapter ${pad(c.order)}: English.html नहीं मिली`);
            const body = b => b ? (dec(b).match(/<body[^>]*>([\s\S]*?)<script/) || dec(b).match(/<body[^>]*>([\s\S]*)<\/body>/) || [, ''])[1].trim() : '';
            book.chapters.push({ n: c.order, key: c.id, nameEn: c.name_en, nameHi: c.name_hi, hiPages: hi ? [body(hi)] : [], enPages: en ? [body(en)] : [], formulas: { hindi: [], english: [] } });
        }
        return book;
    }

    // अध्याय की सामग्री की छोटी पहचान (स्पेस/लाइन-ब्रेक का फ़र्क नहीं गिनती): बदलाव पकड़ने और दोहराव रोकने के लिए
    const contentHash = (ch, lang) => crc32(enc(((lang === 'hi' ? ch.hiPages : ch.enPages).join('\n')).replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim())).toString(36);

    const api = { parseBook, contentHash, pageHtml, projectFiles, zipBuild, zipRead, bookFromZip, crc32, pad, slug, enc, dec };
    if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BookSplit = api;
})(typeof self !== 'undefined' ? self : this);
