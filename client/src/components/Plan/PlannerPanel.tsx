// لوحة وكيل تخطيط المراجعة القائم على المخاطر.
//
// الدورة كاملة: مدير المراجعة يُدخل ما لا تعرفه البيانات (اجتماعات تقييم
// المخاطر، الاستبيانات، التوجهات، الاستثناءات) → الوكيل يصوغ ويفحص ويُعيد
// حتى تجتاز خطته القيود → ثم تعود الكلمة للإنسان فيعدّل الخطة بالحذف
// والإضافة وتغيير الخطورة والربع والمدة، **ويبقى الفحص قائماً عليه هو أيضاً**.
//
// الخطة المقترحة لا تُكتب في ملف الإكسل: تُعرض وتُصدَّر، والقرار لمدير المراجعة.
import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Play, Loader2, AlertTriangle, RotateCcw } from "lucide-react";
import type { AgentStep } from "../../services/agentLoop";
import { runToolAgent } from "../../services/agentLoop";
import type { PlannerDirectives, PlanViolation, ProposedPlan } from "../../agents/planner";
import {
  EMPTY_DIRECTIVES,
  allDepartments,
  buildPlannerKit,
  hasDirectives,
  plannerSystem,
} from "../../agents/planner";
import { useAuditStore } from "../../store/auditStore";
import { useActionsStore } from "../../store/actionsStore";
import { AgentTrace } from "../Agents/AgentTrace";
import { YEARS } from "../../types/audit";
import { DirectivesForm } from "./DirectivesForm";
import { PlanEditor } from "./PlanEditor";

export function PlannerPanel() {
  const data = useAuditStore((s) => s.data);
  const followUp = useAuditStore((s) => s.followUp);
  const imported = useActionsStore((s) => s.imported);

  const lastYear = YEARS[YEARS.length - 1];
  const [targetYear, setTargetYear] = useState<number>(lastYear + 1);
  const [directives, setDirectives] = useState<PlannerDirectives>(EMPTY_DIRECTIVES);
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [plan, setPlan] = useState<ProposedPlan | null>(null);
  const [runId, setRunId] = useState(0);
  const [agentCheck, setAgentCheck] = useState<{
    valid: boolean;
    violations: PlanViolation[];
  } | null>(null);
  const [closing, setClosing] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);

  const observations = useMemo(() => [...followUp, ...imported], [followUp, imported]);
  const departments = useMemo(() => (data ? allDepartments(data) : []), [data]);

  // التوجيهات التي عمل بها الوكيل فعلاً — لا التي يحرّرها المستخدم الآن،
  // وإلّا تغيّرت قيود الفحص تحت خطة قائمة فظهرت مخالفات لم تكن موجودة.
  const [appliedDirectives, setAppliedDirectives] =
    useState<PlannerDirectives>(EMPTY_DIRECTIVES);

  async function run() {
    if (!data || running) return;
    const dir = directives;
    setRunning(true);
    setError(null);
    setPlan(null);
    setAgentCheck(null);
    setClosing("");
    setSteps([]);
    setSeconds(0);
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);

    let captured: ProposedPlan | null = null;
    const kit = buildPlannerKit(
      data,
      observations,
      targetYear,
      dir,
      (p) => {
        captured = p;
      },
      setAgentCheck
    );

    try {
      const result = await runToolAgent({
        system: plannerSystem(targetYear, dir),
        question: hasDirectives(dir)
          ? `أعدّ خطة المراجعة الداخلية لسنة ${targetYear}، والتزم بتوجيهات الإدارة المرفقة.`
          : `أعدّ خطة المراجعة الداخلية لسنة ${targetYear}.`,
        kit,
        maxSteps: 18,
        // مسودة من عشرين عملية بمبرراتها العربية تتجاوز السقف الافتراضي بكثير
        maxTokens: 16000,
        onStep: setSteps,
      });
      if (result.stoppedBy === "error") setError(result.error ?? "تعذّر تشغيل الوكيل.");
      else if (!captured) {
        setError(
          result.stoppedBy === "max_steps"
            ? "توقّف الوكيل عند الحد الأقصى للخطوات قبل تسليم خطة. أعد المحاولة."
            : "لم يُسلّم الوكيل خطة. أعد المحاولة."
        );
      } else {
        setAppliedDirectives(dir);
        setPlan(captured);
        setRunId((n) => n + 1);
        setClosing(result.answer);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطأ غير متوقع.");
    } finally {
      window.clearInterval(timer);
      setRunning(false);
    }
  }

  if (!data) return null;

  return (
    <div className="space-y-4">
      <DirectivesForm
        value={directives}
        departments={departments}
        disabled={running}
        onChange={setDirectives}
      />

      <div className="flex items-end gap-3 flex-wrap">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-slate-500 text-xs">السنة المستهدفة</span>
          <select
            value={targetYear}
            onChange={(e) => setTargetYear(Number(e.target.value) || lastYear + 1)}
            disabled={running}
            className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-navy/30"
          >
            {[lastYear + 1, lastYear + 2].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>

        <button
          onClick={() => void run()}
          disabled={running}
          className="flex items-center gap-1.5 text-sm font-medium bg-navy text-white px-4 py-2 rounded-lg hover:bg-navy-700 disabled:opacity-50"
        >
          {running ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
          {running ? "الوكيل يخطّط…" : "اقترح خطة"}
        </button>

        {plan && !running && (
          <button
            onClick={() => void run()}
            className="flex items-center gap-1.5 text-sm text-slate-600 border border-slate-300 px-3 py-2 rounded-lg hover:bg-slate-50"
          >
            <RotateCcw size={14} /> اقتراح آخر
          </button>
        )}
      </div>

      {error && (
        <p className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          {error}
        </p>
      )}

      <AgentTrace steps={steps} seconds={seconds} title="مسار التخطيط" />

      {plan && agentCheck && !agentCheck.valid && (
        <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-2.5 leading-relaxed">
          سلّم الوكيل خطته وفيها {agentCheck.violations.length} مخالفة لم يتمكّن من
          إزالتها ضمن حدّ الخطوات. التفصيل في لوحة الفحص أدناه، ويمكنك معالجتها
          بالتعديل المباشر.
        </p>
      )}

      {plan && (
        <PlanEditor
          key={runId}
          plan={plan}
          data={data}
          followUp={observations}
          directives={appliedDirectives}
          targetYear={targetYear}
          departments={departments}
        />
      )}

      {plan && closing && (
        <div className="prose-chat text-sm border-t border-slate-100 pt-3">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{closing}</ReactMarkdown>
        </div>
      )}
    </div>
  );
}
