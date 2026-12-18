// الخطة المقترحة بعد أن يسلّمها الوكيل: قابلة للتعديل، ومفحوصة بعد كل تعديل.
//
// الفكرة التي تجعل هذا أكثر من جدول: **نفس محرّك القيود الذي أدّب الوكيل
// يُدقّق الآن على الإنسان**. احذف مراجعة فيتحرّك عدّاد التغطية، ارفع مدّة
// فتضيق الطاقة، انقل عملية إلى ربع مزدحم فيُنبّهك التوزيع — فوراً، بلا نداء
// نموذج ولا انتظار.
//
// ويبقى أثر القرار ظاهراً: كل صف موسوم بمصدره (الوكيل / مُعدَّل / يدوي)،
// فمن يقرأ الخطة لاحقاً يعرف ما اقترحته الآلة وما غيّره مدير المراجعة.
import { useMemo, useRef, useState } from "react";
import {
  Trash2,
  Plus,
  RotateCcw,
  Undo2,
  FileSpreadsheet,
  CheckCircle2,
  ShieldAlert,
  CalendarRange,
} from "lucide-react";
import type { AuditDataByYear, AuditType, Quarter, RiskLevel } from "../../types/audit";
import { AUDIT_TYPES, QUARTERS, RISK_LEVELS } from "../../types/audit";
import type { FollowUpObservation } from "../../types/followup";
import type { PlannerDirectives, ProposedOp, ProposedPlan } from "../../agents/planner";
import { RISK_BANDS, validatePlan } from "../../agents/planner";
import { RISK_COLORS, TYPE_COLORS } from "../../utils/theme";

type Origin = "agent" | "manual";

interface Row extends ProposedOp {
  uid: string;
  origin: Origin;
}

const COLS = [
  { label: "#", w: 38, center: true },
  { label: "اسم العملية", w: 220 },
  { label: "النوع", w: 124, center: true },
  { label: "الإدارة", w: 176 },
  { label: "الخطر", w: 108, center: true },
  { label: "الدرجة", w: 78, center: true },
  { label: "الربع", w: 88, center: true },
  { label: "المدة", w: 78, center: true },
  { label: "مبرر الإدراج", w: 300 },
  { label: "المصدر", w: 92, center: true },
  { label: "", w: 46, center: true },
];

let seq = 0;
const uid = () => `r${++seq}`;

const CELL = "py-1.5 px-2 border-b border-s border-slate-100 align-top";
const BASE_INPUT =
  "w-full bg-transparent border border-transparent rounded-md px-1.5 py-1 text-sm " +
  "hover:border-slate-300 focus:bg-white focus:border-navy/40 focus:outline-none " +
  "focus:ring-1 focus:ring-navy/20 transition-colors";

function sameOp(a: ProposedOp, b: ProposedOp): boolean {
  return (
    a.name === b.name &&
    a.type === b.type &&
    a.department === b.department &&
    a.riskLevel === b.riskLevel &&
    a.riskScore === b.riskScore &&
    a.quarter === b.quarter &&
    a.plannedDuration === b.plannedDuration &&
    a.rationale === b.rationale
  );
}

function OriginBadge({ origin, edited }: { origin: Origin; edited: boolean }) {
  const c =
    origin === "manual"
      ? { t: "#7c2d12", b: "#ffedd5", label: "يدوي" }
      : edited
        ? { t: "#854d0e", b: "#fef3c7", label: "مُعدَّل" }
        : { t: "#475569", b: "#f1f5f9", label: "الوكيل" };
  return (
    <span
      className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap"
      style={{ color: c.t, backgroundColor: c.b }}
    >
      {c.label}
    </span>
  );
}

