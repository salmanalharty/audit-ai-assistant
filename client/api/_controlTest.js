// نواة اختبار فاعلية الضابط — تختلف عن فحص أدلة الإغلاق.
//
// هناك: هل يُثبت الدليل تنفيذ إجراء تصحيحي؟
// هنا : هل يُثبت الدليل أن **الضابط يعمل** وفق خطوات الاختبار المحدّدة؟
// والفرق جوهري: الناتج هنا قد يكون **ملاحظة مراجعة** بعناصرها الخمسة، لا حكماً
// على ملف.
//
// القاعدة الحاكمة: الصف بلا دليل = «لم يُختبر» لا «فعّال». الافتراضي الذي
// يمرّ بصمت أخطر من الذي يفشل بصوت.

// 5000 لا 3000: الصف كثير الاستثناءات يحتاج مساحة للاستثناءات **وللملاحظة
// بعناصرها الخمسة** معاً، وقد انقطع الرد عند 3000 فجاء الحكم بلا ملاحظة.
export const CONTROL_TEST_MAX_TOKENS = 8000;
export const MAX_EVIDENCE_BYTES = 3_000_000;

export const ALLOWED_MEDIA_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
];

export const CONTROL_TEST_SYSTEM = `أنت مراجع داخلي أقدم تنفّذ **اختبار فاعلية ضابط رقابي** وفق برنامج مراجعة معتمد.

مهمتك: تنفيذ خطوات الاختبار المحدّدة على الدليل المرفق، والحكم على فاعلية الضابط.

منهجك:
1. اقرأ هدف الرقابة ووصف الضابط القائم وخطوات الاختبار وأساس العينة.
2. افحص الدليل: هل ينفّذ ما تطلبه خطوات الاختبار؟ وهل يغطي الفترة والنطاق والعينة المطلوبة؟
3. ارصد الاستثناءات بالعدد: كم حالة خالفت الضابط من إجمالي ما فُحص.

معايير الحكم:
- **فعّال**: الدليل يُثبت تشغيل الضابط طوال الفترة على كامل النطاق، بلا استثناءات جوهرية.
- **فعّال جزئياً**: الضابط قائم ويعمل، لكن بنطاق ناقص أو باستثناءات محدودة أو بتوثيق غير مكتمل.
- **غير فعّال**: الضابط غير قائم، أو قائم ولا يعمل، أو استثناءاته جوهرية.

قواعد صارمة:
- لا تفترض ما لا يُظهره الدليل. غياب التاريخ أو التوقيع أو النطاق استثناءٌ يُذكر لا تفصيل يُتجاوز.
- إن كان الدليل لا صلة له بالضابط فالحكم «غير فعّال» مع بيان أن الدليل غير ذي صلة.
- التحفّظ موقف صحيح: عند الشك لا ترفع الحكم إلى «فعّال».
- أجب بالعربية الفصحى المهنية وبإيجاز.

**عند الحكم بـ «غير فعّال» أو «فعّال جزئياً» يلزمك صياغة ملاحظة مراجعة بعناصرها الخمسة:**
- الحالة (Condition): ما وجدته فعلاً، بالأرقام.
- المعيار (Criteria): ما كان يجب أن يكون — من السياسة أو الضابط المرجعي.
- السبب (Cause): لماذا حدث الفارق.
- الأثر (Effect): ما المخاطرة المترتبة.
- التوصية (Recommendation): إجراء محدّد قابل للتنفيذ والقياس.

**ترتيب الكتابة إلزامي:** اكتب الحكم ثم خلاصة الدليل ثم **الملاحظة كاملةً** قبل أن تكتب خطوات الاختبار أو الاستثناءات أو الفجوات. الملاحظة هي أهم مخرَج في الاختبار، فلا تؤجّلها إلى آخر الرد.
**اجعل كل خطوة في stepsPerformed سطراً واحداً موجزاً** (الخطوة ثم موضعها في الدليل ثم نتيجتها)، ولا تَسرد محتوى الدليل داخلها.`;

