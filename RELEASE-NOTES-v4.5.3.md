# Study Zone v4.5.3

छोटा, सुरक्षित अपडेट (सिर्फ़ 5 फ़ाइलें बदली हैं: sw.js, sitemap.xml, package.json, CHANGELOG.md और यह नोट)।

- Service worker cache नाम बदला: `sz-v4-5-3`
- ऑफ़लाइन कैश में online-exam, faq, policies पेज जुड़े
- sitemap में online-exam और policies जुड़े

## Deploy से पहले
1. Netlify → Site settings → Environment variables में `TOKEN_SECRET` (लंबी रैंडम स्ट्रिंग) ज़रूर सेट करें, और `ADMIN_PASSWORD` 12+ अक्षर का रखें।
2. एडमिन से नया backup डाउनलोड करें।
3. पहले Deploy Preview में देखें, फिर Production।
