// Main JavaScript for Study Zone Website - Exam Wise Structure

// Loading Screen
function hideLoading() {
    const loadingScreen = document.getElementById('loadingScreen');
    if (loadingScreen) loadingScreen.style.display = 'none';
}
// लोडिंग स्क्रीन पेज (स्केलेटन कार्ड) तैयार होते ही हट जाती है; मटेरियल बाद में अपने-आप भर जाता है,
// इसलिए धीमे नेटवर्क पर भी विद्यार्थी को खाली स्क्रीन पर इंतज़ार नहीं करना पड़ता।
document.addEventListener('DOMContentLoaded', hideLoading);
window.addEventListener('load', hideLoading);

// Initialize page functions
function initializePage() {
    try { szHeroLogo(localStorage.getItem('sz-hero-logo') || DEFAULT_LOGO); } catch (e) {}
    // Set current year in footer
    const footer = document.querySelector('.footer-bottom p');
    if (footer) {
        footer.innerHTML = `© ${new Date().getFullYear()} Study Zone - Competitive Exam Portal | सभी अधिकार सुरक्षित | <a href="/policies.html" style="color:inherit;text-decoration:underline;">नियम, प्राइवेसी व रिफ़ंड नीति</a>`;
    }
}

function scrollToTop() {
    window.scrollTo({
        top: 0,
        behavior: 'smooth'
    });
}

// Contact functions
function openWhatsApp() {
    const message = 'Hello Study Zone Team, I need help with...';
    window.open(`https://wa.me/917869952173?text=${encodeURIComponent(message)}`, '_blank');
}

// Search functionality
document.addEventListener('DOMContentLoaded', async function() {
    initializePage();
    await loadPacks();
    hideLoading();
    szAfterLoad();
    
    const searchInput = document.getElementById('searchInput');
    const searchButton = document.getElementById('searchButton');
    const searchResults = document.getElementById('searchResults');
    const searchResultsContainer = document.getElementById('searchResultsContainer');
    const sections = document.querySelectorAll('section');
    
    // Search function - Exam wise search
    function performSearch() {
        const searchTerm = searchInput.value.trim().toLowerCase();
        const terms = searchTerm.split(/\s+/).filter(Boolean);  // "पटवारी भूगोल" जैसी खोज में हर शब्द मिलना चाहिए
        if (searchTerm) szLogSearch(searchTerm);
        
        if (searchTerm === '') {
            if (searchResults) searchResults.classList.add('hidden');
            sections.forEach(section => {
                section.style.display = 'block';
            });
            // Show all folders
            document.querySelectorAll('.container .folder').forEach(folder => {
                folder.style.display = 'block';
            });
            return;
        }
        
        // Hide all sections initially
        sections.forEach(section => {
            section.style.display = 'none';
        });
        
        // Clear previous search results
        if (searchResultsContainer) {
            searchResultsContainer.innerHTML = '';
        }
        
        // Filter folders based on search term
        let foundResults = false;
        
        document.querySelectorAll('.container .folder').forEach(folder => {
            const title = folder.getAttribute('data-title').toLowerCase();
            const desc = folder.getAttribute('data-desc').toLowerCase();
            const tags = folder.getAttribute('data-tags').toLowerCase();
            
            const hayF = title + ' ' + desc + ' ' + tags;
            if (terms.every(t => hayF.includes(t))) {
                const folderClone = folder.cloneNode(true);
                if (searchResultsContainer) {
                    searchResultsContainer.appendChild(folderClone);
                }
                foundResults = true;
            }
        });
        
        // नोट्स / PDF के नाम से भी खोजें
        const matHits = [];
        PACKS.forEach(p => (p.materials || []).forEach(m => {
            // नोट्स के नाम के साथ पैक का नाम / keywords भी देखते हैं ("पटवारी भूगोल" → पटवारी पैक का भूगोल वाला नोट्स)
            const hay = ((m.title || '') + ' ' + (p.title || '') + ' ' + (p.keywords || '')).toLowerCase();
            if (terms.every(t => hay.includes(t))) matHits.push([p, m]);
        }));
        matHits.sort((x, y) => (Date.parse(y[1].addedAt) || 0) - (Date.parse(x[1].addedAt) || 0));
        if (matHits.length && searchResultsContainer) {
            foundResults = true;
            const box = document.createElement('div');
            box.style.cssText = 'grid-column:1/-1;margin-top:6px;';
            box.innerHTML = '<h4 style="color:var(--dark);margin:6px 0 10px;">नोट्स / PDF</h4>' +
                matHits.slice(0, 40).map(([p, m]) => matRow(Object.assign({}, m, { title: m.title + ' — ' + p.title }))).join('') +
                (matHits.length > 40 ? '<p style="text-align:center;color:var(--text-light);font-size:.85rem;margin:6px 0 0">और भी हैं, खोज में एक शब्द और जोड़कर छाँटिए।</p>' : '');
            searchResultsContainer.appendChild(box);
        }

        // Show search results
        if (searchResults) {
            searchResults.classList.remove('hidden');
        }
        
        // If no results found
        if (!foundResults && searchResultsContainer) {
            searchResultsContainer.innerHTML = `
                <div class="no-results">
                    <i class="fas fa-search"></i>
                    <h3>"${esc(searchTerm)}" के लिए कोई नतीजा नहीं मिला</h3>
                    <p>Try: MP Police, Patwari, Teacher, या किसी नोट्स का नाम।</p>
                    <button onclick="var i=document.getElementById('searchInput');i.value='';i.dispatchEvent(new Event('input'));" style="background: var(--primary); color: white; border: none; padding: 10px 20px; border-radius: 5px; margin-top: 15px; cursor: pointer;">
                        सभी परीक्षाएँ देखें
                    </button>
                </div>
            `;
        }
    }
    
    // Event listeners for search
    if (searchButton) {
        searchButton.addEventListener('click', performSearch);
    }
    
    if (searchInput) {
        let _t;
        searchInput.addEventListener('input', function() { clearTimeout(_t); _t = setTimeout(performSearch, 250); });
        searchInput.addEventListener('keyup', function(event) {
            if (event.key === 'Enter') {
                performSearch();
            }
        });
    }
});

// =====================================================================
// कार्ड (पैक) लोड करना - एडमिन पैनल से जो डाला है वही यहाँ दिखता है
// =====================================================================
let PACKS = [];

