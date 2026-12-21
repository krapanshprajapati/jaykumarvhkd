// आज का क्विज़ - रोज़ 5 सवाल (तारीख़ के हिसाब से बदलते हैं)। नए सवाल यहीं जोड़ें।
const SZ_QUIZ = [
{
"q": "मध्य प्रदेश की राजधानी कौन-सी है?",
"o": [
"इंदौर",
"भोपाल",
"ग्वालियर",
"जबलपुर"
],
"a": 1,
"e": "भोपाल MP की राजधानी है।"
},
{
"q": "क्षेत्रफल की दृष्टि से भारत में MP का स्थान क्या है?",
"o": [
"पहला",
"दूसरा",
"तीसरा",
"चौथा"
],
"a": 1,
"e": "राजस्थान के बाद MP दूसरा सबसे बड़ा राज्य है।"
},
{
"q": "मध्य प्रदेश का राज्य पशु कौन-सा है?",
"o": [
"बाघ",
"चीतल",
"बारहसिंगा",
"हाथी"
],
"a": 2,
"e": "बारहसिंगा MP का राज्य पशु है।"
},
{
"q": "मध्य प्रदेश का राज्य पक्षी कौन-सा है?",
"o": [
"मोर",
"दूधराज",
"तोता",
"सारस"
],
"a": 1,
"e": "दूधराज (शाह बुलबुल) MP का राज्य पक्षी है।"
},
{
"q": "नर्मदा नदी का उद्गम स्थल कौन-सा है?",
"o": [
"अमरकंटक",
"महू",
"बैतूल",
"पचमढ़ी"
],
"a": 0,
"e": "नर्मदा अमरकंटक (अनूपपुर) से निकलती है।"
},
{
"q": "वर्तमान मध्य प्रदेश का गठन कब हुआ?",
"o": [
"1 नवंबर 1950",
"26 जनवरी 1950",
"1 नवंबर 1956",
"15 अगस्त 1947"
],
"a": 2,
"e": "राज्य पुनर्गठन के बाद 1 नवंबर 1956 को MP बना।"
},
{
"q": "साँची का स्तूप किस शासक से जुड़ा है?",
"o": [
"अशोक",
"अकबर",
"हर्षवर्धन",
"कनिष्क"
],
"a": 0,
"e": "साँची का स्तूप सम्राट अशोक ने बनवाया था।"
},
{
"q": "खजुराहो के मंदिर किस वंश ने बनवाए?",
"o": [
"गुप्त",
"चंदेल",
"परमार",
"मौर्य"
],
"a": 1,
"e": "खजुराहो के मंदिर चंदेल शासकों ने बनवाए।"
},
{
"q": "महाकालेश्वर ज्योतिर्लिंग किस शहर में है?",
"o": [
"उज्जैन",
"भोपाल",
"सागर",
"रीवा"
],
"a": 0,
"e": "महाकालेश्वर उज्जैन में क्षिप्रा नदी के तट पर है।"
},
{
"q": "ओंकारेश्वर ज्योतिर्लिंग किस नदी के तट पर है?",
"o": [
"चंबल",
"ताप्ती",
"नर्मदा",
"बेतवा"
],
"a": 2,
"e": "ओंकारेश्वर नर्मदा के तट पर स्थित है।"
},
{
"q": "भारतीय संविधान के किस भाग में मूल अधिकार हैं?",
"o": [
"भाग 2",
"भाग 3",
"भाग 4",
"भाग 5"
],
"a": 1,
"e": "मूल अधिकार संविधान के भाग 3 में हैं।"
},
{
"q": "राज्यसभा सदस्य का कार्यकाल कितना होता है?",
"o": [
"4 वर्ष",
"5 वर्ष",
"6 वर्ष",
"7 वर्ष"
],
"a": 2,
"e": "राज्यसभा सदस्य का कार्यकाल 6 वर्ष है।"
},
{
"q": "भारत के प्रथम राष्ट्रपति कौन थे?",
"o": [
"डॉ. राजेंद्र प्रसाद",
"डॉ. राधाकृष्णन",
"जवाहरलाल नेहरू",
"सरदार पटेल"
],
"a": 0,
"e": "डॉ. राजेंद्र प्रसाद भारत के प्रथम राष्ट्रपति थे।"
},
{
"q": "पानीपत की पहली लड़ाई कब हुई?",
"o": [
"1526",
"1556",
"1761",
"1192"
],
"a": 0,
"e": "1526 में बाबर और इब्राहिम लोदी के बीच हुई।"
},
{
"q": "विटामिन C की कमी से कौन-सा रोग होता है?",
"o": [
"रिकेट्स",
"स्कर्वी",
"रतौंधी",
"बेरी-बेरी"
],
"a": 1,
"e": "विटामिन C की कमी से स्कर्वी होता है।"
},
{
"q": "सूर्य के सबसे निकट का ग्रह कौन-सा है?",
"o": [
"शुक्र",
"पृथ्वी",
"बुध",
"मंगल"
],
"a": 2,
"e": "बुध (Mercury) सूर्य के सबसे निकट है।"
},
{
"q": "'वंदे मातरम्' के रचयिता कौन हैं?",
"o": [
"रवींद्रनाथ टैगोर",
"बंकिमचंद्र चटर्जी",
"इकबाल",
"भारतेंदु"
],
"a": 1,
"e": "वंदे मातरम् बंकिमचंद्र चटर्जी ने लिखा।"
},
{
"q": "पंचायती राज को संवैधानिक दर्जा किस संशोधन से मिला?",
"o": [
"42वाँ",
"44वाँ",
"73वाँ",
"86वाँ"
],
"a": 2,
"e": "73वें संशोधन (1992) से पंचायती राज को दर्जा मिला।"
},
{
"q": "भारतीय दंड संहिता (IPC) की जगह कौन-सा क़ानून आया है?",
"o": [
"भारतीय न्याय संहिता",
"भारतीय साक्ष्य अधिनियम",
"BNSS",
"POCSO"
],
"a": 0,
"e": "IPC की जगह भारतीय न्याय संहिता (BNS) 1 जुलाई 2024 से लागू है।"
},
{
"q": "CrPC की जगह कौन-सी संहिता आई है?",
"o": [
"भारतीय न्याय संहिता",
"भारतीय नागरिक सुरक्षा संहिता",
"आईटी एक्ट",
"CPC"
],
"a": 1,
"e": "CrPC की जगह भारतीय नागरिक सुरक्षा संहिता (BNSS) आई है।"
}
];
const SZ_ALERT_URL = 'https://wa.me/917869952173?text=' + encodeURIComponent('नमस्ते, मुझे Study Zone के नए नोट्स की सूचना चाहिए।'); // WhatsApp चैनल बने तो यहाँ उसका लिंक डालें
const szDay = () => Math.floor((Date.now() + 19800000) / 86400000);
const szGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
const szSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
function szTodayQs() { const n = SZ_QUIZ.length, s = (szDay() * 5) % n; return [0,1,2,3,4].map(i => SZ_QUIZ[(s + i) % n]); }
let szQs = [], szI = 0, szScore = 0;

