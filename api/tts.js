// Vercel serverless endpoint: Google Cloud Text-to-Speech (Modern Standard Arabic).
// Set GOOGLE_TTS_API_KEY in Vercel Environment Variables. Never expose it to the browser.
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "الطريقة غير مدعومة" });
  }
  const apiKey = process.env.GOOGLE_TTS_API_KEY;
  if (!apiKey) return res.status(503).json({ error: "خدمة الصوت العربي لم تُفعّل بعد. يلزم إعداد مفتاح Google Cloud في إعدادات الخادم." });
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text) return res.status(400).json({ error: "النص فارغ" });
  if (Buffer.byteLength(text, "utf8") > 4500) return res.status(413).json({ error: "المقطع طويل جدًا؛ قسّم القصة إلى مقاطع أقصر" });
  const rate = Number(req.body?.rate);
  const speakingRate = Number.isFinite(rate) ? Math.min(1.1, Math.max(0.75, rate)) : 0.9;
  try {
    const upstream = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize?key=" + encodeURIComponent(apiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: "ar-XA", name: "ar-XA-Standard-D" },
        audioConfig: { audioEncoding: "MP3", speakingRate }
      })
    });
    const payload = await upstream.json();
    if (!upstream.ok || !payload.audioContent) {
      console.error("Google TTS error:", upstream.status, payload.error?.message || "No audio returned");
      return res.status(502).json({ error: "تعذر إنشاء الصوت العربي الآن. حاول مرة أخرى لاحقًا." });
    }
    return res.status(200).json({ audioContent: payload.audioContent, language: "ar-XA", voice: "ar-XA-Standard-D" });
  } catch (error) {
    console.error("TTS request failed:", error.message);
    return res.status(502).json({ error: "تعذر الاتصال بخدمة الصوت العربي" });
  }
};
