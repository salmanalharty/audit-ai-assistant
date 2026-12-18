// مسودة الملاحظات — تتكوّن أثناء العمل الميداني لا بعده.
//
// كل ملاحظة تحمل مرجع ورقة العمل التي نشأت منها، فيبقى التتبّع كاملاً:
// ملاحظة ← ورقة عمل ← مخاطرة ← مجال نطاق ← خطوة عملية. وهذا ما يُسأل عنه
// المراجع حين تعترض الإدارة على ملاحظة.
import { FileWarning, ShieldAlert, CheckCircle2 } from "lucide-react";
import type { Observation } from "../../types/engagement";
import { reviewObservation } from "../../services/controlTestApi";
import { RiskBadge } from "../common/Badge";

const ELEMENT_LABEL: [keyof Observation, string][] = [
  ["condition", "الحالة"],
  ["criteria", "المعيار"],
  ["cause", "السبب"],
  ["effect", "الأثر"],
  ["recommendation", "التوصية"],
];

/** صف صدر فيه حكم سلبي ولم تُصَغ له ملاحظة — نقص في الرد لا حالة سليمة. */
export type ObservationGap = { wpRef: string; verdict: string };

/** تحذير دائم مشتقّ من البيانات: لا يُمسح مع الاختبار التالي ولا يمكن تفويته. */
function GapWarning({ gaps }: { gaps: ObservationGap[] }) {
  if (gaps.length === 0) return null;
  return (
    <div className="border border-status-late/40 bg-status-late/5 rounded-xl p-4 space-y-2">
      <p className="flex items-center gap-2 text-sm font-semibold text-status-late">
        <ShieldAlert size={15} />
        {gaps.length} صف صدر فيه حكم سلبي دون صياغة ملاحظة
      </p>
      <ul className="space-y-1 text-xs text-slate-600">
        {gaps.map((g) => (
          <li key={g.wpRef} className="nums">
            <span className="font-medium text-slate-800">{g.wpRef}</span> — الحكم «{g.verdict}»
            والملاحظة مفقودة.
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-500">
        رد النموذج ناقص لا نتيجة اختبار سليمة. أعِد اختبار هذه الصفوف قبل إصدار التقرير — فالتقرير
        الذي يُصدر الآن سيُسقط هذه الملاحظات.
      </p>
    </div>
  );
}

export function ObservationsPanel({
  observations,
  gaps = [],
}: {
  observations: Observation[];
  gaps?: ObservationGap[];
}) {
  if (observations.length === 0) {
    return (
      <div className="space-y-3">
        <GapWarning gaps={gaps} />
        <p className="flex items-center gap-2 text-xs text-slate-500">
          <CheckCircle2 size={14} className="text-status-done" />
          لا ملاحظات بعد — تُضاف تلقائياً عند أي اختبار نتيجته «غير فعّال» أو «فعّال جزئياً».
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <GapWarning gaps={gaps} />
      <p className="nums text-xs text-slate-500">
        {observations.length} ملاحظة · شدّة كل ملاحظة مشتقّة من المخاطر المتبقية في صفها، لا من
        تقدير النموذج.
      </p>

      {observations.map((o) => {
        const issues = reviewObservation(o);
        return (
          <div key={o.id} className="border border-slate-200 rounded-xl p-4 bg-white space-y-2.5">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="flex items-start gap-2 min-w-0">
                <FileWarning size={16} className="shrink-0 mt-0.5 text-amber-600" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-navy">{o.title}</p>
                  <p className="nums text-[11px] text-slate-500">ورقة العمل {o.wpRef}</p>
                </div>
              </div>
              <RiskBadge level={o.severity} />
            </div>

            <dl className="space-y-1.5">
              {ELEMENT_LABEL.map(([key, label]) => (
                <div key={key} className="text-xs leading-relaxed">
                  <dt className="inline font-semibold text-slate-600">{label}: </dt>
                  <dd className="inline text-slate-700">
                    {String(o[key] ?? "") || <span className="text-red-600">— غائب —</span>}
                  </dd>
                </div>
              ))}
            </dl>

            {issues.length > 0 ? (
              <div className="flex items-start gap-2 text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                <ShieldAlert size={13} className="shrink-0 mt-0.5 text-amber-700" />
                <div>
                  <p className="font-semibold">ضبط الجودة رصد {issues.length} نقصاً</p>
                  <ul className="mt-0.5 space-y-0.5">
                    {issues.map((x, i) => (
                      <li key={i}>{x.detail}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <p className="flex items-center gap-1.5 text-[11px] text-emerald-800">
                <CheckCircle2 size={12} />
                اجتازت ضبط الجودة — العناصر الخمسة مكتملة والحالة مكمّمة
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
