// عرض مسار عمل الوكيل — مشترك بين كل الوكلاء.
//
// يُعرض أثناء التشغيل لا بعده: الوكيل يقرّر خطواته واحدةً تلو الأخرى، وإخفاء
// ذلك يحوّله إلى صندوق أسود لا يُقبل في بيئة المراجعة.
import { Loader2, Check, X, Lightbulb, Wrench } from "lucide-react";
import type { AgentStep } from "../../services/agentLoop";

function StepIcon({ step }: { step: AgentStep }) {
  if (step.kind === "thinking") return <Lightbulb size={13} className="text-accent" />;
  if (step.status === "running") return <Loader2 size={13} className="animate-spin text-navy" />;
  if (step.status === "failed") return <X size={13} className="text-red-600" />;
  return <Check size={13} className="text-status-done" />;
}

function StepRow({ step }: { step: AgentStep }) {
  if (step.kind === "thinking") {
    return (
      <li className="flex items-start gap-2 py-1.5 border-b border-slate-100 last:border-0">
        <span className="shrink-0 mt-0.5 w-4 flex justify-center">
          <StepIcon step={step} />
        </span>
        <span className="flex-1 min-w-0 text-xs text-slate-600 leading-relaxed italic">
          {step.label}
        </span>
      </li>
    );
  }

  return (
    <li className="flex items-start gap-2 py-1.5 border-b border-slate-100 last:border-0">
      <span className="shrink-0 mt-0.5 w-4 flex justify-center">
        <StepIcon step={step} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-800">
          <Wrench size={11} className="text-slate-400" />
          <span className="font-medium">{step.label}</span>
        </span>
        {step.resultSummary && (
          <span className="block text-[11px] text-slate-400 nums">
            النتيجة: {step.resultSummary}
          </span>
        )}
        {step.error && <span className="block text-[11px] text-red-600">{step.error}</span>}
      </span>
    </li>
  );
}

export function AgentTrace({
  steps,
  seconds,
  title = "مسار العمل",
}: {
  steps: AgentStep[];
  seconds?: number;
  title?: string;
}) {
  if (steps.length === 0) return null;
  const calls = steps.filter((s) => s.kind === "tool").length;

  return (
    <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/50">
      <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-navy">
          <Wrench size={13} className="text-accent" />
          {title}
        </p>
        <span className="nums text-[11px] text-slate-500">
          {calls} نداء أداة
          {seconds ? ` · ${seconds} ثانية` : ""}
        </span>
      </div>
      <ul>
        {steps.map((s, i) => (
          <StepRow key={i} step={s} />
        ))}
      </ul>
    </div>
  );
}
