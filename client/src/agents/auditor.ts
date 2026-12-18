// «المراجع الذكي» — ثلاث مراحل، لكل مرحلة صندوق أدواتها.
//
// الفصل إلى مراحل مقصود: مرحلة واحدة طويلة تفشل كلها إن أخطأت في أولها، أما
// المراحل المنفصلة فتُعاد واحدة دون المساس بما اعتُمد قبلها. وبين كل مرحلتين
// بوابة اعتماد بشرية — فالوكيل يقترح والمراجع يعتمد.
import type { AuditDataByYear, AuditOperation } from "../types/audit";
import { YEARS } from "../types/audit";
import type { FollowUpObservation } from "../types/followup";
import type {
  AuditScope,
  Engagement,
  PbcItem,
  ProcessUnderstanding,
  RcmRow,
} from "../types/engagement";
import { CONTROL_NATURES, CONTROL_TYPES, TEST_METHODS, residualFrom } from "../types/engagement";
import type { ToolKit, ToolSpec } from "../services/agentLoop";
import { FRAMEWORK_LABEL, isKnownControl, searchControls } from "../data/controlCatalog";

// ===== المرحلة 1: فهم العملية =====

const PROCESS_SPECS: ToolSpec[] = [
  {
    name: "past_audits_of_same_operation",
    description:
      "عمليات المراجعة السابقة بالاسم نفسه عبر السنوات، بمدّتها وملاحظاتها ودرجة مخاطرها. تُعطيك صورة عمّا وجده المراجعون سابقاً في هذه العملية.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "past_observations_in_department",
    description:
      "ملاحظات المراجعة السابقة في الإدارة محلّ المراجعة: عنوانها ودرجة خطرها وهل أُغلقت. تكشف نقاط الضعف المتكررة في هذه الإدارة.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "submit_process",
    description:
      "سلّم فهم العملية: سرد موجز، وخطواتها الرئيسة، والأنظمة المستخدمة. استدعها مرة واحدة في النهاية.",
    input_schema: {
      type: "object",
      properties: {
        narrative: {
          type: "string",
          description: "سرد العملية في فقرتين: مدخلاتها، مسارها، مخرجاتها، والأطراف المشاركة",
        },
        steps: {
          type: "array",
          description: "من 4 إلى 8 خطوات رئيسة بالترتيب",
          items: {
            type: "object",
            properties: {
              name: { type: "string", description: "اسم الخطوة" },
              description: { type: "string", description: "ما يحدث فيها" },
              owner: { type: "string", description: "الجهة المنفّذة" },
              systems: { type: "string", description: "الأنظمة المستخدمة في الخطوة" },
            },
            required: ["name", "description", "owner"],
          },
        },
        keySystems: { type: "array", items: { type: "string" } },
      },
      required: ["narrative", "steps"],
    },
  },
];

// ===== المرحلة 2: تحديد النطاق =====

const SCOPE_SPECS: ToolSpec[] = [
  {
    name: "approved_process",
    description: "فهم العملية المعتمد من المراجع: السرد والخطوات والأنظمة. ابدأ به.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "past_observations_in_department",
    description:
      "ملاحظات سابقة في الإدارة — المجالات التي سبق أن ظهرت فيها ملاحظات تستحق دخول النطاق.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "submit_scope",
    description: "سلّم النطاق المقترح. استدعها مرة واحدة في النهاية.",
    input_schema: {
      type: "object",
      properties: {
        objectives: {
          type: "array",
          description: "من 2 إلى 4 أهداف للمراجعة",
          items: { type: "string" },
        },
        items: {
          type: "array",
          description: "من 4 إلى 8 مجالات داخل النطاق، كل مجال مربوط بخطوة من خطوات العملية",
          items: {
            type: "object",
            properties: {
              title: { type: "string", description: "عنوان المجال" },
              rationale: { type: "string", description: "لماذا يدخل النطاق — مبرر قائم على المخاطر" },
              processStepId: {
                type: "string",
                description: "معرّف خطوة العملية التي اشتُقّ منها، كما ورد في approved_process",
              },
            },
            required: ["title", "rationale", "processStepId"],
          },
        },
        exclusions: {
          type: "array",
          description: "ما يُستثنى صراحةً من النطاق ولماذا",
          items: { type: "string" },
        },
        periodFrom: { type: "string", description: "بداية الفترة، مثل 01/01/2026" },
        periodTo: { type: "string", description: "نهاية الفترة" },
      },
      required: ["objectives", "items", "periodFrom", "periodTo"],
    },
  },
];

