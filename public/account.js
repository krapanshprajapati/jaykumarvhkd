// Study Zone - विद्यार्थी खाता (मोबाइल + पासवर्ड)
// प्रगति (देखे नोट्स, क्विज़ स्ट्रीक/इतिहास, सेव किए नोट्स) और खरीदे पैक खाते में हमेशा के लिए सेव रहते हैं।
// फ़ोन की localStorage सिर्फ़ तेज़ कॉपी है; असली डेटा सर्वर पर है।

const AC_TOK = 'sz-stoken', AC_USER = 'sz-suser';
const acGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
const acSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const acTok = () => { try { return localStorage.getItem(AC_TOK) || ''; } catch (e) { return ''; } };
let SZ_USER = acTok() ? acGet(AC_USER, null) : null;
let acResults = [], acAfter = null, acSyncTimer = 0, acBusy = false;

async function acApi(method, path, body, keepalive) {
    const t = acTok();
    const res = await fetch(path, {
        method, keepalive: !!keepalive,
        headers: Object.assign({ 'Content-Type': 'application/json' }, t ? { 'X-Student-Token': t } : {}),
        body: body ? JSON.stringify(body) : undefined
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(d.error || 'कुछ गड़बड़ी हुई, फिर कोशिश करें'); e.status = res.status; throw e; }
    return d;
}

// ---------- प्रगति: फ़ोन <-> खाता ----------
function acLocalData() {
    return { seen: acGet('sz-seen', []), saved: acGet('sz-saved', []), streak: acGet('sz-streak', { n: 0, last: 0 }), quizDone: acGet('sz-quiz-done', 0), history: acGet('sz-qhist', []) };
}
function acApplyData(d) {
    acSet('sz-seen', d.seen || []); acSet('sz-saved', d.saved || []); acSet('sz-streak', d.streak || { n: 0, last: 0 });
    acSet('sz-quiz-done', d.quizDone || 0); acSet('sz-qhist', d.history || []);
}
function acClearLocal() {
    acResults = [];
    ['sz-seen', 'sz-saved', 'sz-streak', 'sz-quiz-done', 'sz-qhist', 'sz-access', AC_TOK, AC_USER].forEach(k => { try { localStorage.removeItem(k); } catch (e) {} });
}
function acExpired() {
    acClearLocal(); SZ_USER = null; SZ_ACCESS = {};
    acRefreshUi(); if (typeof unlockPacks === 'function') { loadPacks(); }
}
async function acPush(first) {
    if (!SZ_USER) return;
    try {
        const r = await acApi('PUT', '/api/student/data', { data: acLocalData(), first: !!first }, true);
        acApplyData(r.data);
    } catch (e) { if (e.status === 401) acExpired(); }
}
function szSyncSoon() {
    if (!SZ_USER) return;
    clearTimeout(acSyncTimer); acSyncTimer = setTimeout(() => acPush(false), 1500);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && SZ_USER && acSyncTimer) { clearTimeout(acSyncTimer); acSyncTimer = 0; acPush(false); } });

// लॉगिन / पेज खुलने के बाद: पुराने खरीद-टोकन जोड़ना, प्रगति मिलाना, एक्सेस लाना, पेज ताज़ा करना
async function acBoot(first) {
    if (!SZ_USER || acBusy) return; acBusy = true;
    try {
        if (first && Object.keys(SZ_ACCESS || {}).length) await acApi('POST', '/api/student/claim', { tokens: SZ_ACCESS }).catch(() => {});
        if (first) await acPush(true);
        const me = await acApi('GET', '/api/student/me');
        SZ_USER = me.user; acSet(AC_USER, me.user);
        if (!first) acApplyData(me.data);
        acResults = me.results || [];
        SZ_ACCESS = Object.assign({}, me.access); saveAccess();
        if (typeof PACKS !== 'undefined' && PACKS.length) { await loadPacks(); }
        if (typeof renderQuizCards === 'function') renderQuizCards();
    } catch (e) { if (e.status === 401) acExpired(); }
    acBusy = false; acRefreshUi();
}

