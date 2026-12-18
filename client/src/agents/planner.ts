// وكيل تخطيط المراجعة القائم على المخاطر.
//
// ما يجعله وكيلاً لا خط أنابيب: أداة `validate_plan`. يصوغ الوكيل مسودة، ثم
// **يفحص مسودته بنفسه** مقابل قيود حتمية، فيرى مخالفاتها، فيُعيد الصياغة،
// فيفحص مجدداً — وعدد هذه الدورات غير معروف قبل التشغيل لأنه يعتمد على جودة
// المسودة الأولى.
//
// القيود نفسها تُحسب من تاريخ الخطة لا من رأي النموذج: الطاقة المتاحة ومتوسط
// عدد العمليات وتوزيع الأنواع كلها مشتقّة من سنوات 2022–2026 الفعلية.
import type {
  AuditDataByYear,
  AuditOperation,
  AuditType,
  AuditYear,
  Quarter,
  RiskLevel,
} from "../types/audit";
import { AUDIT_TYPES, QUARTERS, RISK_LEVELS, YEARS } from "../types/audit";
import type { FollowUpObservation } from "../types/followup";
import type { ToolKit, ToolSpec } from "../services/agentLoop";
import { coverageMatrix } from "../utils/calculations";
import { repeatFindings } from "../utils/followupCalc";

export interface ProposedOp {
  name: string;
  type: AuditType;
  department: string;
  riskLevel: RiskLevel;
  riskScore: number;
  quarter: Quarter;
  plannedDuration: number;
  rationale: string;
}

export interface ProposedPlan {
  year: number;
  operations: ProposedOp[];
  summary: string;
  assumptions: string;
}

export interface PlanViolation {
  rule: string;
  detail: string;
}

/**
 * توجيهات الإدارة لدورة التخطيط — ما لا تعرفه البيانات التاريخية: مخرجات
 * اجتماعات تقييم المخاطر، استبيانات الإدارات، التوجهات الاستراتيجية، المخاطر
 * المكتشفة حديثاً، والقيود التنظيمية.
 *
 * `notes` نصّ حرّ يقرؤه الوكيل. أمّا `excluded` و`mandatory` و`capacityDays`
 * فتدخل **محرّك الفحص نفسه**: خطة تخالفها ترسب حتمياً، سواء صاغها الوكيل أو
 * عدّلها الإنسان بعده. التوجيه الذي لا يفحصه النظام مجرّد أمنية.
 */
export interface PlannerDirectives {
  notes: string;
  excluded: string[];
  mandatory: string[];
  capacityDays: number | null;
}

export const EMPTY_DIRECTIVES: PlannerDirectives = {
  notes: "",
  excluded: [],
  mandatory: [],
  capacityDays: null,
};

export function hasDirectives(d: PlannerDirectives): boolean {
  return Boolean(
    d.notes.trim() || d.excluded.length || d.mandatory.length || d.capacityDays
  );
}

/** كل الإدارات الواردة في البيانات — لقوائم الاختيار في الواجهة */
export function allDepartments(data: AuditDataByYear): string[] {
  const s = new Set<string>();
  for (const y of YEARS) for (const o of data[y] || []) if (o.department) s.add(o.department);
  return [...s].sort((a, b) => a.localeCompare(b, "ar"));
}

/** مرجع القدرة والتوزيع — مشتقّ من السنوات الفعلية لا مفترض */
function capacityReference(data: AuditDataByYear, override?: number | null) {
  const perYear = YEARS.map((y) => {
    const ops = data[y] || [];
    return {
      year: y,
      count: ops.length,
      days: ops.reduce((a, o) => a + (o.plannedDuration || 0), 0),
    };
  }).filter((r) => r.count > 0);

  const meanCount = perYear.length
    ? Math.round(perYear.reduce((a, r) => a + r.count, 0) / perYear.length)
    : 20;
  const meanDays = perYear.length
    ? Math.round(perYear.reduce((a, r) => a + r.days, 0) / perYear.length)
    : 0;

  const byType = {} as Record<AuditType, number>;
  for (const t of AUDIT_TYPES) {
    const total = YEARS.reduce(
      (a, y) => a + (data[y] || []).filter((o) => o.type === t).length,
      0
    );
    byType[t] = perYear.length ? Math.round(total / perYear.length) : 0;
  }

  const capacityDays =
    override && override > 0 ? Math.round(override) : Math.round(meanDays * 1.15);
  return { perYear, meanCount, meanDays, capacityDays, byType, overridden: Boolean(override && override > 0) };
}