// ===== المرحلة 3: برنامج المراجعة (RCM) =====

const RCM_ROW_SCHEMA = {
  type: "object",
  properties: {
    wpRef: { type: "string", description: "مرجع ورقة العمل، مثل ITGC-01 — فريد ومتسلسل" },
    scopeItemId: { type: "string", description: "معرّف مجال النطاق الذي ينتمي إليه الصف" },
    processStepId: { type: "string", description: "معرّف خطوة العملية" },
    riskDescription: { type: "string", description: "وصف المخاطرة: ماذا قد يحدث وما أثره" },
    controlObjective: { type: "string", description: "هدف الرقابة — ما الذي نريد ضمانه" },
    existingControl: { type: "string", description: "الضابط القائم كما تدّعي الإدارة وجوده" },
    controlType: { type: "string", enum: CONTROL_TYPES },
    controlNature: { type: "string", enum: CONTROL_NATURES },
    frequency: { type: "string", description: "تكرار تطبيق الضابط: مستمر، يومي، شهري، سنوي…" },
    frameworkRefs: {
      type: "array",
      description:
        "معرّفات ضوابط **من نتائج search_controls حرفياً**. ممنوع كتابة معرّف لم يُعِده البحث.",
      items: { type: "string" },
    },
    impact: { type: "integer", description: "الأثر من 1 إلى 5" },
    likelihood: { type: "integer", description: "الاحتمالية من 1 إلى 5" },
    testMethod: { type: "string", enum: TEST_METHODS },
    sampleBasis: { type: "string", description: "حجم العينة ومنهج اختيارها، أو «المجتمع كاملاً»" },
    testSteps: { type: "string", description: "خطوات الاختبار مرقّمة وقابلة للتنفيذ" },
  },
  required: [
    "wpRef",
    "scopeItemId",
    "riskDescription",
    "controlObjective",
    "existingControl",
    "controlType",
    "controlNature",
    "frequency",
    "frameworkRefs",
    "impact",
    "likelihood",
    "testMethod",
    "sampleBasis",
    "testSteps",
  ],
};

const RCM_SPECS: ToolSpec[] = [
  {
    name: "approved_scope",
    description: "النطاق المعتمد وأهدافه ومجالاته وخطوات العملية المرتبطة. ابدأ به.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "search_controls",
    description:
      "ابحث في كتالوج الضوابط المرجعية المعتمدة. **هذا مصدرك الوحيد لمعرّفات الضوابط** — لا تكتب معرّفاً من ذاكرتك أبداً، فالمعرّف غير الموجود في الكتالوج يُرفض في الفحص.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "كلمات موضوع الضابط، مثل «صلاحيات الوصول»" },
      },
      required: ["query"],
    },
  },
  {
    name: "validate_rcm",
    description:
      "افحص مسودة البرنامج: وجود معرّفات الضوابط في الكتالوج، تفرّد مراجع أوراق العمل، صحة الأثر والاحتمالية، ربط كل صف بمجال نطاق، وتغطية كل مجالات النطاق. **استدعها بعد كل مسودة** وصحّح ما تعيده ثم افحص مجدداً.",
    input_schema: {
      type: "object",
      properties: { rows: { type: "array", items: RCM_ROW_SCHEMA } },
      required: ["rows"],
    },
  },
  {
    name: "submit_rcm",
    description:
      "سلّم البرنامج بعد اجتيازه الفحص، مع قائمة المتطلبات الأولية. **لا تُعِد إرسال الصفوف** — النظام يأخذها من آخر مسودة فحصتها.",
    input_schema: {
      type: "object",
      properties: {
        pbc: {
          type: "array",
          description: "قائمة المتطلبات الأولية المُرسَلة للإدارة لجمع الأدلة",
          items: {
            type: "object",
            properties: {
              ref: { type: "string", description: "مرجع البند، مثل PBC-01" },
              title: { type: "string", description: "المستند أو البيان المطلوب" },
              description: { type: "string", description: "تفصيل ما هو مطلوب بدقة" },
              relatedWpRefs: {
                type: "array",
                description: "مراجع أوراق العمل التي يخدمها البند",
                items: { type: "string" },
              },
              format: { type: "string", description: "الصيغة المطلوبة: تصدير نظام، سياسة موقّعة…" },
            },
            required: ["ref", "title", "description", "relatedWpRefs"],
          },
        },
      },
      required: ["pbc"],
    },
  },
];

