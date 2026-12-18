// مدخلات مدير المراجعة قبل تشغيل وكيل التخطيط.
//
// البيانات التاريخية تعرف ما حدث، ولا تعرف ما قيل في اجتماع تقييم المخاطر
// الأسبوع الماضي، ولا أن إدارةً تمرّ بإعادة هيكلة فلا تُراجَع هذه السنة.
// هذه اللوحة تُدخل تلك المعرفة — والمهم أن الاستثناء والإلزام والطاقة تذهب
// إلى محرّك الفحص نفسه لا إلى نصّ الأمر فحسب، فتصير قيوداً تُضبط لا رجاءً.
import { useState } from "react";
import { ChevronDown, ChevronUp, SlidersHorizontal, X, Info } from "lucide-react";
import type { PlannerDirectives } from "../../agents/planner";

const PLACEHOLDER = `مثال:
• اجتماع تقييم المخاطر (١٥ أكتوبر): اعتُمد رفع مخاطر المشتريات بعد ضعف الرقابة على أوامر التغيير.
• استبيان الإدارات: ثلاث إدارات أبلغت عن تحوّل أنظمتها إلى منصة جديدة خلال الربع الثاني.
• توجّه استراتيجي: التوسّع في المبادرات الثقافية يرفع مخاطر إدارة العقود.
• مخاطر مستجدّة: حادثة تسريب بيانات في الربع الثالث لم تُراجَع بعد.
• إدارة الموارد البشرية تمرّ بإعادة هيكلة — يُفضَّل تأجيل مراجعتها.`;

function Chips({
  label,
  hint,
  values,
  options,
  tone,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  values: string[];
  options: string[];
  tone: "rose" | "emerald";
  disabled: boolean;
  onChange: (v: string[]) => void;
}) {
  const [pick, setPick] = useState("");
  const free = options.filter((o) => !values.includes(o));
  const c =
    tone === "rose"
      ? { chip: "bg-rose-50 text-rose-800 border-rose-200", x: "hover:bg-rose-200/60" }
      : { chip: "bg-emerald-50 text-emerald-800 border-emerald-200", x: "hover:bg-emerald-200/60" };

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline gap-2">
        <span className="text-xs font-semibold text-slate-700">{label}</span>
        <span className="text-[11px] text-slate-400">{hint}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {values.map((v) => (
          <span
            key={v}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs ${c.chip}`}
          >
            {v}
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange(values.filter((x) => x !== v))}
              className={`rounded-full p-0.5 ${c.x} disabled:opacity-40`}
              aria-label={`إزالة ${v}`}
            >
              <X size={11} />
            </button>
          </span>
        ))}
        {free.length > 0 && (
          <select
            value={pick}
            disabled={disabled}
            onChange={(e) => {
              if (e.target.value) {
                onChange([...values, e.target.value]);
                setPick("");
              }
            }}
            className="bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-navy/20 disabled:opacity-50"
          >
            <option value="">{values.length ? "+ إدارة أخرى" : "+ اختر إدارة"}</option>
            {free.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

export function DirectivesForm({
  value,
  departments,
  disabled,
  onChange,
}: {
  value: PlannerDirectives;
  departments: string[];
  disabled: boolean;
  onChange: (d: PlannerDirectives) => void;
}) {
  const [open, setOpen] = useState(true);
  const set = <K extends keyof PlannerDirectives>(k: K, v: PlannerDirectives[K]) =>
    onChange({ ...value, [k]: v });

  const count =
    (value.notes.trim() ? 1 : 0) +
    value.excluded.length +
    value.mandatory.length +
    (value.capacityDays ? 1 : 0);

  return (
    <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 hover:bg-slate-50 text-right"
      >
        <span className="flex items-center gap-2">
          <SlidersHorizontal size={15} className="text-navy" />
          <span className="text-sm font-semibold text-slate-800">مدخلات مدير المراجعة</span>
          {count > 0 && (
            <span className="nums rounded-full bg-navy text-white text-[11px] px-2 py-0.5">
              {count}
            </span>
          )}
        </span>
        {open ? (
          <ChevronUp size={16} className="text-slate-400" />
        ) : (
          <ChevronDown size={16} className="text-slate-400" />
        )}
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-4 border-t border-slate-100 pt-3.5">
          <p className="flex items-start gap-2 text-[11px] text-slate-500 leading-relaxed">
            <Info size={13} className="shrink-0 mt-0.5 text-slate-400" />
            ما تكتبه هنا يقرؤه الوكيل قبل الصياغة. والاستثناء والإلزام والطاقة تدخل
            محرّك الفحص نفسه، فأي خطة تخالفها ترسب — سواء صاغها الوكيل أو عدّلتها
            أنت بعده.
          </p>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-700">
              اجتماعات تقييم المخاطر، الاستبيانات، التوجهات، والمخاطر المستجدّة
            </span>
            <textarea
              value={value.notes}
              disabled={disabled}
              onChange={(e) => set("notes", e.target.value)}
              rows={7}
              placeholder={PLACEHOLDER}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm leading-relaxed resize-y placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-navy/25 focus:border-navy/40 disabled:opacity-60"
            />
          </label>

          <div className="grid gap-4 md:grid-cols-2">
            <Chips
              label="إدارات مستثناة"
              hint="لن تُدرج لها أي عملية"
              values={value.excluded}
              options={departments.filter((d) => !value.mandatory.includes(d))}
              tone="rose"
              disabled={disabled}
              onChange={(v) => set("excluded", v)}
            />
            <Chips
              label="إدارات إلزامية"
              hint="يجب أن تظهر في الخطة"
              values={value.mandatory}
              options={departments.filter((d) => !value.excluded.includes(d))}
              tone="emerald"
              disabled={disabled}
              onChange={(v) => set("mandatory", v)}
            />
          </div>

          <label className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-slate-700">الطاقة المتاحة</span>
            <input
              type="number"
              min={0}
              step={10}
              value={value.capacityDays ?? ""}
              disabled={disabled}
              onChange={(e) =>
                set("capacityDays", e.target.value === "" ? null : Number(e.target.value))
              }
              placeholder="تُحسب تاريخياً"
              className="nums w-36 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm text-center placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-navy/25 disabled:opacity-60"
            />
            <span className="text-xs text-slate-500">
              يوم عمل — اتركه فارغاً ليحسبها من متوسط السنوات
            </span>
          </label>
        </div>
      )}
    </section>
  );
}