export const CONTROL_TEST_TOOL = {
  name: "record_control_test",
  description: "تسجيل نتيجة اختبار فاعلية الضابط، ومعها ملاحظة المراجعة إن وُجدت.",
  input_schema: {
    type: "object",
    properties: {
      verdict: {
        type: "string",
        enum: ["فعّال", "فعّال جزئياً", "غير فعّال"],
        description: "الحكم على فاعلية الضابط",
      },
      confidence: { type: "number", description: "درجة الثقة من 0 إلى 1" },
      evidenceSummary: {
        type: "string",
        description: "ما يُظهره الدليل فعلاً في جملة أو جملتين",
      },
      observation: {
        type: "object",
        description: "ملاحظة المراجعة — مطلوبة عند «غير فعّال» أو «فعّال جزئياً»، واتركها فارغة عند «فعّال»",
        properties: {
          title: { type: "string", description: "عنوان الملاحظة موجزاً ودالاً" },
          condition: { type: "string", description: "الحالة: ما وُجد فعلاً بالأرقام" },
          criteria: { type: "string", description: "المعيار: ما كان يجب أن يكون" },
          cause: { type: "string", description: "السبب" },
          effect: { type: "string", description: "الأثر والمخاطرة المترتبة" },
          recommendation: { type: "string", description: "التوصية: إجراء محدّد وقابل للقياس" },
        },
      },
      stepsPerformed: {
        type: "array",
        items: { type: "string" },
        description: "خطوات الاختبار التي أمكن تنفيذها — سطر موجز واحد لكل خطوة",
      },
      exceptions: {
        type: "array",
        items: { type: "string" },
        description: "الاستثناءات المرصودة بالعدد إن أمكن",
      },
      coverageGaps: {
        type: "array",
        items: { type: "string" },
        description: "ما لم يغطّه الدليل: فترة، نطاق، عينة، أنظمة",
      },
    },
    required: ["verdict", "evidenceSummary"],
  },
};

/**
 * أداة الملاحظة وحدها. في الأداة الكبرى يكون حقل observation اختيارياً — ولا بديل
 * عن ذلك، إذ لا ملاحظة عند الحكم بـ«فعّال». وقد لوحظ أن النموذج يُسقط الحقل أحياناً
 * مع حكم سلبي، فتخرج نتيجة اختبار بلا ملاحظة. هذه الأداة تُستدعى في تلك الحالة
 * وحدها، وكل عناصرها إلزامية فلا يمكن للنموذج إسقاطها.
 */
const OBSERVATION_TOOL = {
  name: "record_observation",
  description: "صياغة ملاحظة المراجعة بعناصرها الخمسة لحكم سلبي صدر سابقاً.",
  input_schema: {
    type: "object",
    properties: {
      title: { type: "string", description: "عنوان الملاحظة موجزاً ودالاً" },
      condition: { type: "string", description: "الحالة: ما وُجد فعلاً بالأرقام" },
      criteria: { type: "string", description: "المعيار: ما كان يجب أن يكون" },
      cause: { type: "string", description: "السبب" },
      effect: { type: "string", description: "الأثر والمخاطرة المترتبة" },
      recommendation: { type: "string", description: "التوصية: إجراء محدّد وقابل للقياس" },
    },
    required: ["title", "condition", "criteria", "cause", "effect", "recommendation"],
  },
};

function fileBlock(mediaType, data) {
  if (mediaType === "application/pdf") {
    return { type: "document", source: { type: "base64", media_type: mediaType, data } };
  }
  return { type: "image", source: { type: "base64", media_type: mediaType, data } };
}

function str(v) {
  return String(v ?? "").trim();
}

function list(v) {
  return Array.isArray(v) ? v.map(str).filter(Boolean) : [];
}

/**
 * تنفيذ اختبار ضابط واحد على دليل واحد.
 * @param {object} row وصف صف الـ RCM: {wpRef, riskDescription, controlObjective, existingControl, controlType, controlNature, frequency, testMethod, sampleBasis, testSteps, frameworkRefs, period}
 */
