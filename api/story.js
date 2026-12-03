const WINDOW_MS = 10 * 60 * 1000;
const LIMIT = 8;
const requests = globalThis.__hikayatiRequests || (globalThis.__hikayatiRequests = new Map());

function allowed(req) {
  const ip = String(req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
  const now = Date.now();
  const entry = requests.get(ip);
  if (!entry || now - entry.start > WINDOW_MS) {
    requests.set(ip, { start: now, count: 1 });
    return true;
  }
  if (entry.count >= LIMIT) return false;
  entry.count++;
  return true;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "هذه العملية تقبل طلبات POST فقط." });
  }
  if (!process.env.OPENAI_API_KEY) {
    return res.status(503).json({ error: "خدمة القصص غير مفعّلة بعد. أضف مفتاح OpenAI في إعدادات الاستضافة." });
  }
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin && host && new URL(origin).host !== host) {
    return res.status(403).json({ error: "الطلب غير مسموح من هذا الموقع." });
  }
  if (!String(req.headers["content-type"] || "").includes("application/json")) {
    return res.status(415).json({ error: "نوع الطلب غير مدعوم." });
  }
  if (!allowed(req)) {
    return res.status(429).json({ error: "وصلت إلى حد الطلبات المؤقت. حاول بعد قليل." });
  }

  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
  const heroes = ["أرنب صغير", "قطة فضولية", "دب لطيف", "رائدة فضاء صغيرة", "طفل شجاع"];
  const themes = ["الصداقة", "الشجاعة", "المشاركة", "الخيال", "اللطف"];
  const ages = ["3-5", "6-8", "9-12"];
  const hero = heroes.includes(body.hero) ? body.hero : heroes[0];
  const theme = themes.includes(body.theme) ? body.theme : themes[0];
  const age = ages.includes(body.age) ? body.age : "6-8";

  let textResponse;
  try {
    textResponse = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "Authorization": "Bearer " + process.env.OPENAI_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENAI_TEXT_MODEL || "gpt-6.2-astra",
      max_output_tokens: 1100,
      input: [
        { role: "system", content: "اكتب قصة أطفال عربية فصيحة ولطيفة، أصلية ومناسبة للعمر المحدد. اجعلها 180 إلى 260 كلمة، بنهاية مطمئنة ورسالة إيجابية واحدة. لا تذكر عنفًا أو خطرًا أو محتوى مخيفًا، ولا تطلب معلومات شخصية. استخدم كلمة NAME مكان اسم الطفل، وكلمة HERO مكان البطل كي يستبدلهما التطبيق محليًا. اكتب وصف الرسم باللغة الإنجليزية، صورة واحدة كرتونية دافئة، بلا كلمات أو حروف أو شعارات. أعد JSON فقط." },
        { role: "user", content: "العمر: " + age + ". البطل: " + hero + ". الموضوع: " + theme + ". أعد JSON فيه title و body و lesson و image_prompt." }
      ],
      text: {
        format: {
          type: "json_schema",
          name: "children_story",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              title: { type: "string" },
              body: { type: "string" },
              lesson: { type: "string" },
              image_prompt: { type: "string" }
            },
            required: ["title", "body", "lesson", "image_prompt"]
          }
        }
      }
    })
  });
  } catch (error) {
    return res.status(502).json({ error: "تعذر الاتصال بخدمة توليد القصة." });
  }

  if (!textResponse.ok) {
    return res.status(502).json({ error: "تعذر توليد القصة من خدمة الذكاء الاصطناعي." });
  }
  const textData = await textResponse.json();
  const output = textData.output_text || (textData.output || []).flatMap(item => item.content || []).filter(part => part.type === "output_text").map(part => part.text).join("");
  if (!output) return res.status(502).json({ error: "لم تصل قصة قابلة للعرض. حاول مرة أخرى." });

  let story;
  try { story = JSON.parse(output); }
  catch (error) { return res.status(502).json({ error: "وصلت قصة بتنسيق غير صالح. حاول مرة أخرى." }); }

  const title = String(story.title || "حكاية جديدة").replace(/[<>]/g, "").slice(0, 80);
  const storyBody = String(story.body || "").replace(/[<>]/g, "").slice(0, 3000);
  const lesson = String(story.lesson || "").replace(/[<>]/g, "").slice(0, 180);
  const imagePrompt = String(story.image_prompt || "").replace(/[<>]/g, "").slice(0, 500);
  if (!storyBody || !imagePrompt) return res.status(502).json({ error: "القصة أو الرسم غير مكتمل. حاول مرة أخرى." });

  let image = "";
  try {
    const imageResponse = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { "Authorization": "Bearer " + process.env.OPENAI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-flare",
        prompt: "Create one gentle, colorful, child-safe storybook illustration. " + imagePrompt + ". No text, letters, logos, or watermark.",
        size: "1024x1024",
        quality: "low",
        output_format: "webp",
        n: 1
      })
    });
    if (imageResponse.ok) {
      const imageData = await imageResponse.json();
      const encoded = imageData.data && imageData.data[0] && imageData.data[0].b64_json;
      if (encoded) image = "data:image/webp;base64," + encoded;
    }
  } catch (error) {
    image = "";
  }

  return res.status(200).json({ title, body: storyBody, lesson, image });
};

module.exports.config = { maxDuration: 60 };