// ---------- हेडर बटन + बैनर ----------
function acRefreshUi() {
    const b = document.getElementById('acctBtn');
    if (b) b.innerHTML = SZ_USER ? '<i class="fas fa-user-check"></i> ' + acEsc((SZ_USER.name || '').split(' ')[0].slice(0, 10)) : '<i class="fas fa-user"></i> लॉगिन';
    const ban = document.getElementById('acctBanner');
    if (ban) ban.innerHTML = SZ_USER ? '' : `<div class="ac-slim" onclick="szOpenAuth('reg')" role="button" tabindex="0" onkeydown="if(event.key==='Enter')szOpenAuth('reg')">
        <i class="fas fa-user-graduate" aria-hidden="true"></i>
        <span><b>फ्री खाता बनाएँ</b> — टेस्ट रिज़ल्ट, ⭐ नोट्स और खरीदे पैक हर फ़ोन पर सुरक्षित</span>
        <em>बनाएँ <i class="fas fa-arrow-right" aria-hidden="true"></i></em>
    </div>`;
}
const acEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function szAcctClick() { SZ_USER ? szOpenAccount() : szOpenAuth('login'); }
function acModal(inner, full) {
    if (typeof closePackModal === 'function') closePackModal();
    const m = document.createElement('div'); m.className = 'pack-modal' + (full ? ' ac-full' : '');
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.75);display:flex;justify-content:center;align-items:center;z-index:10000;padding:20px;overflow-y:auto;';
    m.innerHTML = `<div class="ac-box" style="background:var(--card);border-radius:20px;padding:26px;max-width:480px;width:100%;max-height:90vh;overflow-y:auto;position:relative;box-shadow:0 20px 60px rgba(0,0,0,0.3);">
        <button onclick="closePackModal()" aria-label="बंद करें" style="position:absolute;top:12px;right:12px;background:var(--primary);color:#fff;border:none;width:36px;height:36px;border-radius:50%;cursor:pointer;"><i class="fas fa-times"></i></button>${inner}</div>`;
    m.addEventListener('click', e => { if (e.target === m) closePackModal(); });
    document.body.appendChild(m); document.body.style.overflow = 'hidden';
}