function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// क्रम: MP Teacher वर्ग 1, वर्ग 2, वर्ग 3 सबसे पहले, फिर बाकी पैक (Test Series सबसे आखिर में अलग से जुड़ता है)
function sortPacks(list) {
    const rank = p => { const m = /वर्ग\s*([123])/.exec(p.title || ''); return m ? Number(m[1]) : 10; };
    return list.map((p, i) => [p, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
}

async function loadPacks() {
    try {
        const res = await fetch('/api/packs', { cache: 'no-store' });
        PACKS = sortPacks(await res.json());
        await unlockPacks();
    } catch (e) {
        PACKS = [];
        document.querySelectorAll('.folders[id^="folders-"]').forEach(box => {
            box.innerHTML = '<div style="padding:20px;color:var(--text-light);grid-column:1/-1;text-align:center"><p>मटेरियल लोड नहीं हो पाया। इंटरनेट जाँचकर दोबारा कोशिश करें।</p><button class="sz-retry" onclick="location.reload()"><i class="fas fa-rotate-right"></i> दोबारा कोशिश करें</button></div>';
        });
        return;
    }
    renderPacks();
}

// लोगो: एडमिन में अपलोड की गई तस्वीर /files/ से; न चले तो पुराना आइकन अपने-आप दिखता है
const DEFAULT_LOGO = '/logo.png';
function logoSrc(n) { return n.charAt(0) === '/' ? n : '/files/' + encodeURIComponent(n); }
function packIconHtml(p) {
    const fa = '<i class="' + esc(p.icon) + '"></i>';
    return p.logo
        ? '<div class="folder-icon has-logo"><img src="' + esc(logoSrc(p.logo)) + '" alt="' + esc(p.title) + ' लोगो" width="64" height="64" loading="lazy" decoding="async" onerror="this.parentNode.classList.add(\'logo-failed\')">' + fa + '</div>'
        : '<div class="folder-icon">' + fa + '</div>';
}
function szHeroLogo(name) {
    const h1 = document.querySelector('header h1');
    if (!name || !h1 || h1.querySelector('.hero-logo')) return;
    h1.insertAdjacentHTML('afterbegin', '<img class="hero-logo" src="' + esc(logoSrc(name)) + '" alt="Study Zone लोगो" decoding="async" onerror="this.remove()">');
}
function renderBanners() {
    const box = document.getElementById('courseBanners');
    if (!box) return;
    box.innerHTML = PACKS.filter(p => p.banner).map(p => `<button type="button" onclick="openPack('${esc(p.id)}')" style="display:flex;align-items:center;gap:14px;width:100%;text-align:left;border:0;cursor:pointer;padding:18px 16px;border-radius:16px;color:#fff;background:linear-gradient(120deg,#3b1d78,#b02a7a);font-family:inherit">
        <i class="${esc(p.icon)}" style="font-size:2rem"></i>
        <span style="flex:1"><small>📢 नया कोर्स</small><b style="display:block;font-size:1.15rem">${esc(p.title)}</b><small>${esc(p.description || '')}</small></span>
        <b style="background:#ffc857;color:#241040;border-radius:50px;padding:8px 14px;white-space:nowrap">${p.locked ? '₹' + Number(p.price) + ' खरीदें' : 'खोलें'}</b></button>`).join('');
}

function renderPacks() {
    renderBanners();
    ['mp-exams'].forEach(cat => {
        const box = document.getElementById('folders-' + cat);
        if (!box) return;
        const list = PACKS.filter(p => p.category === cat);
        if (!list.length) {
            box.innerHTML = '<p style="padding:20px;color:var(--text-light)">जल्द ही मटेरियल जोड़ा जाएगा।</p>';
            return;
        }
        box.innerHTML = list.map(p => {
            const count = p.locked ? (p.count || 0) : (p.materials || []).length;
            const label = p.locked ? `<i class="fas fa-lock"></i> ₹${p.price} में खरीदें` : '<i class="fas fa-book-open"></i> नोट्स खोलें';
            const fresh = (p.materials || []).filter(isNew).length;
            const sample = p.locked && (p.materials || []).length;
            return `
            <div class="folder" data-title="${esc(p.title)}" data-desc="${esc(p.description)}" data-tags="${esc((p.keywords || '') + ' ' + (p.chips || []).join(' '))}">
                <div class="exam-badge">${esc(p.badge)}</div>
                ${p.locked ? `<div class="sz-price">₹${p.price}</div>` : (p.price > 0 ? '<div class="sz-price sz-owned">✓ खरीदा हुआ</div>' : '')}
                ${packIconHtml(p)}
                <h3>${esc(p.title)}</h3>
                <p>${esc(p.description)}</p>
                ${count ? `<small class="sz-count"><i class="fas fa-file-lines"></i> ${count} नोट्स उपलब्ध</small>` : ''}
                <div class="exam-tags">${(p.chips || []).map(c => `<span>${esc(c)}</span>`).join('')}</div>
                ${fresh && !p.locked ? `<span class="sz-flag">🆕 ${fresh} नए नोट्स</span>` : ''}
                ${sample ? '<span class="sz-flag sz-flag-free">🎁 फ्री सैंपल देखें</span>' : ''}
                <button onclick="openPack('${esc(p.id)}')">${label}</button>
            </div>`;
        }).join('') + testCardHtml();
    });
    renderRecent();
}

// "नया जोड़ा गया": पिछले 14 दिन में जुड़े ताज़ा नोट्स (सबसे नए ऊपर, अधिकतम 3)
function renderRecent() {
    const box = document.getElementById('recent');
    if (!box) return;
    const rows = [];
    PACKS.forEach(p => (p.materials || []).forEach(m => { if (isNew(m) && !isSyllabus(m)) rows.push([p, m]); }));
    rows.sort((a, b) => Date.parse(b[1].addedAt) - Date.parse(a[1].addedAt));
    if (!rows.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<h3 class="recent-title"><i class="fas fa-bolt"></i> नया जोड़ा गया</h3>' +
        '<div class="recent-list">' + rows.slice(0, 3).map(([p, m]) =>
            matRow(Object.assign({}, m, { title: m.title + ' — ' + p.title }))).join('') + '</div>';
}

// =====================================================================
// मटेरियल पॉपअप: PDF / Drive लिंक / टेस्ट
// =====================================================================
function materialUrl(m) {
    if (m.kind === 'link') return m.url;
    // HTML टेस्ट सीधे नहीं, /test.html रैपर से खुलता है (sandbox + रिज़ल्ट सेव के लिए)
    if (m.kind === 'html') return '/test.html?f=' + encodeURIComponent(m.file) + (m._t ? '&t=' + encodeURIComponent(m._t) : '');
    // PDF साइट के अपने रीडर में खुलती है (फ़ोन पर सीधे डाउनलोड नहीं होती)
    if (m.kind === 'pdf') return '/viewer.html?f=' + encodeURIComponent(m.file) + '&n=' + encodeURIComponent(m.title || '') + (m.size ? '&s=' + m.size : '') + (m._t ? '&t=' + encodeURIComponent(m._t) : '');
    return fileUrl(m, false);
}
function fileUrl(m, dl) {
    const q = []; if (m._t) q.push('t=' + encodeURIComponent(m._t)); if (dl) q.push('dl=1');
    return '/files/' + encodeURIComponent(m.file) + (q.length ? '?' + q.join('&') : '');
}
// सिर्फ़ डाउनलोड: पन्ना नहीं खुलता, फ़ाइल सीधे सेव होती है
function szDownload(ev, id) {
    ev.preventDefault(); ev.stopPropagation();
    const hit = findMat(id); if (!hit) return;
    const m = hit[1];
    szMarkSeen(id);
    try { navigator.sendBeacon('/api/hit', new Blob([JSON.stringify({ mat: id })], { type: 'application/json' })); } catch (e) {}
    const a = document.createElement('a');
    a.href = fileUrl(m, true); a.download = ''; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
}
function szOffline(f) { try { return (JSON.parse(localStorage.getItem('sz-offline')) || []).indexOf(f) > -1; } catch (e) { return false; } }
function materialIcon(m) {
    if (m.kind === 'link' && ytId(m.url)) return 'fab fa-youtube';
    if (m.kind === 'pdf') return 'fas fa-file-pdf';
    if (isFormula(m)) return 'fas fa-calculator';
    if (m.kind === 'html') return 'fas fa-laptop-code';
    if (m.kind === 'link') return /drive\.google\.com|docs\.google\.com/i.test(m.url) ? 'fab fa-google-drive' : 'fas fa-link';
    return 'fas fa-file';
}
function materialLabel(m) {
    return m.kind === 'html' ? 'Start Test' : 'Open';
}


// Pre Exam के अंदर Mains Exam दिखाना (मटेरियल के नाम में "Mains" या "मेन्स" हो तो वह Mains में जाता है)
function fmtSize(b) { return b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
function isNew(m) { const t = Date.parse(m.addedAt || ''); return t && (Date.now() - t) < 14 * 86400000; }
function matMeta(m) {
    const type = m.kind === 'pdf' ? 'PDF' : isFormula(m) ? 'फ़ॉर्मूला' : m.kind === 'html' ? 'टेस्ट' : m.kind === 'link' ? (ytId(m.url || '') ? 'वीडियो' : /drive\.google\.com|docs\.google\.com/i.test(m.url || '') ? 'Google Drive' : 'लिंक') : 'फ़ाइल';
    return type + (m.size ? ' · ' + fmtSize(m.size) : '') + (m.file && szOffline(m.file) ? ' · ⬇ ऑफ़लाइन' : '');
}
// खुलने की गिनती सर्वर को भेजना (एडमिन में दिखती है)
function szHit(id) {
    szMarkSeen(id);
    try { navigator.sendBeacon('/api/hit', new Blob([JSON.stringify({ mat: id })], { type: 'application/json' })); } catch (e) {}
}
function findMat(id) {
    for (const p of PACKS) for (const m of (p.materials || [])) if (m.id === id) return [p, m];
    return null;
}
function szShare(ev, id) {
    ev.preventDefault(); ev.stopPropagation();
    const hit = findMat(id); if (!hit) return;
    const [p, m] = hit;
    const link = m._t ? location.origin : new URL(materialUrl(m), location.href).href;
    const text = m.title + ' (' + p.title + ') - Study Zone\n' + link;
    if (navigator.share) { navigator.share({ title: m.title, text: text, url: link }).catch(() => {}); return; }
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
}
function szSeen(id) { try { return (JSON.parse(localStorage.getItem('sz-seen')) || []).indexOf(id) > -1; } catch (e) { return false; } }
function szMarkSeen(id) { try { const a = JSON.parse(localStorage.getItem('sz-seen')) || []; if (a.indexOf(id) < 0) { a.push(id); localStorage.setItem('sz-seen', JSON.stringify(a)); if (typeof szSyncSoon === 'function') szSyncSoon(); } } catch (e) {} }
// फ़िल्टर के लिए मटेरियल का प्रकार: pdf / test / video / link
// फ़ॉर्मूला बुक के अध्याय (एडमिन → फ़ॉर्मूला बुक से जुड़े HTML): ये टेस्ट नहीं, पढ़ने की सामग्री हैं
const isFormula = m => m.kind === 'html' && (/^Maths-Formula-Booster_/.test(m.originalName || '') || /^Ch \d+ – .+ \| (हिंदी|English)$/.test(m.title || ''));
function matKind(m) {
    if (isFormula(m)) return 'formula';
    if (m.kind === 'html') return 'test';
    if (m.kind === 'link') return ytId(m.url || '') ? 'video' : 'link';
    return 'pdf';
}
function matRow(m) {
    const isFile = m.kind !== 'html' && m.kind !== 'link';
    const open = isFormula(m)
        ? '<span class="sz-open" title="खोलें" aria-label="खोलें"><i class="fas fa-book-open"></i></span>'
        : m.kind === 'html'
        ? '<span class="sz-open sz-open-text">Start</span>'
        : (isFile
            ? `<span class="sz-open sz-open-view" title="खोलें" aria-label="खोलें"><i class="fas fa-book-open"></i></span><span class="sz-open sz-open-dl" role="button" tabindex="0" title="डाउनलोड करें" aria-label="डाउनलोड करें" onclick="szDownload(event,'${esc(m.id)}')"><i class="fas fa-download"></i></span>`
            : `<span class="sz-open" title="Open" aria-label="Open"><i class="fas fa-arrow-up-right-from-square"></i></span>`);
    return `
        <a class="sz-mat" data-k="${matKind(m)}" data-new="${isNew(m) ? 1 : 0}" href="${esc(materialUrl(m))}" ${m.kind === 'link' ? 'target="_blank" rel="noopener"' : ''} onclick="szHit('${esc(m.id)}');${ytId(m.url) ? `return szPlay(event,'${ytId(m.url)}')` : ''}">
            <i class="${materialIcon(m)} sz-mat-icon"></i>
            <span class="sz-mat-name">${esc(m.title)}${isNew(m) ? '<span class="sz-new">नया</span>' : ''}<small>${esc(matMeta(m))}${szSeen(m.id) ? ' · <b>✓ देखा</b>' : ''}</small></span>
            <span class="sz-share" role="button" tabindex="0" title="सेव करें" aria-label="सेव करें" onclick="szToggleSave(event,'${esc(m.id)}')"><i class="${typeof szIsSaved === 'function' && szIsSaved(m.id) ? 'fas' : 'far'} fa-star"></i></span>
            <span class="sz-share" role="button" tabindex="0" title="शेयर करें" aria-label="शेयर करें" onclick="szShare(event,'${esc(m.id)}')"><i class="fas fa-share-nodes"></i></span>
            ${open}
        </a>`;
}
// Pre + Mains सिर्फ़ MP Teacher वर्ग 1, 2, 3 में होता है; Police/Patwari में एक ही पेपर
const hasMains = p => /वर्ग\s*[123]/.test((p && p.title) || '');
function paperLabel(p) {
    const t = (p && p.title) || '';
    if (/police|पुलिस/i.test(t)) return 'पुलिस पेपर';
    if (/patwari|पटवारी/i.test(t)) return 'पटवारी पेपर';
    return 'पेपर';
}
function packSections(mats, p) {
    if (!hasMains(p)) {
        const list = mats.filter(m => ['pre', 'mains'].includes(sectionOf(m)));
        const none = '<p style="text-align:center;color:var(--text-light);padding:10px;font-size:0.9rem;">Coming Soon</p>';
        return `
        <h3 style="color:var(--primary);margin:6px 0 10px;">${esc(paperLabel(p))}</h3>
        ${list.length ? list.map(matRow).join('') : none}`;
    }
    const pre = mats.filter(m => sectionOf(m) === 'pre');
    const mains = mats.filter(m => sectionOf(m) === 'mains');
    const soon = '<p style="text-align:center;color:var(--text-light);padding:10px;font-size:0.9rem;">Coming Soon</p>';
    return `
        <div class="sz-tabs">
            <button class="on" onclick="szTab(this,'pre')">Pre Exam (${pre.length})</button>
            <button onclick="szTab(this,'mains')">Mains Exam (${mains.length})</button>
        </div>
        <div class="sz-pane" data-pane="pre">${pre.length ? pre.map(matRow).join('') : soon}</div>
        <div class="sz-pane" data-pane="mains" style="display:none;">${mains.length ? mains.map(matRow).join('') : soon}</div>`;
}
function szTab(btn, which) {
    const root = btn.closest('.pack-modal') || document;
    root.querySelectorAll('.sz-tabs button').forEach(b => b.classList.toggle('on', b === btn));
    root.querySelectorAll('.sz-pane').forEach(p => { p.style.display = p.dataset.pane === which ? 'block' : 'none'; });
}

// डार्क / लाइट मोड
function toggleDark() {
    const on = document.documentElement.classList.toggle('dark');
    try { localStorage.setItem('sz-dark', on ? '1' : '0'); } catch (e) {}
    const b = document.getElementById('themeBtn');
    if (b) b.innerHTML = on ? '<i class="fas fa-sun"></i>' : '<i class="fas fa-moon"></i>';
}

// सभी फ़ोल्डर का एक जैसा पॉपअप: ऊपर नाम (स्थिर), फिर खोज + फ़िल्टर (स्थिर), नीचे कॉम्पैक्ट लिस्ट (स्क्रॉल)
const SZ_CHIPS = [['all', 'सभी'], ['pdf', 'PDF'], ['test', 'टेस्ट'], ['formula', 'फ़ॉर्मूला'], ['video', 'वीडियो'], ['link', 'लिंक'], ['new', '🆕 नया']];
function szChipsHtml(body) {
    const have = {};
    (body.match(/data-k="(\w+)"/g) || []).forEach(x => { have[x.slice(8, -1)] = 1; });
    if (/data-new="1"/.test(body)) have['new'] = 1;
    const shown = SZ_CHIPS.filter(c => c[0] === 'all' || have[c[0]]);
    if (shown.length < 3) return '';  // सिर्फ़ एक ही प्रकार हो तो फ़िल्टर की ज़रूरत नहीं
    return '<div class="sz-chips" role="group" aria-label="फ़िल्टर">' + shown.map((c, i) =>
        `<button type="button" class="${i ? '' : 'on'}" data-f="${c[0]}" onclick="szChip(this)">${c[1]}</button>`).join('') + '</div>';
}
function szModal(title, icon, body, count, logo) {
    const modal = document.createElement('div');
    modal.className = 'pack-modal sz-overlay';
    modal.innerHTML = `
        <div class="sz-sheet" role="dialog" aria-modal="true">
            <div class="sz-head">
                ${logo ? `<span class="sz-head-logo"><img src="${esc(logoSrc(logo))}" alt="" onerror="this.parentNode.remove()"></span>` : `<i class="${esc(icon)}"></i>`}
                <h2>${esc(title)}</h2>
                <button class="sz-close" aria-label="बंद करें" onclick="closePackModal()"><i class="fas fa-times"></i></button>
            </div>
            ${count > 5 ? '<input type="search" class="sz-find" placeholder="नोट्स खोजें..." aria-label="नोट्स खोजें" oninput="szFind(this)">' + szChipsHtml(body) : ''}
            <div class="sz-body">${body}</div>
        </div>`;
    modal.addEventListener('click', e => { if (e.target === modal) closePackModal(); });
    document.body.appendChild(modal);
    document.body.style.overflow = 'hidden';
}
function szChip(btn) {
    btn.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === btn));
    szFilter(btn.closest('.pack-modal'));
}
function szFind(input) { szFilter(input.closest('.pack-modal')); }
// खोज और फ़िल्टर साथ-साथ लगते हैं
function szFilter(root) {
    if (!root) return;
    const inp = root.querySelector('.sz-find'), on = root.querySelector('.sz-chips button.on');
    const q = inp ? inp.value.trim().toLowerCase() : '', f = on ? on.dataset.f : 'all';
    root.querySelectorAll('.sz-mat').forEach(a => {
        const okQ = !q || a.querySelector('.sz-mat-name').textContent.toLowerCase().includes(q);
        const okF = f === 'all' || (f === 'new' ? a.dataset.new === '1' : a.dataset.k === f);
        a.style.display = okQ && okF ? '' : 'none';
    });
    root.querySelectorAll('.sz-group').forEach(g => { g.style.display = (q || f !== 'all') && ![...g.querySelectorAll('.sz-mat')].some(a => a.style.display !== 'none') ? 'none' : ''; });
    let none = root.querySelector('.sz-none');
    const any = [...root.querySelectorAll('.sz-mat')].some(a => a.style.display !== 'none');
    if (!any && (q || f !== 'all')) {
        if (!none) { none = document.createElement('p'); none.className = 'sz-none'; none.textContent = 'कुछ नहीं मिला। खोज या फ़िल्टर बदलकर देखिए।'; root.querySelector('.sz-body').appendChild(none); }
    } else if (none) none.remove();
}

// Syllabus: जिस मटेरियल के नाम में "Syllabus" या "सिलेबस" हो वह यहाँ दिखता है
// हर मटेरियल किस हिस्से में दिखे: एडमिन में चुना हुआ section; पुराने मटेरियल के लिए नाम से अंदाज़ा
function sectionOf(m) {
    if (m.section) return m.section;
    const t = m.title || '';
    if (/syllabus|सिलेबस|पाठ्यक्रम/i.test(t)) return 'syllabus';
    if (/pyq|पिछले\s*साल|previous\s*year/i.test(t)) return 'pyq';
    if (m.kind === 'html' || /test|टेस्ट|quiz|mock/i.test(t)) return 'test';
    if (/mains|मेन्स|मैन्स/i.test(t)) return 'mains';
    return 'pre';
}
const isSyllabus = m => sectionOf(m) === 'syllabus';
function openSyllabus() {
    closePackModal();
    let count = 0;
    const body = PACKS.map(p => {
        const list = (p.materials || []).filter(isSyllabus);
        count += list.length;
        return `<div class="sz-group"><h4>${esc(p.title)}</h4>${list.length ? list.map(matRow).join('') : '<p class="sz-soon">Coming Soon</p>'}</div>`;
    }).join('');
    szModal('Syllabus', 'fas fa-list-check', body, count);
}

// Test: HTML टेस्ट फ़ाइल, या जिस मटेरियल के नाम में "Test" / "टेस्ट" / "Quiz" / "Mock" हो
const isTest = m => sectionOf(m) === 'test';
function testCardHtml() {
    return `
    <div class="folder test-card" data-title="Test Series" data-desc="MP Test" data-tags="test tests quiz mock टेस्ट">
        <div class="folder-icon"><i class="fas fa-pen-to-square"></i></div>
        <h3>Test Series</h3>
        <button onclick="openTests()"><i class="fas fa-pen"></i> Start Test</button>
    </div>`;
}
function openTests() {
    closePackModal();
    let count = 0;
    const body = PACKS.map(p => {
        const list = (p.materials || []).filter(isTest);
        count += list.length;
        return `<div class="sz-group"><h4>${esc(p.title)}</h4>${list.length ? list.map(matRow).join('') : '<p class="sz-soon">Coming Soon</p>'}</div>`;
    }).join('');
    szModal('Test Series', 'fas fa-pen-to-square', body, count);
}

// PYQ: पिछले साल के प्रश्न (एडमिन में section "PYQ" चुनें, या नाम में PYQ / "पिछले साल" लिखें)
const isPyq = m => sectionOf(m) === 'pyq';
function openPyq() {
    closePackModal();
    let count = 0;
    const body = PACKS.map(p => {
        const list = (p.materials || []).filter(isPyq);
        count += list.length;
        return `<div class="sz-group"><h4>${esc(p.title)}</h4>${list.length ? list.map(matRow).join('') : '<p class="sz-soon">Coming Soon</p>'}</div>`;
    }).join('');
    szModal('पिछले साल के प्रश्न (PYQ)', 'fas fa-clock-rotate-left', body, count);
}

function openPack(id) {
    const p = PACKS.find(x => x.id === id);
    if (!p) return;
    closePackModal();
    const mats = p.materials || [];
    const body = `
        ${szJustPaid && szJustPaid.pack === p.id ? paidBannerHtml(szJustPaid.pay) : ''}
        ${p.locked ? buyBoxHtml(p) + (mats.length ? '<h4 class="sz-sample-h"><i class="fas fa-gift"></i> पहले फ्री सैंपल देखिए</h4>' + mats.map(matRow).join('') : '') : packSections(mats, p)}`;
    szJustPaid = null;
    szModal(p.title, p.icon, body, p.locked ? 0 : mats.length, p.logo);
    const pm = document.querySelector('.pack-modal'); if (pm) pm.dataset.szpack = id;
}

// alert() की जगह: बंद न होने वाला (ठीक है दबाने तक) सुंदर संदेश-बॉक्स, जिसका टेक्स्ट कॉपी हो सकता है
// (पेमेंट के बाद की Payment ID जैसी ज़रूरी बातों के लिए ज़रूरी)। इन-ऐप ब्राउज़र में alert() अक्सर दबा दिया जाता है।
function szAlert(msg) {
    const old = document.querySelector('.sz-alert'); if (old) old.remove();
    const prev = document.activeElement;
    const d = document.createElement('div');
    d.className = 'sz-overlay sz-alert'; d.style.zIndex = '10002';
    d.innerHTML = '<div class="sz-sheet" role="alertdialog" aria-modal="true" aria-label="सूचना" style="max-width:380px;padding:18px;"><p style="margin:0 0 14px;line-height:1.6;color:var(--text);white-space:pre-line;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text;">' + esc(msg) + '</p><button class="sz-buy-btn" type="button">ठीक है</button></div>';
    const close = () => { d.remove(); if (prev && prev.focus) { try { prev.focus(); } catch (e) {} } };
    d.querySelector('button').addEventListener('click', close);
    d.addEventListener('click', e => { if (e.target === d) close(); });
    document.body.appendChild(d);
    d.querySelector('button').focus();
}

function closePackModal() {
    const modal = document.querySelector('.pack-modal');
    if (modal) { modal.remove(); document.body.style.overflow = 'auto'; }
}
// ---- फ़ोन का बैक बटन ----
// हर पॉप-अप (पैक, सिलेबस, PYQ, क्विज़, लॉगिन) खुलने पर इतिहास में एक कदम जुड़ता है; बैक दबाने पर पहले पॉप-अप बंद होता है,
// साइट से बाहर नहीं जाते। X से बंद करने पर वह कदम वापस हट जाता है। पैक का #pack= लिंक PDF से लौटने पर वही पैक फिर खोल देता है।
function szOverlaySync(added, removed) {
    const st = !!(history.state && history.state.szOv);
    try {
        if (added.length) {
            const md = added[added.length - 1];
            const url = md.dataset.szpack ? '#pack=' + md.dataset.szpack : null;
            if (!st) history.pushState({ szOv: 1 }, '', url || location.href);
            else if (removed.length) history.replaceState({ szOv: 1 }, '', url || (location.pathname + location.search));   // एक पॉप-अप की जगह दूसरा: वही कदम
        } else if (removed.length) {
            if (st) history.back();
            else if (/^#pack=/.test(location.hash || '')) history.replaceState(null, '', location.pathname + location.search);
        }
    } catch (e) {}
}
(function () {
    const isM = n => n.nodeType === 1 && n.classList && n.classList.contains('pack-modal');
    const obs = new MutationObserver(recs => {
        const added = [], removed = [];
        recs.forEach(r => { r.addedNodes.forEach(n => { if (isM(n)) added.push(n); }); r.removedNodes.forEach(n => { if (isM(n)) removed.push(n); }); });
        if (added.length || removed.length) szOverlaySync(added, removed);
    });
    const go = () => obs.observe(document.body, { childList: true });
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
})();
window.addEventListener('popstate', () => {
    const md = document.querySelector('.pack-modal');
    const st = !!(history.state && history.state.szOv);
    if (!st && md) { md.remove(); document.body.style.overflow = 'auto'; }
    else if (st && !md) {
        const hm = /^#pack=([a-z0-9]+)$/.exec(location.hash || '');
        if (hm && typeof PACKS !== 'undefined' && PACKS.some(p => p.id === hm[1])) openPack(hm[1]);
    }
});
document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const a = document.querySelector('.sz-alert');
    if (a) a.remove(); else closePackModal();
});


// =====================================================================
// पेमेंट (Razorpay) - पेड पैक खरीदना और एक्सेस याद रखना
// =====================================================================
let SZ_ACCESS = {};
try { SZ_ACCESS = JSON.parse(localStorage.getItem('sz-access') || '{}') || {}; } catch (e) { SZ_ACCESS = {}; }
function saveAccess() { try { localStorage.setItem('sz-access', JSON.stringify(SZ_ACCESS)); } catch (e) {} }
let szJustPaid = null;

async function szPost(path, body) {
    const res = await fetch(path, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, (function () { try { const t = localStorage.getItem('sz-stoken'); return t ? { 'X-Student-Token': t } : {}; } catch (e) { return {}; } })()), body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const err = new Error(data.error || 'कुछ गड़बड़ी हुई, फिर कोशिश करें'); err.status = res.status; throw err; }
    return data;
}

