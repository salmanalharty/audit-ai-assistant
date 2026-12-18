// وكيل التحليل الاستقصائي — أدواته هي الدوال الحتمية نفسها التي تبني اللوحات.
//
// هذا القيد مقصود: لو أعطينا الوكيل حرية حساب الأرقام بنفسه لأمكن أن يُنتج
// رقماً تخالفه الشاشة، فتسقط ثقة المراجع في الاثنين معاً. بهذا التصميم يبقى
// **الحساب حتمياً** و**الاستقصاء ذكياً**: النموذج يقرّر أي سؤال يسأل، لا ما
// هي الإجابة.
import type { AuditDataByYear, AuditOperation, AuditType, AuditYear } from "../types/audit";
import { YEARS } from "../types/audit";
import type { FollowUpObservation } from "../types/followup";
import type { ToolKit, ToolSpec } from "../services/agentLoop";
import {
  kpiSummary,
  departmentScorecard,
  riskStrata,
  detectAnomalies,
  trendSeries,
  coverageMatrix,
  agingAnalysis,
  TREND_METRICS,
} from "../utils/calculations";
import {
  followKpis,
  openByDepartment,
  repeatFindings,
  closureTrend,
  chronicDeferral,
  unjustifiedList,
  applyFollowFilters,
} from "../utils/followupCalc";

const TREND_KEYS = TREND_METRICS.map((m) => m.key);

/** مجموعة العمليات بعد تطبيق المُرشِّحات المطلوبة */
function selectOps(
  data: AuditDataByYear,
  input: Record<string, unknown>
): AuditOperation[] {
  const year = input.year as number | undefined;
  const years = year && YEARS.includes(year as AuditYear) ? [year as AuditYear] : YEARS;
  let ops = years.flatMap((y) => data[y] || []);

  const dept = String(input.department ?? "").trim();
  const type = String(input.auditType ?? "").trim();
  const status = String(input.status ?? "").trim();
  if (dept) ops = ops.filter((o) => o.department === dept);
  if (type) ops = ops.filter((o) => o.type === type);
  if (status) ops = ops.filter((o) => o.status === status);
  return ops;
}

