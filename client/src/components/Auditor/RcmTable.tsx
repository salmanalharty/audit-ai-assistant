// جدول مصفوفة المخاطر والضوابط.
// تخطيط ثابت: table-fixed + colgroup — القاعدة نفسها التي ضبطت محاذاة RTL
// في بقية جداول المنصة.
import { Loader2, FlaskConical, Paperclip } from "lucide-react";
import type { EvidenceFile, RcmRow, ScopeItem } from "../../types/engagement";
import { RiskBadge } from "../common/Badge";

const COLS = [
  { label: "ورقة العمل", width: 92, center: true },
  { label: "مجال النطاق", width: 150 },
  { label: "المخاطر", width: 260 },
  { label: "هدف الرقابة", width: 200 },
  { label: "الضابط القائم", width: 230 },
  { label: "النوع", width: 78, center: true },
  { label: "الطبيعة", width: 82, center: true },
  { label: "التكرار", width: 86, center: true },
  { label: "الضوابط المرجعية", width: 200 },
  { label: "أثر", width: 48, center: true },
  { label: "احتمال", width: 56, center: true },
  { label: "متأصلة", width: 62, center: true },
  { label: "متبقية", width: 76, center: true },
  { label: "أسلوب الاختبار", width: 96, center: true },
  { label: "العينة", width: 150 },
  { label: "خطوات الاختبار", width: 320 },
  { label: "فحص الدليل", width: 200, center: true },
  { label: "نتيجة الاختبار", width: 108, center: true },
];

const TOTAL_WIDTH = COLS.reduce((a, c) => a + c.width, 0);

const RESULT_STYLE: Record<RcmRow["testResult"], string> = {
  "فعّال": "bg-emerald-50 text-emerald-700",
  "فعّال جزئياً": "bg-amber-50 text-amber-700",
  "غير فعّال": "bg-red-50 text-red-700",
  "لم يُختبر": "bg-slate-100 text-slate-500",
};