// जिन पैक का एक्सेस इस फ़ोन में सेव है, उनके नोट्स खोलना
async function unlockPacks() {
    await Promise.all(PACKS.filter(p => p.locked && SZ_ACCESS[p.id]).map(async p => {
        try {
            const r = await szPost('/api/unlock', { packId: p.id, token: SZ_ACCESS[p.id] });
            // फ़ाइल खोलने के लिए सर्वर से मिला छोटी अवधि वाला टोकन (खरीद वाला टोकन नहीं)
            p.materials = (r.materials || []).map(m => Object.assign({}, m, { _t: r.ft }));
            p.locked = false;
        } catch (e) {
            // लॉगिन के बिना 401 आए तो पुराना टोकन न हटाएँ: लॉगिन के बाद वही खाते में जोड़ा जाता है
            if (e.status === 401 && typeof SZ_USER !== 'undefined' && SZ_USER) { delete SZ_ACCESS[p.id]; saveAccess(); }
        }
    }));
}

function paidBannerHtml(payId) {
    return `<div class="sz-paid-ok"><b>✅ पेमेंट सफल!</b><br>आपकी Payment ID: <b>${esc(payId)}</b><br><small>इसे सेव रखें। दूसरे फ़ोन/ब्राउज़र में एक्सेस पाने के लिए यह और आपका मोबाइल नंबर चाहिए।</small></div>`;
}