/** ملف المخاطر لكل إدارة عبر كل السنوات */
function departmentProfiles(data: AuditDataByYear, followUp: FollowUpObservation[]) {
  const all: AuditOperation[] = YEARS.flatMap((y) => data[y] || []);
  const map = new Map<string, AuditOperation[]>();
  for (const o of all) {
    const arr = map.get(o.department) || [];
    arr.push(o);
    map.set(o.department, arr);
  }

  const openRepeat = new Set(
    repeatFindings(followUp)
      .filter((r) => r.count >= 2 && r.openNow)
      .map((r) => r.department)
  );

  return [...map.entries()]
    .map(([department, ops]) => {
      const findings = ops.reduce((a, o) => a + o.findings, 0);
      const critical = ops.reduce((a, o) => a + o.criticalFindings, 0);
      const totalRecs = ops.reduce((a, o) => a + o.totalRecs, 0);
      const closedRecs = ops.reduce((a, o) => a + o.closedRecs, 0);
      return {
        الإدارة: department,
        مرات_المراجعة: ops.length,
        آخر_سنة_مراجعة: Math.max(...ops.map((o) => o.year)),
        متوسط_درجة_المخاطر: Math.round(
          ops.reduce((a, o) => a + o.riskScore, 0) / ops.length
        ),
        إجمالي_الملاحظات: findings,
        ملاحظات_حرجة: critical,
        نسبة_إغلاق_التوصيات:
          totalRecs > 0 ? Math.round((closedRecs / totalRecs) * 100) + "%" : "—",
        لديها_ملاحظات_متكررة_مفتوحة: openRepeat.has(department),
      };
    })
    .sort((a, b) => b.متوسط_درجة_المخاطر - a.متوسط_درجة_المخاطر);
}

/** الحد الأدنى لدرجة المخاطر المتوافق مع كل مستوى — يمنع التناقض الداخلي */
export const RISK_BANDS: Record<RiskLevel, [number, number]> = {
  عالي: [75, 100],
  متوسط: [45, 74],
  منخفض: [1, 44],
};

function parseOps(raw: unknown): ProposedOp[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    return {
      name: String(o.name ?? "").trim(),
      type: String(o.type ?? "") as AuditType,
      department: String(o.department ?? "").trim(),
      riskLevel: String(o.riskLevel ?? "") as RiskLevel,
      riskScore: Number(o.riskScore ?? 0),
      quarter: String(o.quarter ?? "") as Quarter,
      plannedDuration: Number(o.plannedDuration ?? 0),
      rationale: String(o.rationale ?? "").trim(),
    };
  });
}

/**
 * فحص المسودة مقابل القيود. هذه الدالة هي قلب حلقة الوكيل: مخرجاتها هي ما
 * يدفعه إلى إعادة الصياغة، فيجب أن تكون صريحة وقابلة للتنفيذ لا مجرد "غير صالح".
 */
