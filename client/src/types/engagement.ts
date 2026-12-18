// نموذج «عملية المراجعة» — أول كيان في المنصة له حالة تعيش أسابيع.
//
// كل ما سبقه كان قراءة فوق بيانات ثابتة. هذا **مستند** يتراكم عبر مراحل:
// فهم العملية ← النطاق ← برنامج المراجعة ← قائمة المتطلبات، وبين كل مرحلتين
// بوابة اعتماد بشرية. ولذلك تُحفظ كل مرحلة على حدة وتُستأنف وتُعاد وحدها.
import type { AuditType } from "./audit";
import type { Framework } from "../data/controlCatalog";

export type EngagementStage = "setup" | "process" | "scope" | "rcm" | "ready" | "report";

export const STAGE_ORDER: EngagementStage[] = [
  "setup",
  "process",
  "scope",
  "rcm",
  "ready",
  "report",
];

export const STAGE_LABEL: Record<EngagementStage, string> = {
  setup: "تحديد العملية",
  process: "فهم العملية",
  scope: "تحديد النطاق",
  rcm: "برنامج المراجعة",
  ready: "جاهزة للعمل الميداني",
  report: "صدر التقرير",
};

/** خطوة في العملية محلّ المراجعة — تُشتقّ منها المخاطر فتصير قابلة للدفاع عنها */
export interface ProcessStep {
  id: string;
  name: string;
  description: string;
  owner: string;
  systems: string;
}

export interface ProcessUnderstanding {
  narrative: string;
  steps: ProcessStep[];
  keySystems: string[];
}

export interface ScopeItem {
  id: string;
  title: string;
  rationale: string;
  /** مشتقّ من خطوة العملية — أساس التتبّع */
  processStepId: string;
}

export interface AuditScope {
  items: ScopeItem[];
  exclusions: string[];
  periodFrom: string;
  periodTo: string;
  objectives: string[];
}

export type ControlType = "وقائي" | "كاشف" | "تصحيحي";
export type ControlNature = "يدوي" | "آلي" | "يدوي وآلي";
export type TestMethod = "استفسار" | "ملاحظة" | "فحص" | "إعادة أداء";
export type TestResult = "فعّال" | "فعّال جزئياً" | "غير فعّال" | "لم يُختبر";

export const CONTROL_TYPES: ControlType[] = ["وقائي", "كاشف", "تصحيحي"];
export const CONTROL_NATURES: ControlNature[] = ["يدوي", "آلي", "يدوي وآلي"];
export const TEST_METHODS: TestMethod[] = ["استفسار", "ملاحظة", "فحص", "إعادة أداء"];

/** صف في مصفوفة المخاطر والضوابط */
export interface RcmRow {
  /** مرجع ورقة العمل، مثل ITGC-01 — به يُنظَّم ملف المراجعة */
  wpRef: string;
  processStepId: string;
  scopeItemId: string;
  riskDescription: string;
  controlObjective: string;
  existingControl: string;
  controlType: ControlType;
  controlNature: ControlNature;
  frequency: string;
  /** معرّفات من كتالوج الضوابط — لا يكتبها النموذج بل يختارها */
  frameworkRefs: string[];
  /** 1..5 */
  impact: number;
  likelihood: number;
  /** الأثر × الاحتمالية قبل الضوابط */
  inherentRisk: number;
  /** بعد اعتبار الضابط القائم */
  residualRisk: "عالي" | "متوسط" | "منخفض";
  testMethod: TestMethod;
  sampleBasis: string;
  testSteps: string;
  /** الدفعة (ب): الأدلة ونتيجة الاختبار */
  testResult: TestResult;
  evidenceNote: string;
  /** معرّفات الأدلة المرتبطة بهذا الصف */
  evidenceIds: string[];
}

/** بند في قائمة المتطلبات الأولية المُرسَلة للإدارة المعنية */
export interface PbcItem {
  ref: string;
  title: string;
  description: string;
  /** مراجع أوراق العمل التي يخدمها هذا البند */
  relatedWpRefs: string[];
  format: string;
}