function buyBoxHtml(p) {
    const u = typeof SZ_USER !== 'undefined' ? SZ_USER : null;
    const head = `${p.description ? `<p class="sz-buy-desc">${esc(p.description)}</p>` : ''}
        <div class="sz-buy-price">₹${p.price} <small>एक बार का भुगतान</small></div>
        <ul class="sz-perks">
            <li><i class="fas fa-check-circle"></i> ${p.count || 0} नोट्स / मटेरियल का पूरा पैक</li>
            <li><i class="fas fa-check-circle"></i> पेमेंट होते ही तुरंत एक्सेस</li>
            <li><i class="fas fa-check-circle"></i> आपके खाते में हमेशा के लिए सुरक्षित, किसी भी फ़ोन से खुलेगा</li>
            <li><i class="fas fa-check-circle"></i> UPI / कार्ड / नेटबैंकिंग, Razorpay से सुरक्षित पेमेंट</li>
            <li><i class="fab fa-whatsapp"></i> कोई दिक्कत हो तो WhatsApp पर सीधी मदद</li>
        </ul>`;
    if (!u) return `
    <div class="sz-buy">${head}
        <p class="sz-buy-info">खरीद आपके खाते से जुड़ती है, इसलिए पहले लॉगिन करें (मोबाइल नंबर + पासवर्ड, 1 मिनट)।</p>
        <button class="sz-buy-btn" onclick="szOpenAuth('login', () => openPack('${esc(p.id)}'))"><i class="fas fa-user"></i> लॉगिन करें</button>
        <button class="sz-buy-btn alt" onclick="szAuthForPack('${esc(p.id)}')">नया खाता बनाएँ</button>
    </div>`;
    return `
    <div class="sz-buy">${head}
        <p class="sz-buy-info">खरीदार: <b>${esc(u.name)}</b> (${esc(u.phone || u.email || '')})</p>
        <input type="email" id="szBuyEmail" placeholder="ईमेल (वैकल्पिक - रसीद के लिए)" autocomplete="email" maxlength="100" value="${esc(u.email || '')}">
        <div style="display:flex;gap:8px;align-items:stretch;margin-top:8px;">
            <input type="text" id="szCpn" placeholder="कूपन कोड (हो तो)" autocapitalize="characters" autocomplete="off" maxlength="20" style="flex:1;min-width:0;margin:0;text-transform:uppercase;">
            <button type="button" class="sz-buy-btn alt" onclick="szApplyCoupon('${esc(p.id)}')" style="width:auto;flex:0 0 auto;margin:0;padding:0 16px;">लगाएँ</button>
        </div>
        <p id="szCpnMsg" role="status" style="font-size:.85rem;font-weight:600;margin:6px 0 0;min-height:1em;"></p>
        <button class="sz-buy-btn" id="szBuyBtn" onclick="szBuy('${esc(p.id)}')"><i class="fas fa-lock"></i> ₹${p.price} चुकाएँ (UPI / कार्ड / नेटबैंकिंग)</button>
        <p class="sz-buy-note">पेमेंट Razorpay से सुरक्षित होता है। <a href="/policies.html" target="_blank" rel="noopener">नियम व रिफ़ंड नीति</a></p>
        <details class="sz-restore">
            <summary>पहले (बिना लॉगिन) खरीद चुके हैं? अपने खाते में जोड़ें</summary>
            <input type="text" id="szRestorePay" placeholder="Payment ID (pay_...)" autocapitalize="off">
            <input type="tel" id="szRestorePhone" placeholder="खरीदते समय वाला मोबाइल नंबर" inputmode="numeric" maxlength="14">
            <button class="sz-buy-btn alt" onclick="szRestore('${esc(p.id)}')">एक्सेस वापस पाएँ</button>
        </details>
    </div>`;
}