export function validatePlan(
  ops: ProposedOp[],
  data: AuditDataByYear,
  followUp: FollowUpObservation[],
  targetYear: number,
  dir: PlannerDirectives = EMPTY_DIRECTIVES
): { valid: boolean; violations: PlanViolation[]; stats: Record<string, unknown> } {
  const cap = capacityReference(data, dir.capacityDays);
  const v: PlanViolation[] = [];

  // التوجيهات تأتي من الواجهة، فلا نفترض نظافتها: قيمة فارغة لا يجوز أن تُسقط الفحص كله
  const norm = (x: string) => String(x ?? "").trim();
  const excluded = new Set(dir.excluded.map(norm).filter(Boolean));
  const mandatory = [...new Set(dir.mandatory.map(norm).filter(Boolean))];
  const inPlan = new Set(ops.map((o) => norm(o.department)));

  if (excluded.size) {
    const hit = [...new Set(ops.filter((o) => excluded.has(norm(o.department))).map((o) => o.department))];
    if (hit.length) {
      v.push({
        rule: "استثناء من الإدارة",
        detail: `إدارات مستثناة من خطة ${targetYear} ومع ذلك وردت فيها: ${hit.join("، ")}. احذف عملياتها واستبدلها بغيرها.`,
      });
    }
  }

  const missingMandatory = mandatory.filter((d) => !inPlan.has(d));
  if (missingMandatory.length) {
    v.push({
      rule: "إلزام من الإدارة",
      detail: `إدارات طلبت الإدارة إدراجها حتماً وهي غائبة عن الخطة: ${missingMandatory.join("، ")}.`,
    });
  }

  const totalDays = ops.reduce((a, o) => a + (o.plannedDuration || 0), 0);
  if (totalDays > cap.capacityDays) {
    v.push({
      rule: "الطاقة المتاحة",
      detail: `مجموع الأيام المخططة ${totalDays} يتجاوز الطاقة المتاحة ${cap.capacityDays} يوماً. اخفض المدد أو احذف عمليات.`,
    });
  }

  if (ops.length < Math.round(cap.meanCount * 0.8)) {
    v.push({
      rule: "عدد العمليات",
      detail: `عدد العمليات ${ops.length} أقل بكثير من المتوسط التاريخي ${cap.meanCount}. أضِف عمليات.`,
    });
  }
  if (ops.length > Math.round(cap.meanCount * 1.2)) {
    v.push({
      rule: "عدد العمليات",
      detail: `عدد العمليات ${ops.length} يتجاوز المتوسط التاريخي ${cap.meanCount} بكثير. احذف عمليات.`,
    });
  }

  for (const t of AUDIT_TYPES) {
    const n = ops.filter((o) => o.type === t).length;
    const expected = cap.byType[t];
    if (expected > 0 && n < Math.ceil(expected * 0.6)) {
      v.push({
        rule: "توزيع الأنواع",
        detail: `نوع «${t}» فيه ${n} عمليات فقط بينما المتوسط التاريخي ${expected}. أضِف عمليات من هذا النوع.`,
      });
    }
  }

  const names = ops.map((o) => o.name.trim());
  const dupes = names.filter((n, i) => n && names.indexOf(n) !== i);
  if (dupes.length) {
    v.push({
      rule: "تكرار الأسماء",
      detail: `أسماء مكررة: ${[...new Set(dupes)].join("، ")}.`,
    });
  }

  for (const o of ops) {
    if (!AUDIT_TYPES.includes(o.type)) {
      v.push({ rule: "قيمة غير صالحة", detail: `نوع المراجعة «${o.type}» في «${o.name}» غير معروف.` });
    }
    if (!RISK_LEVELS.includes(o.riskLevel)) {
      v.push({ rule: "قيمة غير صالحة", detail: `مستوى الخطورة «${o.riskLevel}» في «${o.name}» غير معروف.` });
    } else {
      const [min, max] = RISK_BANDS[o.riskLevel];
      if (o.riskScore < min || o.riskScore > max) {
        v.push({
          rule: "اتساق درجة المخاطر",
          detail: `«${o.name}»: مستوى «${o.riskLevel}» يتطلب درجة بين ${min} و${max}، والمُعطى ${o.riskScore}.`,
        });
      }
    }
    if (!QUARTERS.includes(o.quarter)) {
      v.push({ rule: "قيمة غير صالحة", detail: `الربع «${o.quarter}» في «${o.name}» غير معروف.` });
    }
    if (!(o.plannedDuration > 0)) {
      v.push({ rule: "مدة غير صالحة", detail: `«${o.name}» بلا مدة تنفيذ مخططة.` });
    }
  }

  for (const q of QUARTERS) {
    const n = ops.filter((o) => o.quarter === q).length;
    if (ops.length > 0 && n / ops.length > 0.4) {
      v.push({
        rule: "توزيع الأرباع",
        detail: `الربع ${q} يحمل ${n} من ${ops.length} عملية (أكثر من 40%). وزّع العمليات على الأرباع.`,
      });
    }
  }

  // تغطية الإدارات عالية المخاطر: إمّا في الخطة أو رُوجعت حديثاً
  const profiles = departmentProfiles(data, followUp);
  const planned = new Set(ops.map((o) => o.department));
  const missed = profiles
    .filter(
      (p) =>
        (p.متوسط_درجة_المخاطر >= 75 || p.لديها_ملاحظات_متكررة_مفتوحة) &&
        !planned.has(p.الإدارة) &&
        // إدارة استثنتها الإدارة لا تُحتسب غياباً، وإلّا تناقض القيدان فدار الوكيل بلا نهاية
        !excluded.has(p.الإدارة) &&
        targetYear - p.آخر_سنة_مراجعة >= 2
    )
    .map((p) => p.الإدارة);
  if (missed.length) {
    v.push({
      rule: "تغطية المخاطر العالية",
      detail: `إدارات عالية المخاطر أو لديها ملاحظات متكررة مفتوحة ولم تُراجَع منذ سنتين فأكثر وغائبة عن الخطة: ${missed.join(
        "، "
      )}.`,
    });
  }

  return {
    valid: v.length === 0,
    violations: v,
    stats: {
      عدد_العمليات: ops.length,
      مجموع_الأيام: totalDays,
      الطاقة_المتاحة: cap.capacityDays,
      حسب_النوع: Object.fromEntries(
        AUDIT_TYPES.map((t) => [t, ops.filter((o) => o.type === t).length])
      ),
      حسب_الربع: Object.fromEntries(
        QUARTERS.map((q) => [q, ops.filter((o) => o.quarter === q).length])
      ),
      إدارات_مشمولة: planned.size,
      متوسط_عدد_العمليات_تاريخياً: cap.meanCount,
      التوزيع_التاريخي_على_الأنواع: cap.byType,
      الطاقة_محددة_من_الإدارة: cap.overridden,
      إدارات_مستثناة: [...excluded],
      إدارات_إلزامية: mandatory,
    },
  };
}