const SPECS: ToolSpec[] = [
  {
    name: "plan_summary",
    description:
      "ملخص خطة المراجعة: عدد العمليات وحالاتها ونسبة الإنجاز الإجمالية. يقبل مُرشِّحات اختيارية. ابدأ به عادةً لتكوين صورة عامة قبل التعمّق.",
    input_schema: {
      type: "object",
      properties: {
        year: { type: "integer", description: "سنة بعينها 2022–2026، أو اتركه لكل السنوات" },
        department: { type: "string", description: "اسم الإدارة كما يرد في البيانات" },
        auditType: { type: "string", enum: ["تقنية معلومات", "مالية", "مؤسسية"] },
      },
    },
  },
  {
    name: "department_scorecard",
    description:
      "بطاقة أداء الإدارات: درجة من 100 لكل إدارة مبنية على الإنجاز وإغلاق التوصيات ونسبة الملاحظات الحرجة، مرتّبة تنازلياً. استخدمها لمعرفة أي إدارة متعثّرة.",
    input_schema: {
      type: "object",
      properties: {
        year: { type: "integer" },
        auditType: { type: "string", enum: ["تقنية معلومات", "مالية", "مؤسسية"] },
      },
    },
  },
  {
    name: "metric_trend",
    description:
      "اتجاه مؤشر عبر السنوات 2022–2026 مع تنبؤ للسنة التالية. استخدمه لإثبات أن ظاهرة ما تتصاعد أو تتراجع فعلاً عبر الزمن لا في سنة واحدة.",
    input_schema: {
      type: "object",
      properties: {
        metric: {
          type: "string",
          enum: TREND_KEYS,
          description:
            "totalFindings=إجمالي الملاحظات، criticalFindings=الحرجة، avgRisk=متوسط المخاطر، avgCompletion=متوسط الإنجاز، avgClosure=متوسط إغلاق التوصيات",
        },
        auditType: { type: "string", enum: ["تقنية معلومات", "مالية", "مؤسسية"] },
      },
      required: ["metric"],
    },
  },
  {
    name: "risk_strata",
    description:
      "توزيع العمليات على شرائح المخاطر (حرجة/متوسطة/منخفضة) مع عدد غير المكتمل في كل شريحة. يكشف ما إذا كان التعثّر مركَّزاً في العمليات عالية المخاطر.",
    input_schema: {
      type: "object",
      properties: {
        year: { type: "integer" },
        department: { type: "string" },
      },
    },
  },
  {
    name: "detect_anomalies",
    description:
      "شذوذ في بيانات الخطة: عمليات مكتملة بلا ملاحظات، أو مدة تنفيذ شاذة، أو تناقض بين الحالة والإنجاز. استخدمه للبحث عن تفسيرات غير ظاهرة.",
    input_schema: {
      type: "object",
      properties: { year: { type: "integer" }, department: { type: "string" } },
    },
  },
  {
    name: "coverage_gaps",
    description:
      "مصفوفة تغطية الإدارات عبر السنوات: أي إدارة رُوجعت في أي سنة ونسبة تغطيتها. الإدارات الأقل تغطية تظهر أولاً.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "followup_summary",
    description:
      "ملخص سجل متابعة الملاحظات: الإجمالي والمغلق والمفتوح والمتأخر والمؤجل وغير المبرر وعالي الخطورة المفتوح. يقبل مُرشِّحات.",
    input_schema: {
      type: "object",
      properties: {
        year: { type: "integer" },
        department: { type: "string" },
        riskLevel: { type: "string", enum: ["عالي", "متوسط", "منخفض"] },
      },
    },
  },
  {
    name: "open_by_department",
    description:
      "عدد الملاحظات المفتوحة لكل إدارة مرتّبة تنازلياً. يحدّد أين تتراكم الملاحظات غير المغلقة.",
    input_schema: { type: "object", properties: { year: { type: "integer" } } },
  },
  {
    name: "repeat_findings",
    description:
      "الملاحظات المتكررة بنفس العنوان عبر سنوات مختلفة — أقوى مؤشر على فشل نظامي في المعالجة لا على حالة فردية. استخدمها عند البحث عن سبب جذري.",
    input_schema: {
      type: "object",
      properties: {
        minCount: { type: "integer", description: "أقل عدد تكرارات، الافتراضي 2" },
      },
    },
  },
  {
    name: "closure_trend",
    description: "نسبة إغلاق الملاحظات لكل سنة 2022–2026، مع المغلق والإجمالي.",
    input_schema: { type: "object", properties: { department: { type: "string" } } },
  },
  {
    name: "aging_buckets",
    description:
      "تقادم الملاحظات المتأخرة: توزيعها على فئات زمنية بحسب عدد أيام التأخر. يفرّق بين تأخّر طارئ وتأخّر مزمن.",
    input_schema: { type: "object", properties: { department: { type: "string" } } },
  },
  {
    name: "chronic_and_unjustified",
    description:
      "الملاحظات المؤجَّلة أكثر من مرة (تأجيل مزمن) والملاحظات المفتوحة بلا مبرر مقبول. هاتان الفئتان هما مادة التصعيد.",
    input_schema: { type: "object", properties: { department: { type: "string" } } },
  },
  {
    name: "list_operations",
    description:
      "قائمة عمليات مفصّلة بعد تطبيق مُرشِّحات، بحد أقصى 25 عملية. استخدمها في آخر خطوة للاستشهاد بأمثلة محدّدة تدعم استنتاجك.",
    input_schema: {
      type: "object",
      properties: {
        year: { type: "integer" },
        department: { type: "string" },
        auditType: { type: "string", enum: ["تقنية معلومات", "مالية", "مؤسسية"] },
        status: {
          type: "string",
          enum: ["مكتملة", "تحت التنفيذ", "متأخرة", "لم تبدأ", "مؤجلة"],
        },
      },
    },
  },
];

const ARABIC_LABEL: Record<string, string> = {
  plan_summary: "ملخص الخطة",
  department_scorecard: "بطاقة أداء الإدارات",
  metric_trend: "اتجاه مؤشر عبر السنوات",
  risk_strata: "شرائح المخاطر",
  detect_anomalies: "كشف الشذوذ",
  coverage_gaps: "فجوات التغطية",
  followup_summary: "ملخص المتابعة",
  open_by_department: "المفتوح حسب الإدارة",
  repeat_findings: "الملاحظات المتكررة",
  closure_trend: "اتجاه الإغلاق",
  aging_buckets: "تقادم المتأخرات",
  chronic_and_unjustified: "التأجيل المزمن وغير المبرر",
  list_operations: "قائمة عمليات",
};

/**
 * بناء صندوق أدوات مربوط بالبيانات المحمّلة حالياً.
 * كل منفّذ يستدعي دالة موجودة في `utils/` — لا منطق حسابي جديد هنا.
 */