/** بيانات وصفية لدليل — الملف نفسه في IndexedDB */
export interface EvidenceFile {
  id: string;
  name: string;
  size: number;
  mediaType: string;
  uploadedISO: string;
  /** بند المتطلبات الذي جاء الدليل رداً عليه، إن حُدّد */
  pbcRef: string;
}

/** ملاحظة مراجعة بعناصرها الخمسة */
export interface Observation {
  id: string;
  /** ورقة العمل التي نشأت منها — أساس التتبّع من الملاحظة إلى المخاطرة */
  wpRef: string;
  title: string;
  condition: string;
  criteria: string;
  cause: string;
  effect: string;
  recommendation: string;
  /** مشتقّة من المخاطر المتبقية في صف الـ RCM لا مخترَعة */
  severity: "عالي" | "متوسط" | "منخفض";
  createdISO: string;
}

/** نتيجة اختبار ضابط كما أعادها الوكيل */
export interface ControlTestResult {
  wpRef: string;
  evidenceId: string;
  verdict: TestResult;
  confidence: number;
  evidenceSummary: string;
  stepsPerformed: string[];
  exceptions: string[];
  coverageGaps: string[];
  testedISO: string;
}

/**
 * تقرير المراجعة. الملاحظات تُعرض من `observations` حتمياً، وما يُولّده الوكيل
 * هنا هو **النثر وحده**: الملخص التنفيذي ورأي المراجعة — نفس الفصل المطبّق في
 * المراسلات، فلا رقم في التقرير إلا من بيانات المنصة.
 */
export interface AuditReport {
  generatedISO: string;
  executiveSummary: string;
  overallConclusion: string;
  /** هل دُفعت الملاحظات إلى سجل المتابعة؟ يمنع التكرار */
  pushedToFollowUpISO: string | null;
}

export interface Engagement {
  id: string;
  createdISO: string;
  updatedISO: string;
  stage: EngagementStage;

  // تحديد العملية
  auditType: AuditType;
  operationName: string;
  operationYear: number;
  department: string;
  owner: string;
  frameworks: Framework[];
  /** وصف العملية وأنشطتها كما يكتبه المراجع */
  description: string;

  process: ProcessUnderstanding | null;
  scope: AuditScope | null;
  rcm: RcmRow[];
  pbc: PbcItem[];
  evidence: EvidenceFile[];
  testResults: ControlTestResult[];
  observations: Observation[];
  report: AuditReport | null;
}

export const ENGAGEMENTS_VERSION = 1;

export interface EngagementsSnapshot {
  version: number;
  engagements: Engagement[];
  currentId: string | null;
}

export const EMPTY_ENGAGEMENTS: EngagementsSnapshot = {
  version: ENGAGEMENTS_VERSION,
  engagements: [],
  currentId: null,
};

/**
 * شدّة الملاحظة تُشتقّ من المخاطر المتبقية في صف الـ RCM.
 * لو تُركت للنموذج لاختُلفت شدّتان لملاحظتين متشابهتين، ولانقطع التتبّع بين
 * المصفوفة والتقرير.
 */
export function severityFromResidual(residual: RcmRow["residualRisk"]): Observation["severity"] {
  return residual;
}

/**
 * المخاطر المتبقية من الأثر والاحتمالية ووجود ضابط — حتمية لا رأي.
 *
 * معامل التخفيض 0.8 لا 0.6: في مرحلة بناء البرنامج يكون الضابط **مُدّعى لا
 * مُختبَراً**، فلا يجوز أن تهبط مخاطرة أثرها 4 واحتماليتها 3 إلى «منخفض»
 * لمجرد أن الإدارة تقول إن لديها ضابطاً. التخفيض الحقيقي يأتي بعد الاختبار.
 */
export function residualFrom(inherent: number, hasControl: boolean): RcmRow["residualRisk"] {
  const score = hasControl ? inherent * 0.8 : inherent;
  if (score >= 15) return "عالي";
  if (score >= 8) return "متوسط";
  return "منخفض";
}