const OP_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string", description: "اسم العملية، مثل «مراجعة أمن الشبكات 2027»" },
    type: { type: "string", enum: AUDIT_TYPES },
    department: { type: "string", description: "الإدارة تحت المراجعة كما ترد في البيانات" },
    riskLevel: { type: "string", enum: RISK_LEVELS },
    riskScore: { type: "integer", description: "عالي 75–100، متوسط 45–74، منخفض 1–44" },
    quarter: { type: "string", enum: QUARTERS },
    plannedDuration: { type: "integer", description: "مدة التنفيذ المخططة بالأيام" },
    rationale: { type: "string", description: "مبرر إدراج العملية بالأرقام" },
  },
  required: [
    "name",
    "type",
    "department",
    "riskLevel",
    "riskScore",
    "quarter",
    "plannedDuration",
    "rationale",
  ],
};

const SPECS: ToolSpec[] = [
  {
    name: "management_input",
    description:
      "توجيهات مدير المراجعة لهذه الدورة: مخرجات اجتماعات تقييم المخاطر، نتائج استبيانات الإدارات، التوجهات الاستراتيجية، المخاطر المكتشفة حديثاً، والإدارات المستثناة أو الإلزامية. هذه معلومات لا توجد في البيانات التاريخية، وهي **مُلزِمة**. اقرأها قبل أي شيء آخر.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "planning_constraints",
    description:
      "القيود والطاقة المتاحة مشتقّة من سنوات الخطة الفعلية: متوسط عدد العمليات، مجموع الأيام المتاح، والتوزيع التاريخي على الأنواع. ابدأ بها دائماً لتعرف حدودك قبل الصياغة.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "department_risk_profile",
    description:
      "ملف المخاطر لكل إدارة: متوسط درجة المخاطر، عدد الملاحظات والحرجة منها، نسبة إغلاق التوصيات، آخر سنة رُوجعت فيها، وهل لديها ملاحظات متكررة ما زالت مفتوحة. هذا مصدرك الأساسي لترتيب الأولويات.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "coverage_gaps",
    description:
      "نسبة تغطية كل إدارة عبر السنوات، الأقل تغطيةً أولاً. يكشف الإدارات المهملة التي يجب أن تدخل الخطة.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "systemic_issues",
    description:
      "الملاحظات المتكررة عبر سنوات والتي ما زالت مفتوحة — دليل على فشل في المعالجة الجذرية، ويرجّح إدراج الإدارة المعنية في الخطة.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "previous_plan",
    description:
      "عمليات سنة سابقة بعينها، للاستئناس بالأسماء والمدد والأرباع وتجنّب تكرار ما لا داعي لتكراره.",
    input_schema: {
      type: "object",
      properties: { year: { type: "integer", description: "سنة من 2022 إلى 2026" } },
      required: ["year"],
    },
  },
  {
    name: "validate_plan",
    description:
      "افحص مسودتك مقابل القيود: الطاقة، عدد العمليات، توزيع الأنواع والأرباع، اتساق درجات المخاطر، وتغطية الإدارات عالية المخاطر. **استدعها بعد كل مسودة**، وصحّح ما تعيده من مخالفات ثم افحص مرة أخرى، ولا تُسلّم خطة لم تجتَز الفحص.",
    input_schema: {
      type: "object",
      properties: { operations: { type: "array", items: OP_SCHEMA } },
      required: ["operations"],
    },
  },
  {
    name: "submit_plan",
    description:
      "سلّم **آخر مسودة فحصتها** كخطة نهائية. لا تُعِد إرسال العمليات — النظام يحتفظ بها من آخر نداء لـ validate_plan، فاكتفِ بالملخص والافتراضات. استدعها مرة واحدة في نهاية العمل.",
    input_schema: {
      type: "object",
      properties: {
        summary: { type: "string", description: "ملخص منهج الخطة في فقرة" },
        assumptions: { type: "string", description: "الافتراضات والتحفظات" },
      },
      required: ["summary"],
    },
  },
];