function szLoadRzp() {
    return new Promise((resolve, reject) => {
        if (window.Razorpay) return resolve();
        const s = document.createElement('script');
        s.src = 'https://checkout.razorpay.com/v1/checkout.js';
        s.onload = resolve;
        s.onerror = () => reject(new Error('पेमेंट विंडो लोड नहीं हुई। इंटरनेट जाँचकर फिर कोशिश करें।'));
        document.head.appendChild(s);
    });
}

// कूपन लगाकर कीमत दिखाना (असली कीमत ऑर्डर बनते समय सर्वर तय करता है)
async function szApplyCoupon(id) {
    const code = ((document.getElementById('szCpn') || {}).value || '').trim();
    const msg = document.getElementById('szCpnMsg'), btn = document.getElementById('szBuyBtn');
    const pk = (typeof PACKS !== 'undefined' ? PACKS : []).find(x => x.id === id) || {};
    const setMsg = (t, ok) => { if (msg) { msg.textContent = t; msg.style.color = ok ? '#1a7f37' : '#d93025'; } };
    const reset = () => { if (btn) btn.innerHTML = '<i class="fas fa-lock"></i> ₹' + pk.price + ' चुकाएँ (UPI / कार्ड / नेटबैंकिंग)'; };
    if (!code) { setMsg('', true); reset(); return; }
    try {
        const r = await szPost('/api/pay/coupon', { packId: id, code: code });
        setMsg('✅ कूपन लग गया: ₹' + r.discount + ' की छूट', true);
        if (btn) btn.innerHTML = '<i class="fas fa-lock"></i> <s>₹' + r.list + '</s> ₹' + r.final + ' चुकाएँ (UPI / कार्ड / नेटबैंकिंग)';
    } catch (e) { if (e.status === 401 && typeof acExpired === 'function') acExpired(); setMsg(e.message, false); reset(); }
}

