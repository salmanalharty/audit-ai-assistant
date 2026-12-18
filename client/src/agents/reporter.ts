// وكيل إصدار التقرير — يكتب النثر وحده.
//
// الملاحظات وأعدادها وشدّاتها ونتائج الاختبارات كلها من بيانات المنصة، ويُعرض
// جدولها حتمياً. ما يُنتجه الوكيل هنا هو **الملخص التنفيذي ورأي المراجعة**
// فقط — نفس الفصل الذي طبّقناه في المراسلات، فلا يستطيع اختلاق رقم في تقرير
// يُرفع إلى لجنة المراجعة.
import type { Engagement } from "../types/engagement";
import type { ToolKit, ToolSpec } from "../services/agentLoop";

export interface ReportProse {
  executiveSummary: string;
  overallConclusion: string;
}

const SPECS: ToolSpec[] = [
  {
    name: "submit_report_prose",
    description:
      "سلّم نثر التقرير: الملخص التنفيذي ورأي المراجعة. استدعها مرة واحدة ثم توقّف.",
    input_schema: {
      type: "object",
      properties: {
        executiveSummary: {
          type: "string",
          description:
            "ملخص تنفيذي من فقرتين إلى ثلاث: ما شملته المراجعة، أبرز ما انتهت إليه، وأين تتركّز المخاطر",
        },
        overallConclusion: {
          type: "string",
          description:
            "رأي المراجعة في فقرة: تقييم عام لبيئة الرقابة في النطاق المُراجَع، وما يتطلّب عناية الإدارة أولاً",
        },
      },
      required: ["executiveSummary", "overallConclusion"],
    },
  },
];

export function buildReporterKit(onProse: (p: ReportProse) => void): ToolKit {
  return {
    specs: SPECS,
    describe: () => "صياغة نثر التقرير",
    runners: {
      submit_report_prose: (input) => {
        onProse({
          executiveSummary: String(input.executiveSummary ?? "").trim(),
          overallConclusion: String(input.overallConclusion ?? "").trim(),
        });
        return { استُلم: true, ملاحظة: "توقّف الآن ولا تكتب شيئاً إضافياً." };
      },
    },
  };
}

/** إحصاءات حتمية تُحقَن في التعليمات — الوكيل لا يحسبها */
export function reportFacts(e: Engagement) {
  const tested = e.rcm.filter((r) => r.testResult !== "لم يُختبر");
  const byResult = {
    "فعّال": e.rcm.filter((r) => r.testResult === "فعّال").length,
    "فعّال جزئياً": e.rcm.filter((r) => r.testResult === "فعّال جزئياً").length,
    "غير فعّال": e.rcm.filter((r) => r.testResult === "غير فعّال").length,
    "لم يُختبر": e.rcm.filter((r) => r.testResult === "لم يُختبر").length,
  };
  const bySeverity = {
    عالي: e.observations.filter((o) => o.severity === "عالي").length,
    متوسط: e.observations.filter((o) => o.severity === "متوسط").length,
    منخفض: e.observations.filter((o) => o.severity === "منخفض").length,
  };
  return { testedCount: tested.length, total: e.rcm.length, byResult, bySeverity };
}

export function reporterSystem(e: Engagement): string {
  const f = reportFacts(e);
  const obs = e.observations
    .map(
      (o, i) =>
        `${i + 1}. [${o.severity}] ${o.title} — الأثر: ${o.effect.slice(0, 160)}`
    )
    .join("\n");

  return `أنت مدير المراجعة الداخلية، تكتب **نثر تقرير المراجعة** الذي يُرفع إلى لجنة المراجعة.

بيانات العملية:
- العملية: «${e.operationName}» (${e.operationYear})
- نوع المراجعة: ${e.auditType} · الإدارة تحت المراجعة: ${e.department}
- فترة المراجعة: ${e.scope?.periodFrom ?? "—"} — ${e.scope?.periodTo ?? "—"}
- أهداف المراجعة:
${(e.scope?.objectives ?? []).map((o) => `  • ${o}`).join("\n") || "  —"}

نتائج العمل الميداني (أرقام نهائية، لا تُعدّلها ولا تُضف إليها):
- إجمالي أوراق العمل: ${f.total} · المُختبَر منها: ${f.testedCount}
- فعّال: ${f.byResult["فعّال"]} · فعّال جزئياً: ${f.byResult["فعّال جزئياً"]} · غير فعّال: ${f.byResult["غير فعّال"]} · لم يُختبر: ${f.byResult["لم يُختبر"]}
- الملاحظات: ${e.observations.length} (عالي ${f.bySeverity["عالي"]} · متوسط ${f.bySeverity["متوسط"]} · منخفض ${f.bySeverity["منخفض"]})

الملاحظات:
${obs || "— لا ملاحظات —"}

مهمتك: اكتب الملخص التنفيذي ورأي المراجعة، ثم استدعِ \`submit_report_prose\`.

قيود صارمة:
- **كل رقم تذكره يجب أن يكون من القائمة أعلاه حرفياً.** لا تحسب نسباً ولا تُقدّر أعداداً.
- لا تُعِد سرد الملاحظات واحدةً واحدة — جدولها يُعرض في التقرير، واكتفِ بالإشارة إلى أنماطها.
- إن بقيت أوراق عمل «لم يُختبر» فاذكر ذلك صراحةً بوصفه **قيداً على نطاق العمل** يحدّ من شمول الرأي. لا تتجاوزه بصمت.
- نبرة مهنية هادئة بلا تهويل ولا تهوين. لا تُوجّه لوماً لأشخاص.
- العربية الفصحى، وبلا عناوين Markdown — نصّ فقرات فقط.`;
}