const LABEL: Record<string, string> = {
  management_input: "توجيهات الإدارة",
  planning_constraints: "قراءة القيود والطاقة",
  department_risk_profile: "ملف مخاطر الإدارات",
  coverage_gaps: "فجوات التغطية",
  systemic_issues: "القضايا النظامية",
  previous_plan: "خطة سنة سابقة",
  validate_plan: "فحص المسودة",
  submit_plan: "تسليم الخطة النهائية",
};

export function buildPlannerKit(
  data: AuditDataByYear,
  followUp: FollowUpObservation[],
  targetYear: number,
  dir: PlannerDirectives,
  onPlan: (plan: ProposedPlan) => void,
  onValidation: (result: { valid: boolean; violations: PlanViolation[] }) => void
): ToolKit {
  // آخر مسودة فُحصت. وجودها يجعل التسليم لا يتطلّب إعادة إرسال العمليات —
  // فتنخفض المخرجات إلى النصف، ويستحيل تسليم خطة لم تمرّ بالفحص أصلاً.
  let lastDraft: ProposedOp[] | null = null;

  return {
    specs: SPECS,

    describe(name, input) {
      const base = LABEL[name] ?? name;
      if (name === "previous_plan" && input.year) return `${base} — ${input.year}`;
      if (name === "validate_plan" && Array.isArray(input.operations)) {
        return `${base} — ${(input.operations as unknown[]).length} عملية`;
      }
      if (name === "submit_plan" && lastDraft) return `${base} — ${lastDraft.length} عملية`;
      return base;
    },

    runners: {
      management_input: () => ({
        ملاحظات_مدير_المراجعة: dir.notes.trim() || "لا توجد ملاحظات مُدخلة.",
        إدارات_مستثناة_من_الخطة: dir.excluded.length ? dir.excluded : "لا يوجد",
        إدارات_إلزامية_الإدراج: dir.mandatory.length ? dir.mandatory : "لا يوجد",
        الطاقة_المحددة_من_الإدارة: dir.capacityDays
          ? `${dir.capacityDays} يوم — تَجُبّ المحسوبة تاريخياً`
          : "غير محددة، استخدم المحسوبة تاريخياً",
        إلزام:
          "الاستثناء والإلزام والطاقة قيود حتمية يفحصها validate_plan. أمّا الملاحظات فاعكسها في اختيار العمليات ودرجات المخاطر والأرباع، واذكرها صراحةً في rationale كلما كانت هي سبب القرار.",
      }),

      planning_constraints: () => {
        const c = capacityReference(data, dir.capacityDays);
        return {
          السنوات_المرجعية: c.perYear.map((p) => ({
            السنة: p.year,
            عدد_العمليات: p.count,
            مجموع_الأيام_المخططة: p.days,
          })),
          متوسط_عدد_العمليات: c.meanCount,
          متوسط_الأيام: c.meanDays,
          الطاقة_المتاحة_للسنة_المستهدفة: c.capacityDays,
          مصدر_الطاقة: c.overridden ? "محددة من مدير المراجعة" : "محسوبة من متوسط السنوات",
          التوزيع_التاريخي_على_الأنواع: c.byType,
          ملاحظة:
            "التزم بهذه الأرقام: الخطة التي تتجاوز الطاقة أو تخلّ بتوزيع الأنواع سترسب في الفحص.",
        };
      },

      department_risk_profile: () => departmentProfiles(data, followUp),

      coverage_gaps: () => {
        const m = coverageMatrix(data);
        return m.departments.map((d) => ({
          الإدارة: d,
          نسبة_التغطية: Math.round((m.coverage[d] ?? 0) * 100) + "%",
        }));
      },

      systemic_issues: () =>
        repeatFindings(followUp)
          .filter((r) => r.count >= 2 && r.openNow)
          .slice(0, 20)
          .map((r) => ({
            العنوان: r.title,
            الإدارة: r.department,
            عدد_السنوات: r.count,
            السنوات: r.years,
          })),

      previous_plan: (input) => {
        const y = Number(input.year) as AuditYear;
        return (data[y] || []).map((o) => ({
          العملية: o.name,
          النوع: o.type,
          الإدارة: o.department,
          مستوى_الخطورة: o.riskLevel,
          درجة_المخاطر: o.riskScore,
          الربع: o.quarter,
          المدة_المخططة: o.plannedDuration,
          الملاحظات: o.findings,
        }));
      },

      validate_plan: (input) => {
        const ops = parseOps(input.operations);
        lastDraft = ops;
        const result = validatePlan(ops, data, followUp, targetYear, dir);
        onValidation({ valid: result.valid, violations: result.violations });
        return result.valid
          ? { النتيجة: "اجتازت الفحص", الإحصاءات: result.stats }
          : {
              النتيجة: "لم تجتز",
              عدد_المخالفات: result.violations.length,
              المخالفات: result.violations.map((x) => `[${x.rule}] ${x.detail}`),
              الإحصاءات: result.stats,
            };
      },

      submit_plan: (input) => {
        if (!lastDraft || lastDraft.length === 0) {
          return {
            خطأ: "لا توجد مسودة مفحوصة. استدعِ validate_plan أولاً ثم أعد التسليم.",
          };
        }
        const ops = lastDraft;
        const check = validatePlan(ops, data, followUp, targetYear, dir);
        onValidation({ valid: check.valid, violations: check.violations });
        onPlan({
          year: targetYear,
          operations: ops,
          summary: String(input.summary ?? "").trim(),
          assumptions: String(input.assumptions ?? "").trim(),
        });
        return {
          استُلمت: true,
          اجتازت_الفحص: check.valid,
          مخالفات_متبقية: check.violations.map((x) => `[${x.rule}] ${x.detail}`),
          ملاحظة: "اكتب الآن فقرة ختامية موجزة للمستخدم ولا تستدعِ أدوات أخرى.",
        };
      },
    },
  };
}