// ===== أدوات مشتركة على بيانات المنصة =====

function sameOperations(data: AuditDataByYear, name: string): AuditOperation[] {
  return YEARS.flatMap((y) => (data[y] || []).filter((o) => o.name === name));
}

function deptObservations(obs: FollowUpObservation[], department: string) {
  return obs
    .filter((o) => o.department === department)
    .slice(0, 25)
    .map((o) => ({
      المعرّف: o.obsId,
      السنة: o.year,
      العنوان: o.title,
      الخطر: o.riskLevel,
      الحالة: o.status,
    }));
}

function stepId(i: number): string {
  return `STEP-${String(i + 1).padStart(2, "0")}`;
}

function scopeId(i: number): string {
  return `SCOPE-${String(i + 1).padStart(2, "0")}`;
}

function asString(v: unknown): string {
  return String(v ?? "").trim();
}

function asList(v: unknown): string[] {
  return Array.isArray(v) ? v.map(asString).filter(Boolean) : [];
}

// ===== بناء صناديق الأدوات =====

export function buildProcessKit(
  engagement: Engagement,
  data: AuditDataByYear,
  observations: FollowUpObservation[],
  onResult: (p: ProcessUnderstanding) => void
): ToolKit {
  return {
    specs: PROCESS_SPECS,
    describe: (name) =>
      ({
        past_audits_of_same_operation: "مراجعات سابقة للعملية نفسها",
        past_observations_in_department: "ملاحظات سابقة في الإدارة",
        submit_process: "تسليم فهم العملية",
      })[name] ?? name,
    runners: {
      past_audits_of_same_operation: () =>
        sameOperations(data, engagement.operationName).map((o) => ({
          السنة: o.year,
          الحالة: o.status,
          درجة_المخاطر: o.riskScore,
          المدة_المخططة: o.plannedDuration,
          عدد_الملاحظات: o.findings,
          ملاحظات_حرجة: o.criticalFindings,
          تعليقات: o.comments,
        })),

      past_observations_in_department: () => deptObservations(observations, engagement.department),

      submit_process: (input) => {
        const rawSteps = Array.isArray(input.steps) ? input.steps : [];
        const steps = rawSteps.map((s, i) => {
          const o = (s ?? {}) as Record<string, unknown>;
          return {
            id: stepId(i),
            name: asString(o.name),
            description: asString(o.description),
            owner: asString(o.owner),
            systems: asString(o.systems),
          };
        });
        onResult({
          narrative: asString(input.narrative),
          steps,
          keySystems: asList(input.keySystems),
        });
        return {
          استُلم: true,
          عدد_الخطوات: steps.length,
          معرّفات_الخطوات: steps.map((s) => s.id),
          ملاحظة: "اكتب الآن سطرين ختاميين فقط ولا تستدعِ أدوات أخرى.",
        };
      },
    },
  };
}