function renderQuizCards() {
    const box = document.getElementById('daily-quiz'); if (!box) return;
    const st = szGet('sz-streak', { n: 0, last: 0 });
    const streak = (st.last === szDay() || st.last === szDay() - 1) ? st.n : 0;
    const done = szGet('sz-quiz-done', 0) === szDay();
    box.innerHTML = `
    <div class="syl-card" onclick="openQuiz()" role="button" tabindex="0">
        <div class="syl-icon"><i class="fas fa-bolt"></i></div>
        <div class="syl-text"><h3>आज का क्विज़</h3><p>${done ? '✓ आज का पूरा! कल नए सवाल आएँगे' : '5 सवाल, 2 मिनट'}${streak ? ' | 🔥 ' + streak + ' दिन' : ''}</p></div>
        <span class="syl-btn">${done ? 'दोबारा' : 'शुरू'}</span>
    </div>
    <a class="syl-card" href="${SZ_ALERT_URL}" target="_blank" rel="noopener" style="margin-top:12px">
        <div class="syl-icon"><i class="fab fa-whatsapp"></i></div>
        <div class="syl-text"><h3>नए नोट्स की सूचना पाएँ</h3><p>WhatsApp पर नया नोट्स आते ही खबर</p></div>
        <span class="syl-btn">जुड़ें</span>
    </a>
    <a class="syl-card" href="https://wa.me/?text=${encodeURIComponent('Study Zone - MP परीक्षाओं के नोट्स, टेस्ट और रोज़ क्विज़: ' + location.origin)}" target="_blank" rel="noopener" style="margin-top:12px">
        <div class="syl-icon"><i class="fas fa-share-nodes"></i></div>
        <div class="syl-text"><h3>दोस्तों को भेजें</h3><p>साथ पढ़ने वालों के साथ Study Zone शेयर करें</p></div>
        <span class="syl-btn">शेयर</span>
    </a>`;
}
function openQuiz() {
    closePackModal(); szQs = szTodayQs(); szI = 0; szScore = 0;
    const m = document.createElement('div'); m.className = 'pack-modal'; m.id = 'quizModal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.75);display:flex;justify-content:center;align-items:center;z-index:10000;padding:20px;overflow-y:auto;';
    m.addEventListener('click', e => { if (e.target === m) closePackModal(); });
    document.body.appendChild(m); document.body.style.overflow = 'hidden'; szQuizStep();
}
function szQuizShell(inner) {
    document.getElementById('quizModal').innerHTML = `<div style="background:var(--card);border-radius:20px;padding:26px;max-width:560px;width:100%;max-height:90vh;overflow-y:auto;position:relative;">
    <button onclick="closePackModal()" aria-label="बंद करें" style="position:absolute;top:12px;right:12px;background:var(--primary);color:#fff;border:none;width:36px;height:36px;border-radius:50%;cursor:pointer;"><i class="fas fa-times"></i></button>${inner}</div>`;
}
function szQuizStep() {
    const q = szQs[szI];
    szQuizShell(`<p style="color:var(--text-light);font-size:.85rem;margin-bottom:6px;">सवाल ${szI + 1} / ${szQs.length}</p>
    <h3 style="color:var(--dark);margin-bottom:16px;padding-right:30px;">${q.q}</h3>
    ${q.o.map((t, i) => `<button class="sz-opt" onclick="szAnswer(${i})" style="display:block;width:100%;text-align:left;padding:12px 14px;margin-bottom:10px;border:2px solid #d9dee8;border-radius:12px;background:var(--light);color:var(--dark);font-size:.95rem;cursor:pointer;">${t}</button>`).join('')}
    <div id="szExp"></div>`);
}
function szAnswer(i) {
    const q = szQs[szI], btns = document.querySelectorAll('.sz-opt');
    btns.forEach((b, k) => { b.disabled = true; if (k === q.a) b.style.borderColor = '#28a745'; else if (k === i) b.style.borderColor = '#dc3545'; });
    if (i === q.a) szScore++;
    const last = szI === szQs.length - 1;
    document.getElementById('szExp').innerHTML = `<p style="margin:6px 0 14px;padding:10px 12px;border-radius:10px;background:var(--light);color:var(--dark);">${i === q.a ? '✅ सही! ' : '❌ सही जवाब: ' + q.o[q.a] + '. '}${q.e}</p>
    <button class="sz-retry" onclick="${last ? 'szQuizEnd()' : 'szI++;szQuizStep()'}">${last ? 'नतीजा देखें' : 'अगला सवाल'}</button>`;
}
function szQuizEnd() {
    const today = szDay(), st = szGet('sz-streak', { n: 0, last: 0 });
    if (st.last !== today) { szSet('sz-streak', { n: st.last === today - 1 ? st.n + 1 : 1, last: today }); }
    szSet('sz-quiz-done', today);
    const hist = szGet('sz-qhist', []), ex = hist.find(h => h.d === today);
    if (!ex) hist.push({ d: today, s: szScore, t: szQs.length }); else if (szScore > ex.s) ex.s = szScore;
    szSet('sz-qhist', hist.slice(-120));
    if (typeof szSyncSoon === 'function') szSyncSoon();
    const n = szGet('sz-streak', { n: 1 }).n, msg = encodeURIComponent('मैंने Study Zone के आज के क्विज़ में ' + szScore + '/' + szQs.length + ' स्कोर किया! 🔥 ' + n + ' दिन की लगातार प्रैक्टिस। तुम भी खेलो: ' + location.origin);
    szQuizShell(`<div style="text-align:center;padding:10px 0;"><div style="font-size:3rem;">${szScore >= 4 ? '🏆' : szScore >= 2 ? '👍' : '💪'}</div>
    <h2 style="color:var(--dark);">${szScore} / ${szQs.length}</h2><p style="color:var(--text-light);margin:6px 0 16px;">🔥 ${n} दिन की लगातार प्रैक्टिस। कल फिर आइए!</p>
    <a class="sz-retry" href="https://wa.me/?text=${msg}" target="_blank" rel="noopener"><i class="fab fa-whatsapp"></i> दोस्तों को चुनौती दें</a></div>`);
    renderQuizCards();
}
renderQuizCards();