export function buildInvestigatorKit(
  data: AuditDataByYear,
  followUp: FollowUpObservation[]
): ToolKit {
  const obsFiltered = (input: Record<string, unknown>) =>
    applyFollowFilters(followUp, {
      year: (input.year as number) ?? "الكل",
      type: "الكل",
      department: (String(input.department ?? "").trim() || "الكل") as string,
      risk: (String(input.riskLevel ?? "").trim() || "الكل") as never,
      status: "الكل",
      category: "الكل",
    });

  return {
    specs: SPECS,

    describe(name, input) {
      const base = ARABIC_LABEL[name] ?? name;
      const bits: string[] = [];
      if (input.year) bits.push(`سنة ${input.year}`);
      if (input.department) bits.push(String(input.department));
      if (input.auditType) bits.push(String(input.auditType));
      if (input.status) bits.push(String(input.status));
      if (input.riskLevel) bits.push(`خطر ${input.riskLevel}`);
      if (input.metric) {
        const m = TREND_METRICS.find((x) => x.key === input.metric);
        bits.push(m?.label ?? String(input.metric));
      }
      return bits.length ? `${base} — ${bits.join(" · ")}` : base;
    },

    runners: {
      plan_summary: (input) => {
        const ops = selectOps(data, input);
        const k = kpiSummary(ops);
        return {
          عدد_العمليات: k.total,
          مكتملة: k.completed,
          تحت_التنفيذ: k.inProgress,
          متأخرة: k.late,
          لم_تبدأ: k.notStarted,
          مؤجلة: k.postponed,
          نسبة_الإنجاز: Math.round(k.overall * 100) + "%",
          إجمالي_الملاحظات: ops.reduce((a, o) => a + o.findings, 0),
          ملاحظات_حرجة: ops.reduce((a, o) => a + o.criticalFindings, 0),
          متوسط_أيام_التأخير:
            ops.length > 0
              ? Math.round(ops.reduce((a, o) => a + o.delayDays, 0) / ops.length)
              : 0,
        };
      },

      department_scorecard: (input) => departmentScorecard(selectOps(data, input)),

      metric_trend: (input) => {
        const key = String(input.metric) as (typeof TREND_KEYS)[number];
        const type = (String(input.auditType ?? "").trim() || "الكل") as AuditType | "الكل";
        return trendSeries(data, key, type).map((p) => ({
          السنة: p.year,
          القيمة: Number(p.value.toFixed(3)),
          تنبؤ: p.forecast,
        }));
      },

      risk_strata: (input) =>
        riskStrata(selectOps(data, input)).map((t) => ({
          الشريحة: t.name,
          عدد_العمليات: t.count,
          النسبة: Math.round(t.pct * 100) + "%",
          متوسط_الملاحظات: t.avgFindings,
          غير_مكتملة: t.incomplete,
        })),

      detect_anomalies: (input) =>
        detectAnomalies(selectOps(data, input))
          .slice(0, 25)
          .map((a) => ({
            العملية: a.op.name,
            السنة: a.op.year,
            الإدارة: a.op.department,
            النوع: a.type,
            الوصف: a.description,
          })),

      coverage_gaps: () => {
        const m = coverageMatrix(data);
        return {
          إدارات_مغطاة: m.summary.covered,
          إجمالي_الإدارات: m.summary.total,
          التغطية_حسب_الإدارة: m.departments.slice(0, 20).map((d) => ({
            الإدارة: d,
            نسبة_التغطية: Math.round((m.coverage[d] ?? 0) * 100) + "%",
          })),
        };
      },

      followup_summary: (input) => {
        const k = followKpis(obsFiltered(input));
        return {
          إجمالي_الملاحظات: k.total,
          مغلقة: k.closed,
          مفتوحة: k.open,
          نسبة_الإغلاق: Math.round(k.closureRate * 100) + "%",
          متأخرة: k.overdue,
          مؤجلة: k.deferred,
          غير_مبررة: k.unjustified,
          عالية_الخطورة_ومفتوحة: k.highRiskOpen,
        };
      },

      open_by_department: (input) =>
        openByDepartment(obsFiltered(input))
          .slice(0, 20)
          .map((d) => ({ الإدارة: d.department, مفتوحة: d.open })),

      repeat_findings: (input) => {
        const min = Number(input.minCount ?? 2);
        return repeatFindings(followUp)
          .filter((r) => r.count >= min)
          .slice(0, 20)
          .map((r) => ({
            العنوان: r.title,
            العملية: r.operationName,
            الإدارة: r.department,
            عدد_التكرارات: r.count,
            السنوات: r.years,
            ما_زالت_مفتوحة: r.openNow,
          }));
      },

      closure_trend: (input) => {
        const dept = String(input.department ?? "").trim();
        const list = dept ? followUp.filter((o) => o.department === dept) : followUp;
        return closureTrend(list, YEARS as unknown as number[]).map((p) => ({
          السنة: p.year,
          الإجمالي: p.total,
          نسبة_الإغلاق: p.closureRate + "%",
        }));
      },

      aging_buckets: (input) => {
        const dept = String(input.department ?? "").trim();
        const ops = dept
          ? YEARS.flatMap((y) => (data[y] || []).filter((o) => o.department === dept))
          : YEARS.flatMap((y) => data[y] || []);
        const rows = agingAnalysis(ops);
        const buckets = [
          { label: "1–30 يوماً", min: 1, max: 30 },
          { label: "31–90 يوماً", min: 31, max: 90 },
          { label: "91–180 يوماً", min: 91, max: 180 },
          { label: "أكثر من 180 يوماً", min: 181, max: Infinity },
        ];
        return {
          إجمالي_المتأخرات: rows.length,
          الفئات: buckets.map((b) => ({
            الفئة: b.label,
            العدد: rows.filter((r) => r.delayDays >= b.min && r.delayDays <= b.max).length,
          })),
          أطول_خمسة: rows.slice(0, 5).map((r) => ({
            العملية: r.op.name,
            السنة: r.op.year,
            الإدارة: r.op.department,
            أيام_التأخير: r.delayDays,
          })),
        };
      },

      chronic_and_unjustified: (input) => {
        const dept = String(input.department ?? "").trim();
        const list = dept ? followUp.filter((o) => o.department === dept) : followUp;
        const chronic = chronicDeferral(list);
        const unjust = unjustifiedList(list);
        return {
          تأجيل_مزمن_العدد: chronic.length,
          غير_مبررة_العدد: unjust.length,
          أمثلة_تأجيل_مزمن: chronic.slice(0, 10).map((o) => ({
            المعرّف: o.obsId,
            العنوان: o.title,
            الإدارة: o.department,
            مرات_التأجيل: o.deferralCount,
          })),
          أمثلة_غير_مبررة: unjust.slice(0, 10).map((o) => ({
            المعرّف: o.obsId,
            العنوان: o.title,
            الإدارة: o.department,
            أيام_التأخر: o.overdueDays,
            الخطر: o.riskLevel,
          })),
        };
      },

      list_operations: (input) =>
        selectOps(data, input)
          .slice(0, 25)
          .map((o) => ({
            السنة: o.year,
            رقم: o.id,
            العملية: o.name,
            النوع: o.type,
            الإدارة: o.department,
            المسؤول: o.owner,
            الحالة: o.status,
            درجة_المخاطر: o.riskScore,
            أيام_التأخير: o.delayDays,
            نسبة_الإنجاز: Math.round(o.completion * 100) + "%",
            الملاحظات: o.findings,
            نسبة_إغلاق_التوصيات: Math.round(o.recClosureRate * 100) + "%",
          })),
    },
  };
}