async function szBuy(id) {
    if (typeof SZ_USER === 'undefined' || !SZ_USER) { szOpenAuth('login', () => openPack(id)); return; }
    const name = SZ_USER.name, phone = SZ_USER.phone;
    const email = ((document.getElementById('szBuyEmail') || {}).value || '').trim();
    const btn = document.getElementById('szBuyBtn');
    btn.disabled = true;
    try {
        await szLoadRzp();
        const cpn = ((document.getElementById('szCpn') || {}).value || '').trim();
        const o = await szPost('/api/pay/order', { packId: id, email: email, coupon: cpn });
        const rz = new Razorpay({
            key: o.keyId, amount: o.amount, currency: 'INR', order_id: o.orderId,
            name: 'Study Zone', description: o.title, prefill: { name: name, contact: phone, email: email },
            theme: { color: '#d63384' },
            modal: { ondismiss: function () { btn.disabled = false; } },
            handler: async function (resp) {
                try {
                    const v = await szPost('/api/pay/verify', resp);
                    SZ_ACCESS[id] = v.token; saveAccess();
                    szJustPaid = { pack: id, pay: resp.razorpay_payment_id };
                    await unlockPacks(); renderPacks(); openPack(id);
                } catch (e) {
                    szAlert('पेमेंट हो गया है, पर नोट्स खुलने में दिक्कत आई।\nअपनी Payment ID सेव कर लें: ' + resp.razorpay_payment_id + '\n"एक्सेस वापस पाएँ" से खोलें या WhatsApp पर संपर्क करें।');
                    btn.disabled = false;
                }
            }
        });
        rz.on('payment.failed', function (r) {
            szAlert('पेमेंट नहीं हो पाया' + (r && r.error && r.error.description ? ': ' + r.error.description : '') + '। दोबारा कोशिश करें।');
            btn.disabled = false;
        });
        rz.open();
    } catch (e) { if (e.status === 401 && typeof acExpired === 'function') acExpired(); szAlert(e.message); btn.disabled = false; }
}

