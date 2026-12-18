// إصدار التقرير ودفع ملاحظاته إلى سجل المتابعة.
//
// الدفع إلى المتابعة هو ما يُغلق دورة حياة المنصة: خطة (وكيل التخطيط) ←
// تنفيذ المراجعة (المراجع الوكيل) ← ملاحظات ← متابعة وإغلاق ← فحص أدلة
// الإغلاق. ويُعاد استخدام نفس مسار «الملاحظات المستوردة» الذي بنيناه
// لاستخراج PDF، فلا طبقة تخزين جديدة.
import { useState } from "react";
import {
  FileCheck2,
  Loader2,
  Printer,
  AlertTriangle,
  CheckCircle2,
  ArrowLeftRight,
  Play,
} from "lucide-react";
import type { Engagement, Observation } from "../../types/engagement";
import type { FollowUpObservation } from "../../types/followup";
import { reportFacts } from "../../agents/reporter";
import { buildReporterKit, reporterSystem } from "../../agents/reporter";
import { runToolAgent } from "../../services/agentLoop";
import type { AgentStep } from "../../services/agentLoop";
import { useEngagementStore } from "../../store/engagementStore";
import { useActionsStore } from "../../store/actionsStore";
import { dateToQuarterLabel, nextQuarterEnd } from "../../utils/workflow";
import { printReport } from "../../utils/reportExport";
import { AgentTrace } from "../Agents/AgentTrace";
import { RiskBadge } from "../common/Badge";
import { formatLocalDate } from "../../utils/format";

/** تحويل ملاحظة التقرير إلى ملاحظة متابعة — بنفس شكل الملاحظات المستوردة */
function toFollowUp(
  o: Observation,
  e: Engagement,
  seq: number,
  today: Date
): FollowUpObservation {
  const due = dateToQuarterLabel(nextQuarterEnd(today));
  return {
    obsId: `OBS-${e.operationYear}-I${String(seq).padStart(3, "0")}`,
    year: e.operationYear,
    operationNo: 0,
    operationName: e.operationName,
    auditType: e.auditType,
    department: e.department,
    title: o.title,
    recommendation: o.recommendation,
    riskLevel: o.severity,
    plannedDate: due,
    status: "لم تغلق",
    followUpCategory: "ضمن المهلة",
    progress: 0,
    deferralCount: 0,
    overdueDays: 0,
    justification: "—",
    newClosureDate: "—",
    responsible: e.owner,
    email: "",
  };
}

