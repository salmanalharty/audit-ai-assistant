// نقطة النهاية العامة للوكلاء — دورة واحدة في حلقة استخدام الأدوات.
//
// هذه أول نقطة في المشروع تسمح للنموذج بأن **يقرّر** ماذا يفعل بعد ذلك:
// يطلب أداة، نُنفّذها في المتصفح، نُعيد له النتيجة، فيقرّر الخطوة التالية.
// النقطة نفسها تخدم كل الوكلاء — ما يتغيّر هو تعريف الأدوات لا الخادم.
//
// لماذا تُنفَّذ الأدوات في المتصفح لا هنا؟ لأن بيانات الخطة والمتابعة مُحمّلة
// أصلاً في المتصفح، وأدوات الوكيل هي **الدوال الحتمية نفسها** التي تبني
// اللوحات — فلا يستطيع الوكيل إنتاج رقم تخالفه الواجهة، ولا تُكرَّر البيانات.
import Anthropic from "@anthropic-ai/sdk";

/** سقف احترازي على حجم الحوار — الحلقة تطول بطبيعتها */
const MAX_MESSAGES = 60;

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      error:
        "مفتاح Anthropic API غير مهيأ. أضِف ANTHROPIC_API_KEY في server/.env أو في إعدادات Vercel.",
    });
    return;
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }

  const { system, messages, tools, maxTokens } = body || {};
  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: "messages مطلوبة وغير صالحة." });
    return;
  }
  if (messages.length > MAX_MESSAGES) {
    res.status(400).json({ error: "تجاوز الحوار الحد المسموح من الخطوات." });
    return;
  }
  if (!Array.isArray(tools) || tools.length === 0) {
    res.status(400).json({ error: "tools مطلوبة — هذه نقطة وكيل لا محادثة عادية." });
    return;
  }

  try {
    const client = new Anthropic({ apiKey });
    const model = process.env.CLAUDE_MODEL || "claude-sonnet-4-6";

    // النظام وتعريفات الأدوات ثابتة طوال التحقيق الواحد → نُفعّل التخزين
    // المؤقت عليها، فلا تُحتسب كاملةً في كل دورة من دورات الحلقة.
    const response = await client.messages.create({
      model,
      max_tokens: Number.isInteger(maxTokens) ? maxTokens : 2048,
      system: system
        ? [{ type: "text", text: String(system), cache_control: { type: "ephemeral" } }]
        : undefined,
      tools,
      messages,
    });

    res.status(200).json({
      stopReason: response.stop_reason,
      content: response.content,
      usage: response.usage,
      model: response.model,
    });
  } catch (err) {
    const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
    res.status(status).json({
      error:
        err?.error?.error?.message ||
        err?.message ||
        "تعذّر الاتصال بخدمة Claude أثناء تشغيل الوكيل.",
    });
  }
}