async function szRestore(id) {
    const pay = (document.getElementById('szRestorePay').value || '').trim();
    const phone = (document.getElementById('szRestorePhone').value || '').replace(/\D/g, '').slice(-10);
    if (!/^pay_/.test(pay) || !/^[6-9]\d{9}$/.test(phone)) { szAlert('Payment ID (pay_ से शुरू) और 10 अंकों का मोबाइल नंबर डालें'); return; }
    try {
        const v = await szPost('/api/pay/restore', { packId: id, paymentId: pay, phone: phone });
        SZ_ACCESS[id] = v.token; saveAccess();
        await unlockPacks(); renderPacks(); openPack(id);
    } catch (e) { szAlert(e.message); }
}


// कीबोर्ड से भी बटन चलें (Enter / Space)
document.addEventListener('keydown', function (e) {
    const t = e.target;
    if ((e.key === 'Enter' || e.key === ' ') && t && t.getAttribute && t.getAttribute('role') === 'button') { e.preventDefault(); t.click(); }
});

// =====================================================================
// v3.2: पेज व्यू / सर्च गिनती, आँकड़े, चैनल कार्ड, #pack= लिंक से सीधे पैक खोलना
// =====================================================================
function szBeacon(obj) {
    try { navigator.sendBeacon('/api/hit', new Blob([JSON.stringify(obj)], { type: 'application/json' })); } catch (e) {}
}
let _szQ = '', _szQt;
function szLogSearch(term) {
    clearTimeout(_szQt);
    _szQt = setTimeout(function () { if (term.length >= 2 && term !== _szQ) { _szQ = term; szBeacon({ q: term }); } }, 1800);
}
function szStats() {
    const el = document.getElementById('siteStats');
    if (!el || !PACKS.length) return;
    const notes = PACKS.reduce((a, p) => a + (p.locked ? (p.count || 0) : (p.materials || []).length), 0);
    el.textContent = PACKS.length + ' पैक · ' + notes + ' नोट्स/टेस्ट उपलब्ध' + (PACKS.some(p => p.locked) ? ' · फ्री सैंपल मौजूद' : '');
}
// WhatsApp/Telegram चैनल (एडमिन → सेटिंग): अलग कार्ड नहीं, भरोसा पट्टी में एक और बटन
async function szChannel() {
    try {
        const r = await fetch('/api/settings');
        const s = await r.json();
        if (!s) return;
        try { s.siteLogo ? localStorage.setItem('sz-hero-logo', s.siteLogo) : localStorage.removeItem('sz-hero-logo'); } catch (e) {}
        const h1 = document.querySelector('header h1'), cur = h1 && h1.querySelector('.hero-logo');
        if (cur && s.siteLogo && !cur.src.endsWith(logoSrc(s.siteLogo))) cur.remove();
        szHeroLogo(s.siteLogo || DEFAULT_LOGO);
        const box = document.querySelector('.sz-trust-btns');
        if (!box || !s.channelUrl) return;
        const tg = /t\.me|telegram/i.test(s.channelUrl);
        if (tg && /t\.me\/mp_study_zone/i.test(s.channelUrl)) return;  // यही चैनल पहले से बटन में है
        box.insertAdjacentHTML('beforeend', '<a href="' + esc(s.channelUrl) + '" target="_blank" rel="noopener"><i class="' + (tg ? 'fab fa-telegram' : 'fab fa-whatsapp') + '"></i> ' + (tg ? 'Telegram चैनल' : 'WhatsApp चैनल') + '</a>');
    } catch (e) {}
}
function szOpenFromHash() {
    if (location.hash === '#quiz' && typeof openQuiz === 'function') { openQuiz(); return; }
    if (location.hash === '#pyq' && typeof openPyq === 'function') { openPyq(); return; }
    const m = /^#pack=([a-z0-9]+)$/.exec(location.hash || '');
    if (m && PACKS.some(p => p.id === m[1])) { openPack(m[1]); }
}
// "आगे पढ़ें": PDF रीडर आख़िरी पढ़ा पेज याद रखता है; होम पर वहीं से आगे खोलने का बटन
function szResume() {
    const box = document.getElementById('resume');
    if (!box) return;
    let d = null;
    try { d = JSON.parse(localStorage.getItem('sz-last')); } catch (e) {}
    const ok = d && /^\?[A-Za-z0-9%._~&=+-]{3,1500}$/.test(d.q || '') && d.pg >= 1 && d.total > 1 && d.pg < d.total && Date.now() - (d.at || 0) < 30 * 86400000;
    // पेड मटेरियल का एक्सेस-टोकन कुछ घंटे चलता है, इसलिए पुराना टोकन वाला लिंक नहीं दिखाते
    if (!ok || (/[?&]t=/.test(d.q) && Date.now() - d.at > 5 * 3600000)) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="sz-resume"><a href="/viewer.html' + esc(d.q) + '"><i class="fas fa-book-open"></i><span><small>आगे पढ़ें</small><b>' + esc(d.name || 'PDF') + '</b><em>पेज ' + d.pg + ' / ' + d.total + '</em></span><i class="fas fa-arrow-right go"></i></a>' +
        '<button type="button" aria-label="हटाएँ" onclick="szResumeClear()">&times;</button></div>';
}
function szResumeClear() { try { localStorage.removeItem('sz-last'); } catch (e) {} szResume(); }
function szAfterLoad() {
    szResume();
    szStats();
    szChannel();
    szOpenFromHash();
    try { if (!sessionStorage.getItem('sz-view')) { sessionStorage.setItem('sz-view', '1'); szBeacon({ v: 1 }); } } catch (e) {}
}

