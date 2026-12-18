// لوحة الوكيل التلقائي — "Auto Send Emails" من العرض، بلا مراجعة لكل رسالة.
//
// هذا هو المسار الوحيد في المنصة الذي يُحدِث أثراً خارجياً بلا موافقة لكل
// خطوة. ولذلك: يعمل من الخادم المحلي فقط، وكل رسالة تذهب إلى عنوان واحد
// مقفول يظهر للمستخدم قبل التشغيل.
import { useEffect, useState } from "react";
import {
  Bot,
  Play,
  Loader2,
  Check,
  X,
  AlertTriangle,
  Plug,
  Lock,
  Sparkles,
} from "lucide-react";
import type { EffectiveAction } from "../../utils/workflow";
import type { AgentStep, MailerStatus } from "../../services/agentApi";
import { checkMailer, fetchMailerStatus, runAgent } from "../../services/agentApi";
import { useActionsStore } from "../../store/actionsStore";

function StepRow({ step }: { step: AgentStep }) {
  const icon = {
    pending: <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-300" />,
    composing: <Loader2 size={14} className="animate-spin text-navy" />,
    sending: <Loader2 size={14} className="animate-spin text-accent-600" />,
    sent: <Check size={14} className="text-status-done" />,
    failed: <X size={14} className="text-red-600" />,
  }[step.status];

  const label = {
    pending: "في الانتظار",
    composing: "يصوغ الرسالة…",
    sending: "يرسل…",
    sent: "أُرسلت",
    failed: step.error ?? "فشلت",
  }[step.status];

  return (
    <li className="flex items-start gap-2.5 py-1.5 border-b border-slate-100 last:border-0">
      <span className="shrink-0 mt-0.5 w-4 flex justify-center">{icon}</span>
      <span className="flex-1 min-w-0">
        <span className="text-xs text-slate-800 font-medium">{step.recipientName}</span>
        <span className="nums text-[11px] text-slate-400"> · {step.obsIds.length} ملاحظة</span>
        <span
          className={`block text-[11px] ${
            step.status === "failed" ? "text-red-600" : "text-slate-500"
          }`}
        >
          {label}
        </span>
      </span>
    </li>
  );
}

export function AgentPanel({ rows }: { rows: EffectiveAction[] }) {
  const remind = useActionsStore((s) => s.remind);

  const [status, setStatus] = useState<MailerStatus | null>(null);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [running, setRunning] = useState(false);
  const [limit, setLimit] = useState(3);
  const [useAi, setUseAi] = useState(true);
  const [result, setResult] = useState<{ sent: number; failed: number } | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkMsg, setCheckMsg] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchMailerStatus().then((s) => alive && setStatus(s));
    return () => {
      alive = false;
    };
  }, []);

  // الوكيل يتابع المفتوح فقط — المغلق والمصعّد خارج نطاقه
  const candidates = rows.filter((a) => a.state === "قيد التنفيذ" && (a.isOverdue || a.isDueSoon));

  async function testConnection() {
    setChecking(true);
    setCheckMsg(null);
    const r = await checkMailer();
    setCheckMsg(r.ok ? `الاتصال سليم — الإرسال من ${r.from}` : r.error || "فشل الاتصال.");
    setChecking(false);
  }

  async function start() {
    setRunning(true);
    setResult(null);
    setSteps([]);
    const r = await runAgent(candidates, {
      limit,
      useAi,
      onStep: setSteps,
      onSent: (ids) => remind(ids),
    });
    setResult(r);
    setRunning(false);
  }

  if (!status) return null;

  if (!status.enabled) {
    return (
      <div className="flex items-start gap-2.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
        <Plug size={15} className="shrink-0 mt-0.5 text-slate-400" />
        <p className="leading-relaxed">
          الوكيل التلقائي <strong>غير مهيأ</strong>. اضبط <code>SMTP_HOST</code> و{" "}
          <code>SMTP_USER</code> و <code>SMTP_PASS</code> و <code>MAIL_TO</code> في ملف{" "}
          <code>server/.env</code> ثم أعد تشغيل الخادم.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* ضمانة ظاهرة: إلى أين يذهب البريد فعلاً */}
      <div className="flex items-start gap-2.5 text-xs bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
        <Lock size={15} className="shrink-0 mt-0.5 text-emerald-700" />
        <p className="text-emerald-900 leading-relaxed">
          كل رسالة يرسلها الوكيل تذهب إلى <strong dir="ltr">{status.to}</strong> وحده — مهما كان
          المسؤول المذكور في الجدول. عناوين المنصة وهمية ولن تُراسَل، واسم المستلم الأصلي يظهر في
          أعلى كل رسالة.
        </p>
      </div>

      <div className="flex items-end gap-3 flex-wrap">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-slate-500 text-xs">عدد المستلمين في التشغيلة</span>
          <select
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            disabled={running}
            className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-navy/30"
          >
            {[1, 2, 3, 5, 10].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-2 text-sm text-slate-700 pb-2 cursor-pointer">
          <input
            type="checkbox"
            checked={useAi}
            onChange={(e) => setUseAi(e.target.checked)}
            disabled={running}
            className="w-4 h-4 accent-[#0f2837] cursor-pointer"
          />
          <Sparkles size={14} className="text-accent" />
          صياغة النثر بالذكاء الاصطناعي
        </label>

        <button
          onClick={() => void start()}
          disabled={running || candidates.length === 0}
          className="flex items-center gap-1.5 text-sm font-medium bg-navy text-white px-4 py-2 rounded-lg hover:bg-navy-700 disabled:opacity-50"
        >
          {running ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
          {running ? "الوكيل يعمل…" : "شغّل الوكيل"}
        </button>

        <button
          onClick={() => void testConnection()}
          disabled={checking || running}
          className="flex items-center gap-1.5 text-sm text-slate-700 border border-slate-300 px-3 py-2 rounded-lg hover:bg-slate-50 disabled:opacity-50"
        >
          {checking ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />}
          اختبر الاتصال
        </button>
      </div>

      {checkMsg && (
        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
          {checkMsg}
        </p>
      )}

      <p className="nums text-xs text-slate-500">
        مرشَّح للمتابعة الآن: <strong>{candidates.length}</strong> ملاحظة · سيراسل الوكيل أكثر{" "}
        <strong>{limit}</strong> مسؤولين تأخراً.
      </p>

      {candidates.length === 0 && (
        <p className="flex items-start gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          لا توجد ملاحظات مستحقة أو متأخرة ضمن الفلاتر الحالية.
        </p>
      )}

      {steps.length > 0 && (
        <div className="border border-slate-200 rounded-xl p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-navy mb-1.5">
            <Bot size={14} className="text-accent" />
            سجل التشغيل
          </p>
          <ul>
            {steps.map((s) => (
              <StepRow key={s.recipientEmail || s.recipientName} step={s} />
            ))}
          </ul>
        </div>
      )}

      {result && (
        <p
          className={`flex items-center gap-2 text-xs rounded-lg p-2.5 border ${
            result.failed > 0
              ? "text-amber-800 bg-amber-50 border-amber-200"
              : "text-emerald-800 bg-emerald-50 border-emerald-200"
          }`}
        >
          <Check size={14} className="shrink-0" />
          انتهى الوكيل: أُرسلت <strong className="nums">{result.sent}</strong> رسالة
          {result.failed > 0 && (
            <>
              {" "}
              وفشلت <strong className="nums">{result.failed}</strong>
            </>
          )}
          . وسُجّل تذكير لكل ملاحظة في سجل التدقيق.
        </p>
      )}
    </div>
  );
}