export function ReportPanel({ engagement }: { engagement: Engagement }) {
  const setReport = useEngagementStore((s) => s.setReport);
  const markPushed = useEngagementStore((s) => s.markPushed);
  const addImported = useActionsStore((s) => s.addImported);
  const imported = useActionsStore((s) => s.imported);

  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [pushCount, setPushCount] = useState(0);

  const f = reportFacts(engagement);
  const report = engagement.report;
  const untested = f.byResult["لم يُختبر"];

  async function generate() {
    setRunning(true);
    setError(null);
    setSteps([]);
    setSeconds(0);
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);

    let delivered = false;
    try {
      const kit = buildReporterKit((prose) => {
        delivered = true;
        setReport(engagement.id, {
          generatedISO: new Date().toISOString(),
          executiveSummary: prose.executiveSummary,
          overallConclusion: prose.overallConclusion,
          pushedToFollowUpISO: engagement.report?.pushedToFollowUpISO ?? null,
        });
      });
      const r = await runToolAgent({
        system: reporterSystem(engagement),
        question: `اكتب نثر تقرير المراجعة لعملية «${engagement.operationName}».`,
        kit,
        maxSteps: 4,
        maxTokens: 3000,
        onStep: setSteps,
      });
      if (r.stoppedBy === "error") setError(r.error ?? "تعذّر تشغيل الوكيل.");
      else if (!delivered) setError("لم يُسلّم الوكيل نثر التقرير. أعد المحاولة.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطأ غير متوقع.");
    } finally {
      window.clearInterval(timer);
      setRunning(false);
    }
  }

  /** دفع الملاحظات إلى سجل المتابعة — مرة واحدة، ويُمنع التكرار بختم الوقت */
  function pushToFollowUp() {
    if (!report || report.pushedToFollowUpISO) return;
    const today = new Date();
    const re = new RegExp(`^OBS-${engagement.operationYear}-I(\\d+)$`);
    let seq = imported.reduce((max, o) => {
      const m = re.exec(o.obsId);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);

    const converted = engagement.observations.map((o) =>
      toFollowUp(o, engagement, ++seq, today)
    );
    if (converted.length === 0) return;

    // بلا علامتَي اقتباس هنا: addImported يضعهما بنفسه، فتتضاعف
    addImported(converted, `تقرير مراجعة ${engagement.operationName}`);
    markPushed(engagement.id);
    setPushCount(converted.length);
  }

  if (engagement.rcm.length === 0) return null;

  return (
    <div className="space-y-3.5">
      <div className="flex items-center gap-4 flex-wrap text-xs text-slate-600">
        <span className="nums">
          أوراق العمل <strong>{f.total}</strong> · المُختبَر <strong>{f.testedCount}</strong>
        </span>
        <span className="nums text-emerald-700">فعّال {f.byResult["فعّال"]}</span>
        <span className="nums text-amber-700">جزئياً {f.byResult["فعّال جزئياً"]}</span>
        <span className="nums text-red-700">غير فعّال {f.byResult["غير فعّال"]}</span>
        <span className="nums text-slate-500">لم يُختبر {untested}</span>
        <span className="nums">
          الملاحظات <strong>{engagement.observations.length}</strong>
        </span>
      </div>

      {untested > 0 && (
        <p className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
          <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-700" />
          <span>
            <strong>قيد على نطاق العمل:</strong> {untested} ورقة عمل لم تُختبر لعدم توفّر أدلة.
            سيُذكر ذلك صراحةً في التقرير بوصفه حدّاً على شمول الرأي — ولن يُعدّ غيابها نتيجةً
            إيجابية.
          </span>
        </p>
      )}

      {error && (
        <p className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          {error}
        </p>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() => void generate()}
          disabled={running}
          className="flex items-center gap-1.5 text-sm font-medium bg-navy text-white px-4 py-2 rounded-lg hover:bg-navy-700 disabled:opacity-50"
        >
          {running ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
          {running ? "يصوغ التقرير…" : report ? "أعد صياغة التقرير" : "أصدر التقرير"}
        </button>

        {report && (
          <>
            <button
              onClick={() => printReport(engagement)}
              className="flex items-center gap-1.5 text-sm bg-status-done text-white px-3 py-2 rounded-lg hover:brightness-95"
            >
              <Printer size={15} /> طباعة / PDF
            </button>
            <button
              onClick={pushToFollowUp}
              disabled={
                Boolean(report.pushedToFollowUpISO) || engagement.observations.length === 0
              }
              title={
                report.pushedToFollowUpISO
                  ? "دُفعت الملاحظات سابقاً"
                  : "إضافة الملاحظات إلى سجل المتابعة والإجراءات التصحيحية"
              }
              className={`flex items-center gap-1.5 text-sm px-3 py-2 rounded-lg ${
                report.pushedToFollowUpISO
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default"
                  : "bg-accent-600 text-white hover:brightness-110 disabled:opacity-50"
              }`}
            >
              {report.pushedToFollowUpISO ? (
                <CheckCircle2 size={15} />
              ) : (
                <ArrowLeftRight size={15} />
              )}
              {report.pushedToFollowUpISO
                ? "دُفعت إلى المتابعة"
                : `ادفع ${engagement.observations.length} ملاحظة إلى المتابعة`}
            </button>
          </>
        )}
      </div>

      <AgentTrace steps={steps} seconds={seconds} title="مسار صياغة التقرير" />

      {pushCount > 0 && (
        <p className="flex items-start gap-2 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
          <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-emerald-700" />
          أُضيفت <strong className="nums">{pushCount}</strong> ملاحظة إلى سجل المتابعة وصفحة
          الإجراءات التصحيحية — تجدها هناك بشارة «مستوردة» ومعها حدث في سجل التدقيق. بهذا تكتمل
          دورة الحياة: من الخطة إلى الإغلاق.
        </p>
      )}

      {report && (
        <div className="border border-slate-200 rounded-xl p-5 bg-white space-y-4">
          <div className="flex items-start justify-between gap-2 flex-wrap border-b border-slate-100 pb-3">
            <div>
              <p className="text-base font-bold text-navy">تقرير المراجعة الداخلية</p>
              <p className="nums text-xs text-slate-500">
                {engagement.operationName} — {engagement.operationYear} · صدر{" "}
                {formatLocalDate(new Date(report.generatedISO))}
              </p>
            </div>
            <FileCheck2 size={18} className="text-accent" />
          </div>

          <div>
            <p className="text-sm font-semibold text-navy mb-1">الملخص التنفيذي</p>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {report.executiveSummary}
            </p>
          </div>

          <div>
            <p className="text-sm font-semibold text-navy mb-1.5">
              الملاحظات والتوصيات ({engagement.observations.length})
            </p>
            <div className="space-y-2.5">
              {engagement.observations.map((o, i) => (
                <div key={o.id} className="border border-slate-200 rounded-lg p-3">
                  <div className="flex items-start justify-between gap-2 flex-wrap mb-1">
                    <p className="text-sm font-semibold text-slate-800">
                      <span className="nums text-slate-400">{i + 1}. </span>
                      {o.title}
                    </p>
                    <RiskBadge level={o.severity} />
                  </div>
                  <p className="nums text-[11px] text-slate-400 mb-1.5">ورقة العمل {o.wpRef}</p>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    <strong>ملخص الملاحظة: </strong>
                    {o.condition}
                  </p>
                  <p className="text-xs text-slate-700 leading-relaxed mt-1">
                    <strong>الأثر: </strong>
                    {o.effect}
                  </p>
                  <p className="text-xs text-slate-700 leading-relaxed mt-1">
                    <strong>التوصية: </strong>
                    {o.recommendation}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div>
            <p className="text-sm font-semibold text-navy mb-1">رأي المراجعة</p>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {report.overallConclusion}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