export function buildScopeKit(
  engagement: Engagement,
  observations: FollowUpObservation[],
  onResult: (s: AuditScope) => void
): ToolKit {
  return {
    specs: SCOPE_SPECS,
    describe: (name) =>
      ({
        approved_process: "قراءة فهم العملية المعتمد",
        past_observations_in_department: "ملاحظات سابقة في الإدارة",
        submit_scope: "تسليم النطاق المقترح",
      })[name] ?? name,
    runners: {
      approved_process: () => ({
        السرد: engagement.process?.narrative ?? "",
        الخطوات: (engagement.process?.steps ?? []).map((s) => ({
          المعرّف: s.id,
          الاسم: s.name,
          الوصف: s.description,
          الجهة: s.owner,
          الأنظمة: s.systems,
        })),
        الأنظمة_الرئيسة: engagement.process?.keySystems ?? [],
      }),

      past_observations_in_department: () => deptObservations(observations, engagement.department),

      submit_scope: (input) => {
        const rawItems = Array.isArray(input.items) ? input.items : [];
        const items = rawItems.map((it, i) => {
          const o = (it ?? {}) as Record<string, unknown>;
          return {
            id: scopeId(i),
            title: asString(o.title),
            rationale: asString(o.rationale),
            processStepId: asString(o.processStepId),
          };
        });
        onResult({
          items,
          exclusions: asList(input.exclusions),
          periodFrom: asString(input.periodFrom),
          periodTo: asString(input.periodTo),
          objectives: asList(input.objectives),
        });
        return {
          استُلم: true,
          عدد_المجالات: items.length,
          معرّفات_المجالات: items.map((i) => i.id),
          ملاحظة: "اكتب الآن سطرين ختاميين فقط ولا تستدعِ أدوات أخرى.",
        };
      },
    },
  };
}

function parseRows(raw: unknown): RcmRow[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const impact = Math.round(Number(o.impact ?? 0));
    const likelihood = Math.round(Number(o.likelihood ?? 0));
    const inherent = impact * likelihood;
    const existingControl = asString(o.existingControl);
    return {
      wpRef: asString(o.wpRef),
      processStepId: asString(o.processStepId),
      scopeItemId: asString(o.scopeItemId),
      riskDescription: asString(o.riskDescription),
      controlObjective: asString(o.controlObjective),
      existingControl,
      controlType: asString(o.controlType) as RcmRow["controlType"],
      controlNature: asString(o.controlNature) as RcmRow["controlNature"],
      frequency: asString(o.frequency),
      frameworkRefs: asList(o.frameworkRefs),
      impact,
      likelihood,
      inherentRisk: inherent,
      // المتبقية تُحسب حتمياً لا يكتبها النموذج
      residualRisk: residualFrom(inherent, existingControl.length > 0),
      testMethod: asString(o.testMethod) as RcmRow["testMethod"],
      sampleBasis: asString(o.sampleBasis),
      testSteps: asString(o.testSteps),
      testResult: "لم يُختبر" as const,
      evidenceNote: "",
      evidenceIds: [],
    };
  });
}

export interface RcmViolation {
  rule: string;
  detail: string;
}

