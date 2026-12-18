// اختبار فاعلية ضابط على دليل + بوابة ضبط جودة الملاحظة.
//
// بوابة الجودة (الوكيل رقم 6 في المقترح) حتمية لا نموذجية: اكتمال عناصر
// الملاحظة الخمسة فحصٌ منطقي لا رأي، وتنفيذه بقاعدة أسرع وأرخص وأكثر اتساقاً
// من تنفيذه بنموذج — ولا يختلف حكمه بين تشغيلتين.
import type { Observation, RcmRow, TestResult } from "../types/engagement";
import { fileToBase64 } from "./evidenceStore";

export interface ControlTestResponse {
  verdict: TestResult;
  confidence: number;
  evidenceSummary: string;
  stepsPerformed: string[];
  exceptions: string[];
  coverageGaps: string[];
  observation: Omit<Observation, "id" | "severity" | "createdISO" | "wpRef"> | null;
  /** صحّ إن أسقط النموذج الملاحظة في التمريرة الأولى فطُلبت منه بدعوة ثانية. */
  observationRepaired: boolean;
}

function str(v: unknown): string {
  return String(v ?? "").trim();
}

function list(v: unknown): string[] {
  return Array.isArray(v) ? v.map(str).filter(Boolean) : [];
}

const VERDICTS: TestResult[] = ["فعّال", "فعّال جزئياً", "غير فعّال"];

export async function testControl(
  file: File,
  row: RcmRow,
  period: string
): Promise<ControlTestResponse> {
  const fileBase64 = await fileToBase64(file);

  const res = await fetch("/api/control-test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fileBase64,
      mediaType: file.type,
      row: {
        wpRef: row.wpRef,
        period,
        riskDescription: row.riskDescription,
        controlObjective: row.controlObjective,
        existingControl: row.existingControl,
        controlType: row.controlType,
        controlNature: row.controlNature,
        frequency: row.frequency,
        testMethod: row.testMethod,
        sampleBasis: row.sampleBasis,
        testSteps: row.testSteps,
        frameworkRefs: row.frameworkRefs,
      },
    }),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(str(data.error) || "تعذّر تنفيذ اختبار الضابط.");

  const verdictRaw = str(data.verdict) as TestResult;
  const obs = (data.observation ?? null) as Record<string, unknown> | null;
  const confidence = Number(data.confidence);

  return {
    verdict: VERDICTS.includes(verdictRaw) ? verdictRaw : "غير فعّال",
    confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0.5,
    evidenceSummary: str(data.evidenceSummary),
    stepsPerformed: list(data.stepsPerformed),
    exceptions: list(data.exceptions),
    coverageGaps: list(data.coverageGaps),
    observation: obs
      ? {
          title: str(obs.title),
          condition: str(obs.condition),
          criteria: str(obs.criteria),
          cause: str(obs.cause),
          effect: str(obs.effect),
          recommendation: str(obs.recommendation),
        }
      : null,
    observationRepaired: data.observationRepaired === true,
  };
}

// ===== بوابة ضبط جودة الملاحظة =====

export interface QaIssue {
  element: string;
  detail: string;
}

const ELEMENTS: [keyof Observation, string, number][] = [
  ["title", "العنوان", 10],
  ["condition", "الحالة", 40],
  ["criteria", "المعيار", 25],
  ["cause", "السبب", 20],
  ["effect", "الأثر", 25],
  ["recommendation", "التوصية", 40],
];

/**
 * فحص اكتمال عناصر الملاحظة وفق منهج المراجعة الداخلية.
 * الملاحظة الناقصة عنصراً لا تصلح للتقرير: بلا معيار لا يُعرف وجه المخالفة،
 * وبلا أثر لا تُبرَّر الأولوية، وبلا توصية لا يُمكن إغلاقها.
 */
export function reviewObservation(
  obs: Pick<Observation, "title" | "condition" | "criteria" | "cause" | "effect" | "recommendation">
): QaIssue[] {
  const issues: QaIssue[] = [];

  for (const [key, label, minLen] of ELEMENTS) {
    const value = str((obs as Record<string, unknown>)[key]);
    if (!value) {
      issues.push({ element: label, detail: `عنصر «${label}» غائب تماماً.` });
    } else if (value.length < minLen) {
      issues.push({ element: label, detail: `عنصر «${label}» مقتضب جداً ولا يكفي للتقرير.` });
    }
  }

  // الحالة يجب أن تحمل رقماً — الملاحظة بلا كمّ لا تُقاس ولا يُتابَع إغلاقها
  if (str(obs.condition) && !/\d/.test(obs.condition)) {
    issues.push({
      element: "الحالة",
      detail: "الحالة بلا أي رقم. الملاحظة غير المكمّمة يصعب قياس إغلاقها.",
    });
  }

  return issues;
}