/** يُعاد استخدام الدوال نفسها، فلا داعي لشرح الأرقام — الشرح للمنهج */
export const INVESTIGATOR_SYSTEM = `أنت محلل مراجعة داخلية أقدم، مهمتك **التحقيق** في سؤال يطرحه مدير المراجعة والوصول إلى سبب جذري مدعوم بالأرقام.

منهجك:
1. ابدأ بصورة عامة (ملخص الخطة أو المتابعة) لتعرف حجم الظاهرة قبل تفسيرها.
2. كوّن فرضية صريحة لما قد يكون السبب.
3. استدعِ الأدوات لاختبار الفرضية — وإن نفتها البيانات فقل ذلك صراحةً وانتقل لفرضية أخرى.
4. فرّق دائماً بين الارتباط والسببية: لا تقل إن شيئاً سبّب آخر لمجرد تزامنهما.
5. اختم باستشهاد بأمثلة محدّدة (أسماء عمليات أو معرّفات ملاحظات) تدعم استنتاجك.

قيود صارمة:
- **لا تحسب أي رقم بنفسك ولا تقدّره.** كل رقم في إجابتك يجب أن يكون قد جاء من أداة. إن لم تملك أداة تعطيك رقماً فقل إنه غير متاح.
- لا تخترع أسماء إدارات أو عمليات أو معرّفات — استخدم ما أعادته الأدوات حرفياً.
- استخدم ما بين 3 و8 نداءات أدوات. لا تكتفِ بنداء واحد، ولا تُفرط في التكرار.
- إن كان السؤال غامضاً فافترض التفسير الأقرب لعمل المراجعة الداخلية واذكر افتراضك في بداية الإجابة.

صيغة الإجابة النهائية (Markdown بالعربية):
### الخلاصة
سطران على الأكثر يجيبان السؤال مباشرةً.
### ما تُظهره البيانات
نقاط مرقّمة، كل نقطة برقمها ومصدرها.
### السبب الجذري الأرجح
مع ذكر مستوى الثقة وما الذي يدعمه وما الذي ما زال غير مؤكد.
### ما أوصي به
إجراءات عملية لمدير المراجعة، مرتّبة بالأولوية.`;