// ---------- लॉगिन / नया खाता ----------
let acMode = 'login';
function szOpenAuth(mode, after) {
    acMode = mode === 'reg' ? 'reg' : 'login'; acAfter = after || null;
    acModal(`<div class="ac-hero">
        <div class="ac-logo"><i class="fas fa-user-graduate"></i></div>
        <h2 id="acTitle">फ्री खाता बनाइए</h2>
        <p id="acSub">MP की परीक्षाओं की तैयारी, एक ही जगह</p>
        <div class="ac-perks"><span><i class="fas fa-check"></i> 100% फ्री</span><span><i class="fas fa-check"></i> रिज़ल्ट सेव</span><span><i class="fas fa-check"></i> हर फ़ोन पर</span></div>
    </div>
    <div class="ac-form">
    <div class="sz-tabs"><button id="acTabL" onclick="acTab('login')">लॉगिन</button><button id="acTabR" onclick="acTab('reg')">नया खाता</button></div>
    <form class="sz-buy" onsubmit="return acSubmit(event)" autocomplete="on">
        <div class="ac-f"><i class="fas fa-user"></i><input type="text" id="acName" placeholder="आपका नाम" autocomplete="name" maxlength="60"></div>
        <div class="ac-f"><i class="fas fa-mobile-screen"></i><input type="tel" id="acPhone" placeholder="मोबाइल नंबर (वैकल्पिक)" autocomplete="tel" inputmode="numeric" maxlength="14"></div>
        <div class="ac-f"><i class="fas fa-envelope"></i><input type="email" id="acEmail" placeholder="ईमेल आईडी" autocomplete="email" maxlength="100"></div>
        <div class="ac-f"><i class="fas fa-lock"></i><input type="password" id="acPw" placeholder="पासवर्ड (कम से कम 6 अक्षर)" maxlength="64"><button type="button" class="ac-eye" onclick="acEye(this)" aria-label="पासवर्ड दिखाएँ"><i class="fas fa-eye"></i></button></div>
        <p id="acErr" role="alert" style="color:#d93025;font-size:.85rem;margin:0;font-weight:600;"></p>
        <button class="sz-buy-btn" id="acBtn" type="submit"></button>
        <p class="ac-safe"><i class="fas fa-shield-halved"></i> आपकी जानकारी सुरक्षित रखी जाती है।</p>
        <p class="sz-buy-note" id="acNote"></p>
    </form></div>`, true);
    acTab(acMode);
}
function acEye(btn) {
    const i = document.getElementById('acPw'); if (!i) return;
    const show = i.type === 'password'; i.type = show ? 'text' : 'password';
    btn.innerHTML = show ? '<i class="fas fa-eye-slash"></i>' : '<i class="fas fa-eye"></i>';
}
function acTab(mode) {
    acMode = mode;
    const g = id => document.getElementById(id);
    g('acTabL').classList.toggle('on', mode === 'login'); g('acTabR').classList.toggle('on', mode === 'reg');
    g('acName').closest('.ac-f').style.display = g('acPhone').closest('.ac-f').style.display = mode === 'reg' ? 'block' : 'none';
    g('acEmail').type = mode === 'reg' ? 'email' : 'text'; g('acEmail').placeholder = mode === 'reg' ? 'ईमेल आईडी' : 'ईमेल आईडी (या मोबाइल नंबर)';
    const tt = g('acTitle'), ss = g('acSub');
    if (tt) tt.textContent = mode === 'reg' ? 'फ्री खाता बनाइए' : 'वापस आपका स्वागत है';
    if (ss) ss.textContent = mode === 'reg' ? 'MP की परीक्षाओं की तैयारी, एक ही जगह' : 'अपनी प्रगति और खरीदे पैक पाने के लिए लॉगिन करें';
    g('acPw').autocomplete = mode === 'reg' ? 'new-password' : 'current-password';
    g('acBtn').textContent = mode === 'reg' ? 'फ्री खाता बनाएँ' : 'लॉगिन करें';
    g('acNote').innerHTML = mode === 'reg'
        ? 'खाता बनाकर आप <a href="/policies.html" target="_blank" rel="noopener">नियम व प्राइवेसी नीति</a> मानते हैं।'
        : 'पासवर्ड भूल गए? <a href="#" onclick="acForgot();return false">ईमेल (Gmail) से रीसेट करें</a> या <a href="https://wa.me/917869952173?text=' + encodeURIComponent('नमस्ते, मैं Study Zone का पासवर्ड भूल गया हूँ। मेरी ईमेल आईडी: ') + '" target="_blank" rel="noopener">WhatsApp पर बताएँ</a>।';
}
async function acSubmit(ev) {
    ev.preventDefault();
    const g = id => (document.getElementById(id).value || '').trim();
    const phone = g('acPhone').replace(/\D/g, '').slice(-10), email = g('acEmail').toLowerCase(), pw = document.getElementById('acPw').value;
    const btn = document.getElementById('acBtn');
    acErr('');
    if (acMode === 'reg') {
        if (g('acName').length < 2) { acErr('अपना नाम लिखें'); document.getElementById('acName').focus(); return false; }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { acErr('सही ईमेल आईडी डालें'); document.getElementById('acEmail').focus(); return false; }
        if (g('acPhone') && !/^[6-9]\d{9}$/.test(phone)) { acErr('मोबाइल नंबर सही डालें या खाली छोड़ें'); document.getElementById('acPhone').focus(); return false; }
    } else if (email.length < 5) { acErr('ईमेल आईडी या मोबाइल नंबर डालें'); document.getElementById('acEmail').focus(); return false; }
    if (pw.length < 6) { acErr('पासवर्ड कम से कम 6 अक्षर का रखें'); document.getElementById('acPw').focus(); return false; }
    btn.disabled = true; const label = btn.textContent; btn.textContent = 'कृपया रुकें...';
    try {
        const r = await acApi('POST', acMode === 'reg' ? '/api/student/register' : '/api/student/login',
            acMode === 'reg' ? { name: g('acName'), phone: phone, email: email, password: pw } : { id: email, password: pw });
        try { localStorage.setItem(AC_TOK, r.token); } catch (e) {}
        SZ_USER = r.user; acSet(AC_USER, r.user);
        const cb = acAfter; acAfter = null;
        await acBoot(true);
        if (typeof closePackModal === 'function') closePackModal();
        if (cb) cb(); else acToast('✅ ' + (acMode === 'reg' ? 'खाता बन गया' : 'लॉगिन हो गया') + ', ' + (r.user.name || ''));
    } catch (e) { acErr(e.message); btn.disabled = false; btn.textContent = label; }
    return false;
}
// ---------- पासवर्ड भूल गए (ईमेल कोड) ----------
let acFStep = 1;
function acForgot() {
    acFStep = 1;
    acModal(`<div class="ac-hero"><div class="ac-logo"><i class="fas fa-key"></i></div><h2>पासवर्ड रीसेट</h2><p id="acFSub">अपनी ईमेल आईडी डालिए, उस पर 6 अंकों का कोड भेजा जाएगा</p></div>
    <div class="ac-form"><form class="sz-buy" onsubmit="return acForgotSubmit(event)" autocomplete="off">
        <div class="ac-f"><i class="fas fa-envelope"></i><input type="email" id="acFMail" placeholder="खाते में जुड़ी ईमेल आईडी" maxlength="100" autocomplete="email" inputmode="email"></div>
        <div id="acFStep2" style="display:none">
            <div class="ac-f"><i class="fas fa-hashtag"></i><input type="text" id="acFCode" placeholder="ईमेल में आया 6 अंकों का कोड" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></div>
            <div class="ac-f"><i class="fas fa-lock"></i><input type="password" id="acFPw" placeholder="नया पासवर्ड (कम से कम 6 अक्षर)" maxlength="64" autocomplete="new-password"></div>
        </div>
        <p id="acErr" role="alert" style="color:#d93025;font-size:.85rem;margin:0;font-weight:600;"></p>
        <button class="sz-buy-btn" id="acFBtn" type="submit">कोड भेजें</button>
    </form></div>`, true);
}
async function acForgotSubmit(ev) {
    ev.preventDefault();
    const el = id => document.getElementById(id), btn = el('acFBtn');
    const email = (el('acFMail').value || '').trim().toLowerCase();
    acErr('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { acErr('सही ईमेल आईडी डालें'); return false; }
    const code = (el('acFCode').value || '').replace(/\D/g, ''), pw = el('acFPw').value;
    if (acFStep === 2) {
        if (code.length !== 6) { acErr('ईमेल में आया 6 अंकों का कोड डालें'); return false; }
        if (pw.length < 6) { acErr('नया पासवर्ड कम से कम 6 अक्षर का रखें'); return false; }
    }
    btn.disabled = true;
    try {
        if (acFStep === 1) {
            const r = await acApi('POST', '/api/student/forgot', { email: email });
            acFStep = 2; el('acFStep2').style.display = 'block'; el('acFSub').textContent = r.message || 'कोड भेज दिया गया है';
            btn.textContent = 'पासवर्ड बदलें';
        } else {
            const r = await acApi('POST', '/api/student/reset', { email: email, code: code, newPassword: pw });
            try { localStorage.setItem(AC_TOK, r.token); } catch (e) {}
            SZ_USER = r.user; acSet(AC_USER, r.user); acAfter = null;
            await acBoot(true);
            if (typeof closePackModal === 'function') closePackModal();
            acToast('✅ पासवर्ड बदल गया, लॉगिन हो गया');
        }
    } catch (e) { acErr(e.message); }
    btn.disabled = false;
    return false;
}
async function acSaveEmail() {
    const em = (document.getElementById('acMail').value || '').trim(), pw = document.getElementById('acMailPw').value;
    const pe = document.getElementById('acMailErr'); if (pe) pe.textContent = '';
    try { const r = await acApi('POST', '/api/student/email', { email: em, password: pw }); SZ_USER = r.user; acSet(AC_USER, r.user); acToast('✅ ईमेल सेव हो गया'); }
    catch (e) { if (pe) pe.textContent = e.message; }
}
function acErr(msg) { const e = document.getElementById('acErr'); if (e) e.textContent = msg || ''; }
function acToast(msg) {
    const t = document.createElement('div'); t.textContent = msg;
    t.style.cssText = 'position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#222;color:#fff;padding:10px 18px;border-radius:50px;z-index:10001;font-size:.9rem;max-width:90%;text-align:center;';
    document.body.appendChild(t); setTimeout(() => t.remove(), 2800);
}
function szAuthForPack(id) { szOpenAuth('reg', () => openPack(id)); }

// ---------- मेरा खाता ----------
function szOpenAccount() {
    if (!SZ_USER) return szOpenAuth('login');
    const hist = acGet('sz-qhist', []), st = acGet('sz-streak', { n: 0, last: 0 });
    const day = Math.floor((Date.now() + 19800000) / 86400000);
    const streak = (st.last === day || st.last === day - 1) ? st.n : 0;
    const seen = acGet('sz-seen', []).length, saved = acGet('sz-saved', []);
    const bought = (typeof PACKS !== 'undefined' ? PACKS : []).filter(p => SZ_ACCESS && SZ_ACCESS[p.id]);
    const savedHtml = saved.map(id => (typeof findMat === 'function' && findMat(id))).filter(Boolean).map(h => matRow(h[1])).join('');
    const date = d => new Date(d * 86400000).toLocaleDateString('hi-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const recent = acResults.slice(-8).reverse();
    const totalTests = acResults.length;
    const marks = acResults.reduce((a, r) => a + (Number(r.marks) || 0), 0);
    const maxMarks = acResults.reduce((a, r) => a + (Number(r.max) || 0), 0);
    const avgPct = maxMarks > 0 ? Math.max(0, Math.round(marks / maxMarks * 100)) : 0;
    const correct = acResults.reduce((a, r) => a + (Number(r.correct) || 0), 0);
    const attempted = acResults.reduce((a, r) => a + (Number(r.correct) || 0) + (Number(r.wrong) || 0), 0);
    const accuracy = attempted ? Math.round(correct / attempted * 100) : 0;
    acModal(`<div class="sz-dash-head" style="padding:16px;border-radius:16px;background:linear-gradient(120deg,#6d28d9,#db2777);color:#fff;margin:0 0 14px;">
        <div style="font-size:.78rem;opacity:.88;letter-spacing:.04em;">STUDENT DASHBOARD</div>
        <h2 style="margin:3px 0;color:#fff;font-size:1.35rem;"><i class="fas fa-user-graduate"></i> ${acEsc(SZ_USER.name)}</h2>
        <div style="font-size:.82rem;opacity:.9;">${SZ_USER.phone ? '📱 ' + acEsc(SZ_USER.phone) : '✉️ ' + acEsc(SZ_USER.email || '')}</div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin-bottom:16px;">
        ${[['📝', totalTests, 'टेस्ट दिए'], ['📊', avgPct + '%', 'औसत स्कोर'], ['🎯', accuracy + '%', 'सटीकता'], ['🔥', streak, 'दिन की स्ट्रीक']].map(x => `<div style="background:var(--light);border-radius:13px;padding:12px;text-align:center;"><div style="font-size:1.35rem;font-weight:800;color:var(--dark);">${x[0]} ${x[1]}</div><div style="font-size:.76rem;color:var(--text-light);">${x[2]}</div></div>`).join('')}
    </div>
    <div style="display:flex;gap:8px;margin-bottom:16px;text-align:center;">
        ${[['✅', hist.length, 'क्विज़ किए'], ['👁', seen, 'नोट्स देखे'], ['⭐', saved.length, 'सेव नोट्स']].map(x => `<div style="flex:1;background:var(--light);border-radius:12px;padding:10px 4px;"><div style="font-size:1.15rem;font-weight:800;color:var(--dark);">${x[0]} ${x[1]}</div><div style="font-size:.7rem;color:var(--text-light);">${x[2]}</div></div>`).join('')}
    </div>
    <a href="/online-exam.html" style="display:block;text-align:center;padding:12px;border-radius:11px;background:var(--primary);color:#fff;text-decoration:none;font-weight:700;margin:0 0 16px;">📝 ऑनलाइन परीक्षा दें</a>
    <h4 style="color:var(--dark);margin:0 0 8px;">🏆 मेरी टेस्ट रैंकिंग</h4>
    <p style="color:var(--text-light);font-size:.78rem;margin:0 0 8px;">हर टेस्ट में लॉगिन करके दिए गए सर्वश्रेष्ठ स्कोर के आधार पर रैंक दिखाई जाएगी।</p>
    ${recent.length ? recent.slice(0,5).map((r,i) => `<div style="padding:10px 12px;margin-bottom:8px;background:var(--light);border-radius:10px;border-left:4px solid var(--primary);"><div style="font-weight:650;color:var(--dark);font-size:.88rem;">${acEsc(r.title || 'ऑनलाइन टेस्ट')}</div><div style="font-size:.78rem;color:var(--text-light);margin-top:3px;">अंक <b>${r.marks}/${r.max}</b> · सही ${r.correct} · गलत ${r.wrong} · छोड़े ${r.skipped}</div><div id="ac-rank-${i}" style="font-size:.78rem;color:var(--primary);font-weight:700;margin-top:5px;">रैंक लोड हो रही है…</div></div>`).join('') : '<p style="font-size:.84rem;color:var(--text-light);">अभी कोई टेस्ट रिज़ल्ट नहीं है। टेस्ट देने के बाद यहाँ आपकी रैंक दिखेगी।</p>'}
    <h4 style="color:var(--dark);margin:16px 0 8px;">📚 मेरे खरीदे पैक</h4>
    ${bought.length ? bought.map(p => `<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;background:var(--light);border-radius:10px;border-left:4px solid var(--success);"><a href="#" onclick="event.preventDefault();openPack('${acEsc(p.id)}')" style="flex:1;min-width:0;display:block;padding:10px 12px;color:var(--dark);font-weight:600;overflow-wrap:anywhere;">${acEsc(p.title)}</a><button type="button" onclick="acInvoice('${acEsc(p.id)}')" style="flex:0 0 auto;margin-right:8px;padding:7px 10px;border:0;border-radius:8px;background:#fff;color:var(--primary);font-weight:600;font-size:.8rem;cursor:pointer;">🧾 रसीद</button></div>`).join('') : '<p style="color:var(--text-light);font-size:.85rem;margin:0 0 14px;">अभी कोई पेड पैक नहीं खरीदा।</p>'}
    <h4 style="color:var(--dark);margin:14px 0 8px;">⭐ सेव किए नोट्स</h4>
    ${savedHtml || '<p style="color:var(--text-light);font-size:.85rem;margin:0 0 14px;">किसी भी नोट्स पर ⭐ दबाएँ, वह यहाँ हमेशा के लिए सेव हो जाएगा।</p>'}
    ${hist.length ? `<h4 style="color:var(--dark);margin:14px 0 8px;">📈 क्विज़ का इतिहास</h4><p style="color:var(--text-light);font-size:.85rem;margin:0 0 14px;line-height:1.9;">${hist.slice(-10).reverse().map(h => `${date(h.d)}: <b>${h.s}/${h.t}</b>`).join(' &nbsp;·&nbsp; ')}</p>` : ''}
    <details class="sz-restore" style="margin-top:14px;"><summary>पासवर्ड बदलें</summary><div class="sz-buy">
        <input type="password" id="acOld" placeholder="पुराना पासवर्ड" autocomplete="current-password">
        <input type="password" id="acNew" placeholder="नया पासवर्ड (कम से कम 6 अक्षर)" autocomplete="new-password">
        <p id="acPwErr" role="alert" style="color:#d93025;font-size:.85rem;margin:0;font-weight:600;"></p>
        <button class="sz-buy-btn alt" onclick="acChangePw()">पासवर्ड बदलें</button></div></details>
    <details class="sz-restore" style="margin-top:10px;"><summary>ईमेल जोड़ें / बदलें (पासवर्ड भूलने पर कोड इसी पर आएगा)</summary><div class="sz-buy">
        <input type="email" id="acMail" placeholder="आपका Gmail / ईमेल" value="${acEsc((SZ_USER && SZ_USER.email) || '')}" maxlength="100" autocomplete="email">
        <input type="password" id="acMailPw" placeholder="अपना पासवर्ड (पुष्टि के लिए)" autocomplete="current-password">
        <p id="acMailErr" role="alert" style="color:#d93025;font-size:.85rem;margin:0;font-weight:600;"></p>
        <button class="sz-buy-btn alt" onclick="acSaveEmail()">ईमेल सेव करें</button></div></details>
    <button class="sz-buy-btn" style="margin-top:16px;background:#6c757d;" onclick="szLogout()"><i class="fas fa-right-from-bracket"></i> लॉगआउट</button>`);
    // रैंक निजी खाते के अनुरोध से आती है; सार्वजनिक रूप से मोबाइल नंबर नहीं दिखता।
    recent.slice(0,5).forEach(async (r,i) => {
        const el = document.getElementById('ac-rank-' + i);
        if (!el || !r.testId) { if (el) el.textContent = 'रैंक उपलब्ध नहीं'; return; }
        try {
            const rk = await acApi('GET', '/api/student/rank?f=' + encodeURIComponent(r.testId));
            el.textContent = rk.rank ? `आपकी रैंक: ${rk.rank} / ${rk.total} विद्यार्थी` : 'इस टेस्ट की रैंक अभी उपलब्ध नहीं';
            if (rk.top && rk.top.length) {
                const leaders = document.createElement('div');
                leaders.style.cssText = 'font-size:.72rem;color:var(--text-light);font-weight:400;margin-top:5px;line-height:1.6;';
                leaders.textContent = 'टॉप: ' + rk.top.map((x,j) => `${j+1}. ${x.n} (${x.m}/${x.x})`).join(' · ');
                el.parentNode.appendChild(leaders);
            }
        } catch (e) { el.textContent = 'रैंक लोड नहीं हो सकी'; }
    });
}
// खरीदे पैक की रसीद नई टैब में खोलना (वहाँ से Print / PDF सेव)
async function acInvoice(id) {
    const w = window.open('', '_blank');
    if (w) w.document.write('<p style="font-family:sans-serif;padding:20px">रसीद लोड हो रही है...</p>');
    try {
        const res = await fetch('/api/student/invoice?pack=' + encodeURIComponent(id), { headers: { 'X-Student-Token': acTok() } });
        if (!res.ok) { const d = await res.json().catch(() => ({})); const e = new Error(d.error || 'रसीद नहीं मिली'); e.status = res.status; throw e; }
        const blob = new Blob([await res.text()], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        if (w) w.location.href = url; else window.location.href = url;
    } catch (e) {
        if (w) w.close();
        if (e.status === 401 && typeof acExpired === 'function') acExpired();
        acToast(e.message || 'रसीद नहीं मिली');
    }
}
async function acChangePw() {
    const o = document.getElementById('acOld').value, n = document.getElementById('acNew').value;
    const pe = document.getElementById('acPwErr'); if (pe) pe.textContent = '';
    if (n.length < 6) { if (pe) pe.textContent = 'नया पासवर्ड कम से कम 6 अक्षर का रखें'; return; }
    try { const r = await acApi('POST', '/api/student/password', { oldPassword: o, newPassword: n }); try { localStorage.setItem(AC_TOK, r.token); } catch (e) {} closePackModal(); acToast('✅ पासवर्ड बदल गया'); }
    catch (e) { if (pe) pe.textContent = e.message; }
}
async function szLogout() {
    if (acSyncTimer) { clearTimeout(acSyncTimer); acSyncTimer = 0; await acPush(false); }
    acClearLocal(); SZ_USER = null; SZ_ACCESS = {};
    closePackModal(); acRefreshUi(); renderQuizCards(); await loadPacks();
    acToast('लॉगआउट हो गया');
}

// ---------- ⭐ सेव करना ----------
function szToggleSave(ev, id) {
    ev.preventDefault(); ev.stopPropagation();
    const a = acGet('sz-saved', []), i = a.indexOf(id), on = i < 0;
    if (on) a.push(id); else a.splice(i, 1);
    acSet('sz-saved', a);
    const ic = ev.currentTarget.querySelector('i'); if (ic) { ic.classList.toggle('fas', on); ic.classList.toggle('far', !on); }
    if (SZ_USER) szSyncSoon(); else if (on) acToast('⭐ सेव हुआ। लॉगिन करने पर हमेशा के लिए रहेगा');
}
const szIsSaved = id => acGet('sz-saved', []).indexOf(id) > -1;

document.addEventListener('DOMContentLoaded', () => { acRefreshUi(); if (SZ_USER) acBoot(false); });