export function validateRcm(rows: RcmRow[], scope: AuditScope | null): RcmViolation[] {
  const v: RcmViolation[] = [];
  const scopeIds = new Set((scope?.items ?? []).map((i) => i.id));

  // الحد الأدنى مشتقّ من عدد مجالات النطاق لا رقماً عشوائياً: صف لكل مجال
  // برنامج مشروع. الرقم الثابت كان يُجبر الوكيل على إعادة توليد المصفوفة
  // كاملةً بلا داعٍ — وهي أغلى عملية في المرحلة.
  const minRows = Math.max(1, scopeIds.size);
  if (rows.length < minRows) {
    v.push({
      rule: "حجم البرنامج",
      detail: `عدد الصفوف ${rows.length} أقل من عدد مجالات النطاق (${minRows}). أضِف صفوفاً للمجالات غير المغطّاة.`,
    });
  }

  const refs = rows.map((r) => r.wpRef);
  const dup = refs.filter((x, i) => x && refs.indexOf(x) !== i);
  if (dup.length) {
    v.push({ rule: "تفرّد مراجع أوراق العمل", detail: `مراجع مكررة: ${[...new Set(dup)].join("، ")}.` });
  }

  for (const r of rows) {
    const tag = r.wpRef || r.riskDescription.slice(0, 30);

    // أهم فحص في الملف كله: لا معرّف ضابط خارج الكتالوج
    const unknown = r.frameworkRefs.filter((id) => !isKnownControl(id));
    if (unknown.length) {
      v.push({
        rule: "معرّف ضابط غير موجود",
        detail: `[${tag}] المعرّفات التالية ليست في كتالوج الضوابط: ${unknown.join(
          "، "
        )}. استخدم search_controls واختر معرّفاً موجوداً.`,
      });
    }
    if (r.frameworkRefs.length === 0) {
      v.push({ rule: "ربط بالضوابط", detail: `[${tag}] لا يوجد ربط بأي ضابط مرجعي.` });
    }
    if (!(r.impact >= 1 && r.impact <= 5)) {
      v.push({ rule: "الأثر", detail: `[${tag}] الأثر ${r.impact} خارج النطاق 1–5.` });
    }
    if (!(r.likelihood >= 1 && r.likelihood <= 5)) {
      v.push({ rule: "الاحتمالية", detail: `[${tag}] الاحتمالية ${r.likelihood} خارج النطاق 1–5.` });
    }
    if (scopeIds.size > 0 && !scopeIds.has(r.scopeItemId)) {
      v.push({
        rule: "التتبّع إلى النطاق",
        detail: `[${tag}] المجال «${r.scopeItemId}» غير موجود في النطاق المعتمد.`,
      });
    }
    if (!CONTROL_TYPES.includes(r.controlType)) {
      v.push({ rule: "نوع الضابط", detail: `[${tag}] نوع الضابط «${r.controlType}» غير معروف.` });
    }
    if (!TEST_METHODS.includes(r.testMethod)) {
      v.push({ rule: "أسلوب الاختبار", detail: `[${tag}] أسلوب «${r.testMethod}» غير معروف.` });
    }
    if (r.testSteps.length < 30) {
      v.push({ rule: "خطوات الاختبار", detail: `[${tag}] خطوات الاختبار مقتضبة جداً.` });
    }
  }

  // كل مجال نطاق يجب أن يغطيه صف واحد على الأقل
  const covered = new Set(rows.map((r) => r.scopeItemId));
  const missing = [...scopeIds].filter((id) => !covered.has(id));
  if (missing.length) {
    v.push({
      rule: "تغطية النطاق",
      detail: `مجالات نطاق بلا أي صف في البرنامج: ${missing.join("، ")}.`,
    });
  }

  return v;
}