// v3.4: नीचे का मेन्यू और ऊपर के जल्दी-खोज बटन
function szNav(which, btn) {
    if (which === 'home') {
        document.querySelectorAll('.sz-nav button').forEach(b => b.classList.toggle('on', b === btn));
    }
    if (which === 'home') window.scrollTo({ top: 0, behavior: 'smooth' });
    else if (which === 'quiz' && typeof openQuiz === 'function') openQuiz();
    else if (which === 'pyq' && typeof openPyq === 'function') openPyq();
    else if (which === 'video') openVideos();
    else if (which === 'acct' && typeof szAcctClick === 'function') szAcctClick();
}
function szQuick(term) {
    const i = document.getElementById('searchInput');
    if (!i) return;
    i.value = term;
    i.dispatchEvent(new Event('input'));
    i.scrollIntoView({ behavior: 'smooth', block: 'center' });
}


// ---- वीडियो क्लास (YouTube): साइट के अंदर ही चलते हैं ----
function ytId(u) {
    const x = String(u || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/);
    return x ? x[1] : '';
}
function szPlay(ev, id) {
    if (ev && (ev.ctrlKey || ev.metaKey)) return true;
    if (ev) ev.preventDefault();
    const o = document.createElement('div');
    o.className = 'sz-yt';
    o.innerHTML = '<div class="sz-yt-box"><button type="button" class="sz-yt-x" aria-label="बंद करें">&times;</button><iframe src="https://www.youtube-nocookie.com/embed/' + id + '?rel=0&modestbranding=1&autoplay=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen title="वीडियो क्लास"></iframe></div>';
    o.addEventListener('click', e => { if (e.target === o || e.target.classList.contains('sz-yt-x')) o.remove(); });
    document.body.appendChild(o);
    return false;
}
const isVideo = m => sectionOf(m) === 'video';
function openVideos() {
    closePackModal();
    let count = 0;
    const body = PACKS.map(p => {
        const list = (p.materials || []).filter(isVideo);
        count += list.length;
        return `<div class="sz-group"><h4>${esc(p.title)}</h4>${list.length ? list.map(matRow).join('') : '<p class="sz-soon">Coming Soon</p>'}</div>`;
    }).join('');
    szModal('वीडियो क्लास', 'fab fa-youtube', body, count);
}

// ऐप इंस्टॉल बटन: ब्राउज़र अनुमति दे तभी दिखता है; इंस्टॉल हो चुका हो तो नहीं
let szInstallEvt = null;
window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); szInstallEvt = e;
    const b = document.getElementById('szInstallBtn'); if (b) b.style.display = '';
});
window.addEventListener('appinstalled', () => { szInstallEvt = null; const b = document.getElementById('szInstallBtn'); if (b) b.style.display = 'none'; });
function szInstall() {
    if (!szInstallEvt) return false;
    szInstallEvt.prompt();
    szInstallEvt.userChoice.finally(() => { szInstallEvt = null; const b = document.getElementById('szInstallBtn'); if (b) b.style.display = 'none'; });
    return false;
}