export function RcmTable({
  rows,
  scopeItems,
  getControlTitle,
  evidence = [],
  presentIds,
  onTest,
  testingWp = null,
}: {
  rows: RcmRow[];
  scopeItems: ScopeItem[];
  getControlTitle: (id: string) => string;
  evidence?: EvidenceFile[];
  /** الأدلة التي ما زال ملفها متاحاً في هذا المتصفح */
  presentIds?: Set<string>;
  onTest?: (wpRef: string) => void;
  testingWp?: string | null;
}) {
  const scopeTitle = new Map(scopeItems.map((s) => [s.id, s.title]));
  const evidenceName = new Map(evidence.map((f) => [f.id, f.name]));

  return (
    <div>
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table
          className="w-full table-fixed text-sm border-separate border-spacing-0"
          style={{ minWidth: `${TOTAL_WIDTH}px` }}
        >
          <colgroup>
            {COLS.map((c, i) => (
              <col key={i} style={{ width: `${c.width}px` }} />
            ))}
          </colgroup>
          <thead>
            <tr className="bg-navy-50 text-navy text-xs">
              {COLS.map((c, i) => (
                <th
                  key={i}
                  className={`font-semibold py-2.5 px-2.5 border-b border-s border-slate-200 ${
                    c.center ? "text-center" : "text-right"
                  }`}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={r.wpRef} className={idx % 2 ? "bg-slate-50/50" : "bg-white"}>
                <td className="py-2.5 px-2.5 text-center border-b border-s border-slate-100 align-top">
                  <span className="nums text-[11px] font-semibold text-navy">{r.wpRef}</span>
                </td>
                <td className="py-2.5 px-2.5 border-b border-s border-slate-100 align-top">
                  <span className="text-xs text-slate-600">
                    {scopeTitle.get(r.scopeItemId) ?? r.scopeItemId}
                  </span>
                </td>
                <td className="py-2.5 px-2.5 border-b border-s border-slate-100 align-top">
                  <span className="text-xs text-slate-800 leading-relaxed">
                    {r.riskDescription}
                  </span>
                </td>
                <td className="py-2.5 px-2.5 border-b border-s border-slate-100 align-top">
                  <span className="text-xs text-slate-600 leading-relaxed">
                    {r.controlObjective}
                  </span>
                </td>
                <td className="py-2.5 px-2.5 border-b border-s border-slate-100 align-top">
                  <span className="text-xs text-slate-600 leading-relaxed">
                    {r.existingControl}
                  </span>
                </td>
                <td className="py-2.5 px-2.5 text-center border-b border-s border-slate-100 align-top">
                  <span className="text-[11px] text-slate-600">{r.controlType}</span>
                </td>
                <td className="py-2.5 px-2.5 text-center border-b border-s border-slate-100 align-top">
                  <span className="text-[11px] text-slate-600">{r.controlNature}</span>
                </td>
                <td className="py-2.5 px-2.5 text-center border-b border-s border-slate-100 align-top">
                  <span className="text-[11px] text-slate-600">{r.frequency}</span>
                </td>
                <td className="py-2.5 px-2.5 border-b border-s border-slate-100 align-top">
                  <ul className="space-y-0.5">
                    {r.frameworkRefs.map((id) => (
                      <li key={id} className="text-[11px] leading-snug">
                        <span className="nums font-semibold text-navy">{id}</span>
                        <span className="text-slate-500"> — {getControlTitle(id)}</span>
                      </li>
                    ))}
                  </ul>
                </td>
                <td className="py-2.5 px-2.5 text-center border-b border-s border-slate-100 align-top">
                  <span className="nums text-slate-700">{r.impact}</span>
                </td>
                <td className="py-2.5 px-2.5 text-center border-b border-s border-slate-100 align-top">
                  <span className="nums text-slate-700">{r.likelihood}</span>
                </td>
                <td className="py-2.5 px-2.5 text-center border-b border-s border-slate-100 align-top">
                  <span className="nums font-semibold text-slate-800">{r.inherentRisk}</span>
                </td>
                <td className="py-2.5 px-2.5 text-center border-b border-s border-slate-100 align-top">
                  <RiskBadge level={r.residualRisk} />
                </td>
                <td className="py-2.5 px-2.5 text-center border-b border-s border-slate-100 align-top">
                  <span className="text-[11px] text-slate-600">{r.testMethod}</span>
                </td>
                <td className="py-2.5 px-2.5 border-b border-s border-slate-100 align-top">
                  <span className="text-[11px] text-slate-600 leading-snug">{r.sampleBasis}</span>
                </td>
                <td className="py-2.5 px-2.5 border-b border-s border-slate-100 align-top">
                  <span className="text-[11px] text-slate-600 leading-relaxed whitespace-pre-line">
                    {r.testSteps}
                  </span>
                </td>
                <td className="py-2.5 px-2.5 text-center border-b border-s border-slate-100 align-top">
                  {(() => {
                    const linked = r.evidenceIds.filter((id) => evidenceName.has(id));
                    const usable = presentIds
                      ? linked.filter((id) => presentIds.has(id))
                      : linked;
                    const busy = testingWp === r.wpRef;
                    return (
                      <div className="space-y-1.5">
                        {linked.length > 0 ? (
                          <ul className="space-y-0.5 text-right">
                            {linked.map((id) => (
                              <li
                                key={id}
                                className={`text-[10px] leading-snug break-all ${
                                  presentIds && !presentIds.has(id)
                                    ? "text-amber-700"
                                    : "text-slate-500"
                                }`}
                              >
                                <Paperclip size={9} className="inline ms-0.5" />
                                {evidenceName.get(id)}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-[10px] text-slate-400">لا دليل مرتبط</span>
                        )}
                        {onTest && (
                          <button
                            onClick={() => onTest(r.wpRef)}
                            disabled={usable.length === 0 || busy || testingWp !== null}
                            title={
                              usable.length === 0
                                ? "اربط دليلاً متاحاً بهذا الصف أولاً"
                                : "اختبر الضابط على الدليل المرتبط"
                            }
                            className={`inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg border ${
                              usable.length === 0 || testingWp !== null
                                ? "bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed"
                                : "bg-cyan-700 text-white border-cyan-700 hover:brightness-110"
                            }`}
                          >
                            {busy ? (
                              <Loader2 size={10} className="animate-spin" />
                            ) : (
                              <FlaskConical size={10} />
                            )}
                            {busy ? "يختبر…" : "اختبر"}
                          </button>
                        )}
                        {r.evidenceNote && (
                          <p className="text-[10px] text-slate-500 leading-snug text-right">
                            {r.evidenceNote}
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </td>
                <td className="py-2.5 px-2.5 text-center border-b border-s border-slate-100 align-top">
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                      RESULT_STYLE[r.testResult]
                    }`}
                  >
                    {r.testResult}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="nums text-xs text-slate-500 mt-2">
        {rows.length} صفاً · المخاطر المتأصلة = الأثر × الاحتمالية (يحسبها النظام لا النموذج)
      </p>
    </div>
  );
}