export function buildRcmKit(
  engagement: Engagement,
  onResult: (rows: RcmRow[], pbc: PbcItem[]) => void,
  onValidation: (violations: RcmViolation[]) => void
): ToolKit {
  let lastDraft: RcmRow[] | null = null;

  return {
    specs: RCM_SPECS,
    describe(name, input) {
      if (name === "search_controls") return `بحث في كتالوج الضوابط — «${input.query}»`;
      if (name === "validate_rcm" && Array.isArray(input.rows)) {
        return `فحص المسودة — ${(input.rows as unknown[]).length} صفاً`;
      }
      if (name === "submit_rcm") return `تسليم البرنامج — ${lastDraft?.length ?? 0} صفاً`;
      if (name === "approved_scope") return "قراءة النطاق المعتمد";
      return name;
    },
    runners: {
      approved_scope: () => ({
        الأهداف: engagement.scope?.objectives ?? [],
        الفترة: `${engagement.scope?.periodFrom ?? ""} — ${engagement.scope?.periodTo ?? ""}`,
        المجالات: (engagement.scope?.items ?? []).map((i) => ({
          المعرّف: i.id,
          العنوان: i.title,
          المبرر: i.rationale,
          خطوة_العملية: i.processStepId,
        })),
        الاستثناءات: engagement.scope?.exclusions ?? [],
        الأطر_المعتمدة: engagement.frameworks.map((f) => FRAMEWORK_LABEL[f]),
      }),

      search_controls: (input) => {
        const found = searchControls(asString(input.query), engagement.frameworks, 15);
        return found.length === 0
          ? { نتائج: [], ملاحظة: "لا نتائج — جرّب كلمات أعمّ." }
          : found.map((c) => ({
              المعرّف: c.id,
              الإطار: FRAMEWORK_LABEL[c.framework],
              المحور: c.domain,
              العنوان: c.title,
            }));
      },

      validate_rcm: (input) => {
        const rows = parseRows(input.rows);
        lastDraft = rows;
        const violations = validateRcm(rows, engagement.scope);
        onValidation(violations);
        return violations.length === 0
          ? { النتيجة: "اجتاز الفحص", عدد_الصفوف: rows.length }
          : {
              النتيجة: "لم يجتز",
              عدد_المخالفات: violations.length,
              المخالفات: violations.slice(0, 20).map((x) => `[${x.rule}] ${x.detail}`),
            };
      },

      submit_rcm: (input) => {
        if (!lastDraft || lastDraft.length === 0) {
          return { خطأ: "لا توجد مسودة مفحوصة. استدعِ validate_rcm أولاً." };
        }
        const violations = validateRcm(lastDraft, engagement.scope);
        onValidation(violations);
        const rawPbc = Array.isArray(input.pbc) ? input.pbc : [];
        const pbc: PbcItem[] = rawPbc.map((p) => {
          const o = (p ?? {}) as Record<string, unknown>;
          return {
            ref: asString(o.ref),
            title: asString(o.title),
            description: asString(o.description),
            relatedWpRefs: asList(o.relatedWpRefs),
            format: asString(o.format),
          };
        });
        onResult(lastDraft, pbc);
        return {
          استُلم: true,
          عدد_الصفوف: lastDraft.length,
          عدد_بنود_المتطلبات: pbc.length,
          مخالفات_متبقية: violations.length,
          ملاحظة: "اكتب الآن سطرين ختاميين فقط ولا تستدعِ أدوات أخرى.",
        };
      },
    },
  };
}

// ===== تعليمات النظام لكل مرحلة =====

function header(e: Engagement): string {
  return `العملية: «${e.operationName}» (${e.operationYear})
نوع المراجعة: ${e.auditType}
الإدارة تحت المراجعة: ${e.department}
المراجع المسؤول: ${e.owner}
الأطر المرجعية المعتمدة: ${e.frameworks.map((f) => FRAMEWORK_LABEL[f]).join(" · ")}
وصف العملية وأنشطتها كما زوّدنا به المراجع:
${e.description || "— لم يُزوَّد وصف، اعتمد على المراجعات السابقة —"}`;
}

export function processSystem(e: Engagement): string {
  return `أنت مراجع داخلي أقدم في مرحلة **فهم العملية** (Walkthrough) قبل تحديد النطاق.

${header(e)}

مهمتك: صياغة فهم مهني للعملية يصلح أساساً لاشتقاق المخاطر منه.

منهجك:
1. اقرأ المراجعات السابقة للعملية نفسها وملاحظات الإدارة — فهي تدلّك على مواضع الضعف.
2. صُغ سرداً للعملية: مدخلاتها، مسارها، مخرجاتها، الأطراف المشاركة، والأنظمة المستخدمة.
3. قسّمها إلى 4–8 خطوات رئيسة بالترتيب، لكل خطوة جهة منفّذة.
4. استدعِ \`submit_process\` ثم اكتب سطرين ختاميين.

قيود:
- اعتمد على وصف المراجع والبيانات المُعادة من الأدوات. حيث تفترض شيئاً، صرّح بأنه افتراض يحتاج تأكيداً في جلسة الاستفسار.
- لا تخترع أسماء أنظمة أو جهات لم ترد في الوصف أو البيانات.
- لا تتجاوز 5 نداءات أدوات.`;
}

