// لوحة وكيل التحليل الاستقصائي.
//
// الفرق الظاهر للمستخدم عن بقية المنصة: لا يعرف أحد — ولا الوكيل نفسه —
// كم خطوة سيحتاج قبل أن يبدأ. ولذلك تُعرض الخطوات **وهي تحدث**، فيبقى مسار
// الاستدلال مكشوفاً وقابلاً للمراجعة بدل أن يكون صندوقاً أسود.
import { useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Search, Loader2, AlertTriangle, Printer, RotateCcw } from "lucide-react";
import type { AgentStep } from "../../services/agentLoop";
import { runToolAgent } from "../../services/agentLoop";
import { useAuditStore } from "../../store/auditStore";
import { useActionsStore } from "../../store/actionsStore";
import { buildInvestigatorKit, INVESTIGATOR_SYSTEM } from "../../agents/investigator";
import { AgentTrace } from "./AgentTrace";

const SUGGESTED = [
  "لماذا ترتفع الملاحظات المتأخرة في مراجعات تقنية المعلومات؟",
  "أي إدارة أسوأ أداءً في إغلاق التوصيات ولماذا؟",
  "هل تحسّن أداء المراجعة الداخلية بين 2022 و2026 فعلاً؟",
  "ما الملاحظات التي تتكرر كل سنة، وماذا يعني تكرارها؟",
  "أين تتراكم الملاحظات غير المبررة، وما حجم المخاطرة؟",
  "هل هناك إدارات لم تُغطَّ بالمراجعة بما يكفي؟",
];

export function InvestigatorPanel() {
  const data = useAuditStore((s) => s.data);
  const followUp = useAuditStore((s) => s.followUp);
  const imported = useActionsStore((s) => s.imported);

  const [question, setQuestion] = useState("");
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState("");
  const [toolCalls, setToolCalls] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const reportRef = useRef<HTMLDivElement>(null);

  const kit = useMemo(
    () => (data ? buildInvestigatorKit(data, [...followUp, ...imported]) : null),
    [data, followUp, imported]
  );

  async function investigate(q: string) {
    const text = q.trim();
    if (!text || !kit || running) return;

    setRunning(true);
    setError(null);
    setAnswer("");
    setSteps([]);
    setAsked(text);
    setToolCalls(0);
    setSeconds(0);
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);

    try {
      const result = await runToolAgent({
        system: INVESTIGATOR_SYSTEM,
        question: text,
        kit,
        onStep: setSteps,
      });
      setToolCalls(result.toolCalls);
      if (result.stoppedBy === "error") {
        setError(result.error ?? "تعذّر تشغيل الوكيل.");
      } else if (result.stoppedBy === "max_steps") {
        setError("توقّف الوكيل عند الحد الأقصى للخطوات دون إجابة نهائية. جرّب سؤالاً أضيق.");
      } else {
        setAnswer(result.answer);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطأ غير متوقع.");
    } finally {
      window.clearInterval(timer);
      setRunning(false);
    }
  }

  function printReport() {
    window.print();
  }

  if (!kit) return null;

  return (
    <div className="space-y-4">
      <div className="flex items-end gap-2 flex-wrap">
        <label className="flex flex-col gap-1 text-sm flex-1 min-w-[260px]">
          <span className="text-slate-500 text-xs">اطرح سؤالاً تحليلياً مفتوحاً</span>
          <div className="relative">
            <Search
              size={15}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void investigate(question)}
              disabled={running}
              placeholder="مثال: لماذا تأخرت مراجعات تقنية المعلومات هذا العام؟"
              className="w-full bg-white border border-slate-300 rounded-lg pr-9 pl-3 py-2 focus:outline-none focus:ring-2 focus:ring-navy/30 disabled:bg-slate-50"
            />
          </div>
        </label>
        <button
          onClick={() => void investigate(question)}
          disabled={running || !question.trim()}
          className="flex items-center gap-1.5 text-sm font-medium bg-navy text-white px-4 py-2 rounded-lg hover:bg-navy-700 disabled:opacity-50"
        >
          {running ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
          {running ? "يحقّق…" : "ابدأ التحقيق"}
        </button>
        {(answer || error) && !running && (
          <button
            onClick={() => {
              setAnswer("");
              setSteps([]);
              setError(null);
              setAsked("");
            }}
            className="flex items-center gap-1.5 text-sm text-slate-600 border border-slate-300 px-3 py-2 rounded-lg hover:bg-slate-50"
          >
            <RotateCcw size={14} /> تحقيق جديد
          </button>
        )}
      </div>

      {!running && !answer && steps.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {SUGGESTED.map((s) => (
            <button
              key={s}
              onClick={() => {
                setQuestion(s);
                void investigate(s);
              }}
              className="text-xs text-slate-700 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 hover:border-navy hover:bg-navy-50/40 text-right"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          {error}
        </p>
      )}

      <AgentTrace steps={steps} seconds={seconds} title="مسار التحقيق" />

      {answer && (
        <div ref={reportRef} className="border border-slate-200 rounded-xl p-5 bg-white">
          <div className="flex items-start justify-between gap-2 mb-3 flex-wrap">
            <p className="text-sm font-semibold text-navy">السؤال: {asked}</p>
            <button
              onClick={printReport}
              className="flex items-center gap-1.5 text-xs text-slate-600 border border-slate-300 px-2.5 py-1.5 rounded-lg hover:bg-slate-50 print:hidden"
            >
              <Printer size={13} /> طباعة / PDF
            </button>
          </div>
          <div className="prose-chat text-sm">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{answer}</ReactMarkdown>
          </div>
          <p className="nums text-[11px] text-slate-400 mt-4 pt-3 border-t border-slate-100">
            أُنتجت هذه المذكرة بـ {toolCalls} نداء أداة على بيانات المنصة — وكل رقم فيها مصدره
            دالة حسابية حتمية، لا تقدير من النموذج.
          </p>
        </div>
      )}
    </div>
  );
}