/** شريط استهلاك الطاقة — يتحرّك مع كل تعديل على المدد */
function CapacityBar({ used, available }: { used: number; available: number }) {
  const pct = available > 0 ? used / available : 0;
  const over = pct > 1;
  const color = over ? "#b41932" : pct > 0.9 ? "#ff9619" : "#91b9b4";
  return (
    <div className="space-y-1 min-w-[190px]">
      <div className="flex items-baseline justify-between gap-2 text-[11px]">
        <span className="text-slate-500">الطاقة المستهلكة</span>
        <span className="nums font-semibold" style={{ color: over ? color : "#334155" }}>
          {used} / {available} يوم
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${Math.min(pct, 1) * 100}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

function Distribution({
  title,
  entries,
}: {
  title: string;
  entries: { key: string; n: number; color: string }[];
}) {
  const total = entries.reduce((a, e) => a + e.n, 0) || 1;
  return (
    <div className="space-y-1 min-w-[190px]">
      <span className="text-[11px] text-slate-500">{title}</span>
      <div className="flex h-1.5 rounded-full overflow-hidden bg-slate-100">
        {entries.map((e) => (
          <div
            key={e.key}
            style={{ width: `${(e.n / total) * 100}%`, backgroundColor: e.color }}
            title={`${e.key}: ${e.n}`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
        {entries.map((e) => (
          <span key={e.key} className="inline-flex items-center gap-1">
            <i className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: e.color }} />
            {e.key} <b className="nums text-slate-700">{e.n}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

function toCsv(rows: Row[], base: Row[]): string {
  const head = [
    "رقم العملية",
    "اسم العملية",
    "نوع المراجعة",
    "الإدارة تحت المراجعة",
    "مستوى الخطورة",
    "درجة المخاطر",
    "الربع السنوي",
    "مدة التنفيذ المخططة",
    "مبرر الإدراج",
    "المصدر",
  ];
  const byUid = new Map(base.map((b) => [b.uid, b]));
  const body = rows.map((o, i) => {
    const orig = byUid.get(o.uid);
    const source =
      o.origin === "manual" ? "أُضيفت يدوياً" : orig && !sameOp(orig, o) ? "اقتراح الوكيل — مُعدَّل" : "اقتراح الوكيل";
    return [
      String(i + 1),
      o.name,
      o.type,
      o.department,
      o.riskLevel,
      String(o.riskScore),
      o.quarter,
      String(o.plannedDuration),
      o.rationale,
      source,
    ];
  });
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  // BOM حتى يفتح إكسل الملف بترميز UTF-8 فلا تظهر العربية مشوّهة
  return "﻿" + [head, ...body].map((r) => r.map(esc).join(",")).join("\r\n");
}

export function PlanEditor({
  plan,
  data,
  followUp,
  directives,
  targetYear,
  departments,
}: {
  plan: ProposedPlan;
  data: AuditDataByYear;
  followUp: FollowUpObservation[];
  directives: PlannerDirectives;
  targetYear: number;
  departments: string[];
}) {
  // لقطة اقتراح الوكيل — لا تتغيّر، وهي مرجع «ما الذي عدّلته»
  const [base] = useState<Row[]>(() =>
    plan.operations.map((o) => ({ ...o, uid: uid(), origin: "agent" as Origin }))
  );
  const [rows, setRows] = useState<Row[]>(base);
  const [past, setPast] = useState<Row[][]>([]);

  // الكتابة في حقل نصّي تُنتج تعديلاً لكل حرف. بلا تجميع يصير «تراجع» رجوعاً
  // حرفاً حرفاً، فنضمّ التعديلات المتتابعة على الحقل نفسه في خطوة واحدة.
  const lastEdit = useRef<{ tag: string; at: number } | null>(null);

  const apply = (next: Row[], tag?: string) => {
    const now = Date.now();
    const joins =
      tag && lastEdit.current?.tag === tag && now - lastEdit.current.at < 1200;
    if (!joins) setPast((p) => [...p.slice(-29), rows]);
    lastEdit.current = tag ? { tag, at: now } : null;
    setRows(next);
  };
  const undo = () => {
    setPast((p) => {
      if (!p.length) return p;
      setRows(p[p.length - 1]);
      return p.slice(0, -1);
    });
  };

  const patch = (id: string, f: Partial<ProposedOp>) =>
    apply(
      rows.map((r) => (r.uid === id ? { ...r, ...f } : r)),
      id + ":" + Object.keys(f)[0]
    );

  /** تغيير المستوى يجرّ الدرجة إلى نطاقه — وإلّا تناقض الصف مع نفسه */
  const setLevel = (id: string, level: RiskLevel) => {
    const [lo, hi] = RISK_BANDS[level];
    apply(
      rows.map((r) =>
        r.uid === id
          ? {
              ...r,
              riskLevel: level,
              riskScore: r.riskScore >= lo && r.riskScore <= hi ? r.riskScore : Math.round((lo + hi) / 2),
            }
          : r
      )
    );
  };

  const addRow = () => {
    const med =
      rows.length > 0
        ? Math.round(rows.reduce((a, r) => a + r.plannedDuration, 0) / rows.length)
        : 20;
    apply([
      ...rows,
      {
        uid: uid(),
        origin: "manual",
        name: "",
        type: AUDIT_TYPES[0],
        department: departments[0] ?? "",
        riskLevel: "متوسط",
        riskScore: 60,
        quarter: "Q1",
        plannedDuration: med || 20,
        rationale: "",
      },
    ]);
  };

  // الفحص الحيّ — نفس الدالة التي يستدعيها الوكيل، بنفس التوجيهات
  const check = useMemo(
    () => validatePlan(rows, data, followUp, targetYear, directives),
    [rows, data, followUp, targetYear, directives]
  );

  const baseByUid = useMemo(() => new Map(base.map((b) => [b.uid, b])), [base]);
  const diff = useMemo(() => {
    const live = new Set(rows.map((r) => r.uid));
    return {
      added: rows.filter((r) => r.origin === "manual").length,
      removed: base.filter((b) => !live.has(b.uid)).length,
      changed: rows.filter((r) => {
        const o = baseByUid.get(r.uid);
        return o ? !sameOp(o, r) : false;
      }).length,
    };
  }, [rows, base, baseByUid]);

  const totalDays = rows.reduce((a, r) => a + (r.plannedDuration || 0), 0);
  const capacity = Number(check.stats["الطاقة_المتاحة"] ?? 0);
  const dirty = diff.added + diff.removed + diff.changed > 0;

  return (
    <div className="space-y-3">
      {plan.summary && (
        <p className="text-sm text-slate-700 leading-relaxed bg-navy-50/50 border border-navy/10 rounded-xl p-3.5">
          {plan.summary}
        </p>
      )}

      {/* لوحة القيود الحيّة */}
      <div className="flex flex-wrap items-start gap-x-8 gap-y-3 border border-slate-200 rounded-xl bg-white px-4 py-3">
        <div className="space-y-1 min-w-[120px]">
          <span className="text-[11px] text-slate-500">عدد العمليات</span>
          <p className="nums text-xl font-bold text-navy leading-none">{rows.length}</p>
          <span className="text-[11px] text-slate-400 nums">
            المتوسط التاريخي {String(check.stats["متوسط_عدد_العمليات_تاريخياً"] ?? "—")}
          </span>
        </div>
        <div className="space-y-1 min-w-[110px]">
          <span className="text-[11px] text-slate-500">الإدارات المشمولة</span>
          <p className="nums text-xl font-bold text-navy leading-none">
            {new Set(rows.map((r) => r.department)).size}
          </p>
          <span className="text-[11px] text-slate-400 nums">من {departments.length}</span>
        </div>
        <CapacityBar used={totalDays} available={capacity} />
        <Distribution
          title="التوزيع على الأرباع"
          entries={QUARTERS.map((q, i) => ({
            key: q,
            n: rows.filter((r) => r.quarter === q).length,
            color: ["#0f2837", "#2f5d78", "#91b9b4", "#fac39b"][i],
          }))}
        />
        <Distribution
          title="التوزيع على الأنواع"
          entries={AUDIT_TYPES.map((t) => ({
            key: t,
            n: rows.filter((r) => r.type === t).length,
            color: TYPE_COLORS[t] ?? "#64748b",
          }))}
        />
      </div>

      {/* نتيجة الفحص الحيّة */}
      <div
        className={`flex items-start gap-2 text-xs rounded-lg p-3 border ${
          check.valid
            ? "text-emerald-900 bg-emerald-50 border-emerald-200"
            : "text-amber-900 bg-amber-50 border-amber-200"
        }`}
      >
        {check.valid ? (
          <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-700" />
        ) : (
          <ShieldAlert size={15} className="shrink-0 mt-0.5 text-amber-700" />
        )}
        <div>
          <p className="font-semibold">
            {check.valid
              ? "الخطة الحالية تجتاز فحص القيود"
              : `مخالفات في الخطة الحالية: ${check.violations.length}`}
          </p>
          {!check.valid && (
            <ul className="mt-1 space-y-0.5">
              {check.violations.map((v, i) => (
                <li key={i}>
                  <strong>[{v.rule}]</strong> {v.detail}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* أدوات التحرير */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={addRow}
          className="flex items-center gap-1.5 text-sm font-medium bg-navy text-white px-3 py-1.5 rounded-lg hover:bg-navy-700"
        >
          <Plus size={15} /> أضف مراجعة
        </button>
        <button
          onClick={() => downloadCsv(targetYear, rows, base)}
          className="flex items-center gap-1.5 text-sm bg-status-done text-white px-3 py-1.5 rounded-lg hover:brightness-95"
        >
          <FileSpreadsheet size={15} /> تصدير CSV
        </button>
        <button
          onClick={undo}
          disabled={!past.length}
          className="flex items-center gap-1.5 text-sm text-slate-600 border border-slate-300 px-3 py-1.5 rounded-lg hover:bg-slate-50 disabled:opacity-40"
        >
          <Undo2 size={14} /> تراجع
        </button>
        <button
          onClick={() => apply(base)}
          disabled={!dirty}
          className="flex items-center gap-1.5 text-sm text-slate-600 border border-slate-300 px-3 py-1.5 rounded-lg hover:bg-slate-50 disabled:opacity-40"
        >
          <RotateCcw size={14} /> استعادة اقتراح الوكيل
        </button>

        {dirty && (
          <span className="text-[11px] text-slate-500 nums">
            تعديلاتك: {diff.added > 0 && <b className="text-orange-700">+{diff.added} مضافة</b>}
            {diff.added > 0 && (diff.removed > 0 || diff.changed > 0) && " · "}
            {diff.removed > 0 && <b className="text-rose-700">−{diff.removed} محذوفة</b>}
            {diff.removed > 0 && diff.changed > 0 && " · "}
            {diff.changed > 0 && <b className="text-amber-700">{diff.changed} مُعدَّلة</b>}
          </span>
        )}
      </div>

      {/* الجدول */}
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full table-fixed text-sm border-separate border-spacing-0 min-w-[1350px]">
          <colgroup>
            {COLS.map((c, i) => (
              <col key={i} style={{ width: `${c.w}px` }} />
            ))}
          </colgroup>
          <thead>
            <tr className="bg-navy-50 text-navy text-xs">
              {COLS.map((c, i) => (
                <th
                  key={i}
                  className={`font-semibold py-2.5 px-2 border-b border-s border-slate-200 ${
                    c.center ? "text-center" : "text-right"
                  }`}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((o, i) => {
              const orig = baseByUid.get(o.uid);
              const edited = Boolean(orig && !sameOp(orig, o));
              const risk = RISK_COLORS[o.riskLevel] ?? { text: "#374151", bg: "#e5e7eb" };
              const [lo, hi] = RISK_BANDS[o.riskLevel] ?? [1, 100];
              const scoreOff = o.riskScore < lo || o.riskScore > hi;
              return (
                <tr key={o.uid} className={i % 2 ? "bg-slate-50/50" : "bg-white"}>
                  <td className={`${CELL} text-center`}>
                    <span className="nums text-slate-400">{i + 1}</span>
                  </td>

                  <td className={CELL}>
                    <input
                      value={o.name}
                      onChange={(e) => patch(o.uid, { name: e.target.value })}
                      placeholder="اسم العملية"
                      className={`${BASE_INPUT} font-medium text-slate-800 placeholder:text-slate-300 placeholder:font-normal`}
                    />
                  </td>

                  <td className={CELL}>
                    <select
                      value={o.type}
                      onChange={(e) => patch(o.uid, { type: e.target.value as AuditType })}
                      className={`${BASE_INPUT} cursor-pointer text-center font-medium`}
                      style={{ color: TYPE_COLORS[o.type] ?? "#475569" }}
                    >
                      {AUDIT_TYPES.map((t) => (
                        <option key={t} value={t} className="text-slate-800">
                          {t}
                        </option>
                      ))}
                    </select>
                  </td>

                  <td className={CELL}>
                    <input
                      list="plan-departments"
                      value={o.department}
                      onChange={(e) => patch(o.uid, { department: e.target.value })}
                      placeholder="الإدارة"
                      className={`${BASE_INPUT} text-slate-600 placeholder:text-slate-300`}
                    />
                  </td>

                  <td className={CELL}>
                    <select
                      value={o.riskLevel}
                      onChange={(e) => setLevel(o.uid, e.target.value as RiskLevel)}
                      className={`${BASE_INPUT} cursor-pointer text-center font-medium rounded-full`}
                      style={{ color: risk.text, backgroundColor: risk.bg }}
                    >
                      {RISK_LEVELS.map((l) => (
                        <option key={l} value={l} className="bg-white text-slate-800">
                          {l}
                        </option>
                      ))}
                    </select>
                  </td>

                  <td className={CELL}>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={o.riskScore || ""}
                      onChange={(e) => patch(o.uid, { riskScore: Number(e.target.value) })}
                      title={scoreOff ? `مستوى «${o.riskLevel}» يتطلب درجة بين ${lo} و${hi}` : undefined}
                      className={`${BASE_INPUT} nums text-center ${
                        scoreOff ? "text-rose-700 font-semibold border-rose-300 bg-rose-50" : "text-slate-700"
                      }`}
                    />
                  </td>

                  <td className={CELL}>
                    <select
                      value={o.quarter}
                      onChange={(e) => patch(o.uid, { quarter: e.target.value as Quarter })}
                      className={`${BASE_INPUT} nums cursor-pointer text-center text-slate-600`}
                    >
                      {QUARTERS.map((q) => (
                        <option key={q} value={q}>
                          {q}
                        </option>
                      ))}
                    </select>
                  </td>

                  <td className={CELL}>
                    <input
                      type="number"
                      min={1}
                      value={o.plannedDuration || ""}
                      onChange={(e) => patch(o.uid, { plannedDuration: Number(e.target.value) })}
                      className={`${BASE_INPUT} nums text-center text-slate-700`}
                    />
                  </td>

                  <td className={CELL}>
                    <textarea
                      value={o.rationale}
                      onChange={(e) => patch(o.uid, { rationale: e.target.value })}
                      rows={2}
                      placeholder="مبرر الإدراج"
                      className={`${BASE_INPUT} text-xs text-slate-500 leading-relaxed resize-y placeholder:text-slate-300`}
                    />
                  </td>

                  <td className={`${CELL} text-center`}>
                    <OriginBadge origin={o.origin} edited={edited} />
                  </td>

                  <td className={`${CELL} text-center`}>
                    <button
                      onClick={() => apply(rows.filter((r) => r.uid !== o.uid))}
                      title="احذف هذه المراجعة من الخطة"
                      className="p-1.5 rounded-md text-slate-300 hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              );
            })}

            {rows.length === 0 && (
              <tr>
                <td colSpan={COLS.length} className="py-8 text-center text-sm text-slate-400">
                  لا توجد عمليات في الخطة. اضغط «أضف مراجعة» أو استعد اقتراح الوكيل.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <datalist id="plan-departments">
        {departments.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>

      {plan.assumptions && (
        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
          <strong>الافتراضات والتحفظات: </strong>
          {plan.assumptions}
        </p>
      )}

      <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
        <CalendarRange size={12} />
        خطة مقترحة للمراجعة والاعتماد — التعديل هنا لا يمسّ ملف الخطة الأصلي، والتصدير يحمل مصدر كل صف.
      </p>
    </div>
  );
}

function downloadCsv(year: number, rows: Row[], base: Row[]) {
  const blob = new Blob([toCsv(rows, base)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `خطة_المراجعة_المقترحة_${year}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
