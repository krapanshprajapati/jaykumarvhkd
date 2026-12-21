// टेस्ट (HTML) फ़ाइल के अंत में जुड़ने वाली छोटी स्क्रिप्ट:
// टेस्ट अब sandbox iframe में चलता है (साइट का टोकन/localStorage नहीं दिखता), इसलिए रिज़ल्ट सीधे सर्वर को नहीं,
// रैपर पेज (/test.html) को postMessage से जाता है; रैपर लॉगिन टोकन के साथ सेव करके नतीजा वापस बताता है।
// (टेस्ट फ़ाइल में कुछ बदलने की ज़रूरत नहीं; CFG, QUESTIONS, st, T, left, TOTAL_SEC, submit() वाले ESB-style टेस्ट पर चलता है)
export const RESULT_SCRIPT = `<script>(function(){
if(typeof CFG==='undefined'||typeof QUESTIONS==='undefined'||typeof st==='undefined'||typeof submit!=='function')return;
var rid=Date.now().toString(36)+Math.random().toString(36).slice(2,8),sent=false,msg='',timer=0;
var M_OK='✅ यह रिज़ल्ट आपके Study Zone खाते में सेव हो गया (होमपेज → मेरा खाता में देखें)।';
var M_NOLOGIN='⚠️ आप लॉगिन नहीं हैं, इसलिए यह रिज़ल्ट आपके खाते में सेव नहीं हुआ। <a href="/" target="_blank">Study Zone पर लॉगिन करें</a> और अगला टेस्ट लॉगिन करके दें।';
var M_FAIL='⚠️ रिज़ल्ट सेव नहीं हो पाया। <button onclick="szRetrySave()" style="padding:3px 10px">दोबारा कोशिश करें</button>';
var M_DIRECT='⚠️ यह टेस्ट सीधे खोला गया है, इसलिए रिज़ल्ट सेव नहीं होगा। Study Zone होमपेज से टेस्ट खोलें।';
function calc(){var c=0,w=0,u=0,by={};st.forEach(function(s,i){var code=String(QUESTIONS[i].code||'');by[code]=by[code]||{t:0,c:0,w:0,u:0};by[code].t++;
 if(s.a<0){u++;by[code].u++}else if(s.a===QUESTIONS[i].ans){c++;by[code].c++}else{w++;by[code].w++}});
 return{rid:rid,testId:(new URLSearchParams(location.search).get('f')||location.pathname.split('/').pop()),title:CFG.title,marks:c*CFG.marksCorrect-w*CFG.negative,max:T*CFG.marksCorrect,correct:c,wrong:w,skipped:u,total:T,used:TOTAL_SEC-left,parts:by}}
function esc2(s){return String(s).replace(/[&<>]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;'}[c]})}
function extra(rk){var h='',c=calc(),ps=Object.keys(c.parts).filter(function(k){return c.parts[k].t>0}).map(function(k){var p=c.parts[k];return{k:k,a:Math.round(p.c*100/p.t)}}).sort(function(x,y){return x.a-y.a});
 if(rk&&rk.rank)h+='<div style="margin-top:8px"><b>🏆 आपकी रैंक: '+rk.rank+' / '+rk.total+'</b></div>';
 if(rk&&rk.top&&rk.top.length)h+='<div style="margin-top:6px;font-size:13px">टॉप '+rk.top.length+': '+rk.top.map(function(t,i){return (i+1)+'. '+esc2(t.n||'-')+' ('+t.m+')'}).join(' · ')+'</div>';
 if(ps.length>1)h+='<div style="margin-top:6px;font-size:13px">📊 भाग-वार सटीकता: '+ps.map(function(x){return esc2(x.k||'-')+' '+x.a+'%'}).join(' · ')+'<br>⚠️ सबसे कमज़ोर: <b>'+esc2(ps[0].k||'-')+'</b> ('+ps[0].a+'%) - इसे दोबारा पढ़ें</div>';
 return h}
function show(){var r=document.getElementById('res');if(!r||!done)return;var d=document.getElementById('szst');
 if(!d){d=document.createElement('div');d.id='szst';d.style.cssText='margin-top:14px;padding:10px 12px;border-radius:6px;font-size:14px;background:#eef2ff;color:#1a3c8c';}
 r.appendChild(d);d.innerHTML=msg}
window.szRetrySave=function(){sent=false;send()};
window.addEventListener('message',function(ev){
 if(ev.source!==window.parent)return;var d=ev.data;
 if(!d||d.type!=='sz-result-ack'||d.rid!==rid)return;
 clearTimeout(timer);msg=d.status==='ok'?M_OK+extra(d.rank):(d.status==='nologin'?M_NOLOGIN:M_FAIL);show()});
function send(){if(sent)return;sent=true;
 if(window.parent===window){msg=M_DIRECT;show();return}
 msg='⏳ रिज़ल्ट आपके खाते में सेव हो रहा है...';show();
 timer=setTimeout(function(){msg=M_FAIL;show()},10000);
 try{window.parent.postMessage({type:'sz-result',data:calc()},'*')}catch(e){clearTimeout(timer);msg=M_FAIL;show()}}
var os=window.submit;window.submit=function(){var was=done;os.apply(this,arguments);if(!was&&done)send()};
var sr=window.showResult;if(typeof sr==='function')window.showResult=function(){sr.apply(this,arguments);if(sent)show()};
})();</script>`;
