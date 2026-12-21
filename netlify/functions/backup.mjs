// रोज़ का अपने-आप backup: हर दिन (UTC 00:00 = सुबह 5:30 IST) पूरा backup studyzone-backups स्टोर में, आख़िरी 7 रखे जाते हैं।
// एडमिन → "ऑटो-backup" से डाउनलोड करें। (अपलोड की हुई PDF/टेस्ट फ़ाइलें इसमें नहीं आतीं।)
import { buildBackup, backupStore, BACKUP_RE, notify } from "./api.mjs";

export const config = { schedule: "@daily" };
const KEEP = 7;

export default async () => {
    try {
        const st = backupStore();
        const day = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
        await st.set("backup-" + day + ".json", JSON.stringify(await buildBackup()));
        const { blobs } = await st.list({ prefix: "backup-" });
        const old = blobs.map(b => b.key).filter(k => BACKUP_RE.test(k)).sort().reverse().slice(KEEP);
        for (const k of old) await st.delete(k);
        console.log("auto-backup ok", day, "removed", old.length);
    } catch (e) {
        console.error("auto-backup failed", e);
        await notify("⚠️ Study Zone का रोज़ का backup नहीं बन पाया। Netlify → Functions → backup का log देखें।");
    }
};