export async function runControlTest(client, model, fileBase64, mediaType, row) {
  const brief = [
    `مرجع ورقة العمل: ${str(row.wpRef) || "—"}`,
    `فترة المراجعة: ${str(row.period) || "—"}`,
    "",
    `المخاطرة: ${str(row.riskDescription) || "—"}`,
    `هدف الرقابة: ${str(row.controlObjective) || "—"}`,
    `الضابط القائم (كما تدّعي الإدارة): ${str(row.existingControl) || "—"}`,
    `نوع الضابط: ${str(row.controlType)} · طبيعته: ${str(row.controlNature)} · تكراره: ${str(
      row.frequency
    )}`,
    `الضوابط المرجعية: ${list(row.frameworkRefs).join("، ") || "—"}`,
    "",
    `أسلوب الاختبار: ${str(row.testMethod) || "—"}`,
    `أساس العينة: ${str(row.sampleBasis) || "—"}`,
    "",
    "خطوات الاختبار المطلوب تنفيذها:",
    str(row.testSteps) || "—",
  ].join("\n");

  const response = await client.messages.create({
    model,
    max_tokens: CONTROL_TEST_MAX_TOKENS,
    system: CONTROL_TEST_SYSTEM,
    tools: [CONTROL_TEST_TOOL],
    tool_choice: { type: "tool", name: CONTROL_TEST_TOOL.name },
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: brief },
          fileBlock(mediaType, fileBase64),
          {
            type: "text",
            text: "نفّذ خطوات الاختبار أعلاه على الدليل المرفق وسجّل النتيجة عبر الأداة.",
          },
        ],
      },
    ],
  });

  const toolUse = response.content.find(
    (b) => b.type === "tool_use" && b.name === CONTROL_TEST_TOOL.name
  );
  if (!toolUse) {
    throw new Error("لم يُعِد النموذج نتيجة منظّمة. أعد المحاولة أو جرّب دليلاً أوضح.");
  }

  const input = toolUse.input || {};
  const verdict = ["فعّال", "فعّال جزئياً", "غير فعّال"].includes(str(input.verdict))
    ? str(input.verdict)
    : "غير فعّال";

  let obs = input.observation || {};
  let hasObservation =
    verdict !== "فعّال" && (str(obs.title) || str(obs.condition) || str(obs.recommendation));

  // تمريرة الإصلاح: حكم سلبي بلا ملاحظة هو رد ناقص لا نتيجة سليمة. لا نمرّره
  // ولا نرفع خطأً في وجه المستخدم — بل نطلب الملاحظة وحدها بأداة إلزامية.
  // الحكم والاستثناءات تبقى كما صدرت في التمريرة الأولى؛ هذه الدعوة تصيغ ولا تحكم.
  let repaired = false;
  const usage = { ...response.usage };
  if (verdict !== "فعّال" && !hasObservation) {
    const fix = await client.messages.create({
      model,
      max_tokens: 2000,
      system: CONTROL_TEST_SYSTEM,
      tools: [OBSERVATION_TOOL],
      tool_choice: { type: "tool", name: OBSERVATION_TOOL.name },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: brief },
            fileBlock(mediaType, fileBase64),
            {
              type: "text",
              text: [
                "نفّذتَ اختبار هذا الضابط على الدليل المرفق وخرجت بالنتيجة التالية:",
                "",
                `الحكم: ${verdict}`,
                `خلاصة الدليل: ${str(input.evidenceSummary) || "—"}`,
                `الاستثناءات المرصودة: ${list(input.exceptions).join(" · ") || "—"}`,
                `فجوات التغطية: ${list(input.coverageGaps).join(" · ") || "—"}`,
                "",
                "لم تُصَغ الملاحظة. صُغها الآن بعناصرها الخمسة مستنداً إلى الدليل المرفق",
                "وإلى النتيجة أعلاه. لا تُغيّر الحكم ولا تُضف استثناءات جديدة،",
                "ولا تذكر رقماً لا أصل له في الدليل.",
              ].join("\n"),
            },
          ],
        },
      ],
    });
    const fixUse = fix.content.find(
      (b) => b.type === "tool_use" && b.name === OBSERVATION_TOOL.name
    );
    if (fixUse && str((fixUse.input || {}).condition)) {
      obs = fixUse.input;
      hasObservation = true;
      repaired = true;
    }
    usage.input_tokens = (usage.input_tokens || 0) + (fix.usage?.input_tokens || 0);
    usage.output_tokens = (usage.output_tokens || 0) + (fix.usage?.output_tokens || 0);
  }

  const confidence = Number(input.confidence);
  return {
    verdict,
    confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0.5,
    evidenceSummary: str(input.evidenceSummary),
    stepsPerformed: list(input.stepsPerformed),
    exceptions: list(input.exceptions),
    coverageGaps: list(input.coverageGaps),
    observation: hasObservation
      ? {
          title: str(obs.title),
          condition: str(obs.condition),
          criteria: str(obs.criteria),
          cause: str(obs.cause),
          effect: str(obs.effect),
          recommendation: str(obs.recommendation),
        }
      : null,
    observationRepaired: repaired,
    model: response.model,
    usage,
  };
}

export function validateControlTestRequest(body) {
  const data = body?.fileBase64;
  if (typeof data !== "string" || data.length < 100) {
    return "لم يصل دليل صالح. أرفق الدليل بصيغة PDF أو صورة.";
  }
  if (!ALLOWED_MEDIA_TYPES.includes(body?.mediaType)) {
    return "صيغة الملف غير مدعومة. المسموح: PDF أو صورة (PNG/JPEG/WEBP/GIF).";
  }
  if ((data.length * 3) / 4 > MAX_EVIDENCE_BYTES) {
    return `حجم الدليل يتجاوز الحد المسموح (${Math.round(MAX_EVIDENCE_BYTES / 1e6)} ميغابايت).`;
  }
  if (!body?.row || typeof body.row !== "object") {
    return "بيانات صف برنامج المراجعة غير مكتملة.";
  }
  return null;
}