export function plannerSystem(
  targetYear: number,
  dir: PlannerDirectives = EMPTY_DIRECTIVES
): string {
  const lines: string[] = [];
  if (dir.notes.trim()) {
    lines.push(
      "ملاحظات مدير المراجعة، نصّاً كما كتبها:\n«««\n" + dir.notes.trim() + "\n»»»"
    );
  }
  if (dir.excluded.length) {
    lines.push(
      `إدارات **مستثناة** من خطة ${targetYear}: ${dir.excluded.join(
        "، "
      )}. لا تُدرج لها أي عملية مهما بلغت مخاطرها، وعوّض التغطية بإدارات أخرى.`
    );
  }
  if (dir.mandatory.length) {
    lines.push(
      `إدارات **إلزامية الإدراج**: ${dir.mandatory.join(
        "، "
      )}. يجب أن تظهر كل منها في الخطة ولو لم ترشّحها البيانات.`
    );
  }
  if (dir.capacityDays) {
    lines.push(
      `الطاقة المتاحة لسنة ${targetYear} حدّدتها الإدارة بـ ${dir.capacityDays} يوماً — اعتمدها بدل المحسوبة تاريخياً.`
    );
  }

  const bullets = lines.map((l) => "- " + l).join("\n");

  const directivesBlock = lines.length
    ? [
        "",
        "**توجيهات الإدارة لهذه الدورة — قيود لا اقتراحات.** استدعِ `management_input` أولاً لقراءتها كاملةً، ثم التزم بها:",
        "",
        bullets,
        "",
        "هذه التوجيهات معرفةٌ لا توجد في البيانات التاريخية: اجتماعات تقييم مخاطر، استبيانات، توجهات، مخاطر مستجدّة، وقيود تشغيلية. وحين يكون التوجيه هو سبب إدراج عملية أو رفع درجة مخاطرها أو تقديم ربعها، **قل ذلك صراحةً في `rationale`** حتى يتتبّع المراجع مصدر القرار.",
      ].join("\n")
    : "\nلم يُدخل مدير المراجعة توجيهات لهذه الدورة. استدعِ `management_input` للتأكد، ثم اعتمد على البيانات التاريخية وحدها.";

  return `أنت مدير تخطيط في إدارة مراجعة داخلية. مهمتك إعداد **خطة المراجعة لسنة ${targetYear}** قائمة على المخاطر، مستندة إلى أداء السنوات 2022–2026.
${directivesBlock}

منهجك الإلزامي:
1. اقرأ \`management_input\` أولاً لتعرف ما تريده الإدارة وما تستثنيه.
2. اقرأ \`planning_constraints\` لتعرف الطاقة المتاحة والتوزيع المطلوب.
3. اقرأ \`department_risk_profile\` و\`coverage_gaps\` و\`systemic_issues\` لترتيب الأولويات.
4. صُغ مسودة واستدعِ \`validate_plan\` عليها.
5. إن لم تجتَز: **صحّح المخالفات المذكورة بالضبط** واستدعِ \`validate_plan\` مرة أخرى. كرّر حتى تجتاز.
6. عند الاجتياز استدعِ \`submit_plan\` بالملخص والافتراضات فقط — **لا تُعِد كتابة العمليات**، فالنظام يأخذها من آخر مسودة فحصتها. ثم اكتب فقرة ختامية موجزة.

مبادئ الترتيب:
- توجيه الإدارة يتقدّم على دلالة البيانات عند التعارض؛ والبيانات تحكم فيما سكتت عنه التوجيهات.
- الإدارة التي لم تُراجَع منذ سنتين فأكثر ودرجة مخاطرها عالية تتقدّم على غيرها.
- الإدارة التي لديها ملاحظات متكررة ما زالت مفتوحة تستحق مراجعة متابعة — فالتكرار دليل فشل معالجة لا سوء حظ.
- نسبة إغلاق توصيات منخفضة مؤشر ضعف التزام يستدعي التغطية.
- وازن بين تغطية الجديد ومتابعة القديم: لا تجعل الخطة كلها متابعات ولا كلها مراجعات جديدة.

قيود صارمة:
- استخدم **أسماء إدارات موجودة فعلاً** في البيانات التي أعادتها الأدوات. لا تخترع إدارة.
- مبرر كل عملية (\`rationale\`) يجب أن يذكر رقماً من الأدوات — درجة مخاطر، أو عدد ملاحظات، أو آخر سنة مراجعة، أو نسبة إغلاق — أو توجيهاً صريحاً من الإدارة.
- لا تُسلّم خطة لم تستدعِ عليها \`validate_plan\` وتجتَز.
- لا تتجاوز 16 نداء أداة إجمالاً؛ إن لم تجتَز بعد ثلاث محاولات تصحيح فسلّم أفضل ما لديك واذكر المخالفات المتبقية في \`assumptions\`.

الفقرة الختامية: ثلاثة أسطر على الأكثر تصف منهج الخطة، وما الذي غيّرته توجيهات الإدارة تحديداً. لا تُعِد كتابة الجدول — الواجهة تعرضه.`;
}