export function scopeSystem(e: Engagement): string {
  return `أنت مراجع داخلي أقدم في مرحلة **تحديد نطاق المراجعة**.

${header(e)}

مهمتك: اقتراح نطاق قائم على المخاطر، مشتقّ من فهم العملية المعتمد.

منهجك:
1. اقرأ \`approved_process\` — ومنه تشتقّ المجالات.
2. اقرأ الملاحظات السابقة في الإدارة: ما تكرّر سابقاً يستحق الدخول في النطاق.
3. حدّد 2–4 أهداف للمراجعة، ثم 4–8 مجالات داخل النطاق.
4. **كل مجال يجب أن يُربط بمعرّف خطوة عملية** (STEP-xx) — هذا ما يجعل النطاق قابلاً للدفاع عنه.
5. اذكر الاستثناءات صراحةً: ما لا يشمله النطاق ولماذا.
6. حدّد فترة المراجعة بما يتسق مع سنة العملية (${e.operationYear}).
7. استدعِ \`submit_scope\` ثم اكتب سطرين ختاميين.

قيود:
- مبرر كل مجال يجب أن يكون قائماً على المخاطر لا على العموميات.
- لا تتجاوز 5 نداءات أدوات.`;
}

export function rcmSystem(e: Engagement): string {
  return `أنت مراجع داخلي أقدم في مرحلة **بناء برنامج المراجعة (مصفوفة المخاطر والضوابط — RCM)**.

${header(e)}

منهجك الإلزامي:
1. اقرأ \`approved_scope\`.
2. لكل مجال نطاق، حدّد مخاطرة أو أكثر. **كل مجال يجب أن يغطيه صف واحد على الأقل.**
3. لكل مخاطرة: استدعِ \`search_controls\` بموضوعها، واختر المعرّفات **من النتائج حرفياً**.
4. صُغ المسودة واستدعِ \`validate_rcm\`.
5. إن لم تجتَز: صحّح المخالفات بالضبط وافحص مجدداً. كرّر حتى تجتاز.
6. عند الاجتياز استدعِ \`submit_rcm\` بقائمة المتطلبات الأولية فقط — **لا تُعِد إرسال الصفوف**. ثم اكتب سطرين ختاميين.

قواعد مهنية:
- **الأثر والاحتمالية من 1 إلى 5**، والمخاطر المتأصلة حاصل ضربهما (يحسبها النظام).
- **أسلوب الاختبار يتبع نوع الضابط**: الضابط الآلي يُختبر بالفحص أو إعادة الأداء، واليدوي المتكرر بالفحص على عينة، والحوكمي بالاستفسار مع الفحص المؤيّد.
- **حجم العينة يتبع التكرار**: ضابط يومي → عينة 25، شهري → 3–5، سنوي → المجتمع كاملاً. اذكر المنهج صراحةً.
- خطوات الاختبار مرقّمة وقابلة للتنفيذ من مراجع آخر دون شرح إضافي، وتذكر الدليل المطلوب لكل خطوة.
- مراجع أوراق العمل متسلسلة بادئتها مشتقّة من نوع المراجعة (مثل ITGC-01 للتقنية، FIN-01 للمالية).

قيود صارمة:
- **ممنوع كتابة معرّف ضابط لم يُعِده \`search_controls\`.** الفحص يرفض أي معرّف خارج الكتالوج، وهذه أهم قاعدة في عملك.
- قائمة المتطلبات الأولية يجب أن تُغطّي كل دليل تطلبه خطوات الاختبار، وكل بند يُربط بمراجع أوراق العمل التي يخدمها.
- لا تتجاوز 20 نداء أداة إجمالاً.`;
}
