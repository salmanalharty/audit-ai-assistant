// «المراجع الذكي» — تنفيذ عملية مراجعة من أولها.
//
// الصفحة مراحل متتابعة بينها بوابات اعتماد: الوكيل يقترح، والمراجع يعدّل
// ويعتمد، ثم تُفتح المرحلة التالية. ولا تنتقل مرحلة إلا باعتماد بشري.
import { useEffect, useMemo, useState } from "react";
import {
  UserCog,
  Play,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  FileSpreadsheet,
  Plus,
  Trash2,
  ArrowLeft,
  FolderOpen,
  ListTree,
  Target,
  Table2,
  ClipboardList,
  Paperclip,
  FileWarning,
  FileCheck2,
} from "lucide-react";
import { useAuditStore } from "../store/auditStore";
import { useActionsStore } from "../store/actionsStore";
import { useEngagementStore, selectCurrent } from "../store/engagementStore";
import { YEARS, AUDIT_TYPES } from "../types/audit";
import type { AuditType, AuditYear } from "../types/audit";
import type { AuditScope, Engagement, ScopeItem } from "../types/engagement";
import { STAGE_LABEL, STAGE_ORDER } from "../types/engagement";
import type { Framework } from "../data/controlCatalog";
import { FRAMEWORKS_BY_TYPE, FRAMEWORK_LABEL, getControl } from "../data/controlCatalog";
import type { RcmViolation } from "../agents/auditor";
import {
  buildProcessKit,
  buildRcmKit,
  buildScopeKit,
  processSystem,
  rcmSystem,
  scopeSystem,
} from "../agents/auditor";
import { runToolAgent } from "../services/agentLoop";
import type { AgentStep } from "../services/agentLoop";
import { AgentTrace } from "../components/Agents/AgentTrace";
import { Card } from "../components/common/Card";
import { Select } from "../components/common/Select";
import { PageSkeleton } from "../components/common/Skeleton";
import { Hint } from "../components/CAATs/CaatsAnalytics";
import { RcmTable } from "../components/Auditor/RcmTable";
import { EvidencePanel } from "../components/Auditor/EvidencePanel";
import { ObservationsPanel } from "../components/Auditor/ObservationsPanel";
import { ReportPanel } from "../components/Auditor/ReportPanel";
import { testControl } from "../services/controlTestApi";
import {
  deleteEvidence,
  getEvidence,
  presentEvidenceIds,
  putEvidence,
} from "../services/evidenceStore";
import { exportRcmToExcel } from "../utils/rcmExport";

const STAGE_ICON: Record<string, React.ReactNode> = {
  setup: <FolderOpen size={14} />,
  process: <ListTree size={14} />,
  scope: <Target size={14} />,
  rcm: <Table2 size={14} />,
  ready: <CheckCircle2 size={14} />,
};

function Stepper({ stage }: { stage: Engagement["stage"] }) {
  const current = STAGE_ORDER.indexOf(stage);
  return (
    <div className="flex items-center gap-1 flex-wrap">
      {STAGE_ORDER.map((s, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <div key={s} className="flex items-center gap-1">
            <span
              className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border ${
                active
                  ? "bg-navy text-white border-navy font-semibold"
                  : done
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : "bg-white text-slate-400 border-slate-200"
              }`}
            >
              {done ? <CheckCircle2 size={14} /> : STAGE_ICON[s]}
              {STAGE_LABEL[s]}
            </span>
            {i < STAGE_ORDER.length - 1 && <ArrowLeft size={12} className="text-slate-300" />}
          </div>
        );
      })}
    </div>
  );
}

/** نموذج إنشاء عملية جديدة — يقرأ العمليات من خطة المراجعة الفعلية */
function SetupForm({ onCreated }: { onCreated: () => void }) {
  const data = useAuditStore((s) => s.data);
  const create = useEngagementStore((s) => s.create);

  const [auditType, setAuditType] = useState<AuditType>("تقنية معلومات");
  const [year, setYear] = useState<AuditYear>(YEARS[YEARS.length - 1]);
  const [opName, setOpName] = useState("");
  const [description, setDescription] = useState("");

  const options = useMemo(() => {
    const ops = (data?.[year] ?? []).filter((o) => o.type === auditType);
    return ops;
  }, [data, year, auditType]);

  const selected = options.find((o) => o.name === opName) ?? null;
  const frameworks: Framework[] = FRAMEWORKS_BY_TYPE[auditType] ?? ["COSO"];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Select<AuditType>
          label="نوع المراجعة"
          value={auditType}
          onChange={(v) => {
            setAuditType(v);
            setOpName("");
          }}
          options={AUDIT_TYPES.map((t) => ({ value: t, label: t }))}
        />
        <Select<AuditYear>
          label="السنة"
          value={year}
          onChange={(v) => {
            setYear(v);
            // كون المراجعة يتكرّر سنوياً بالأسماء نفسها، لكن حالة كل عملية
            // ودرجة مخاطرها تختلفان بين السنوات. فنُبقي العملية مختارة إن
            // وُجدت في السنة الجديدة ليظهر أثر تغيير السنة في تفاصيلها،
            // ولا نُفرّغ الاختيار إلا إذا لم تَرِد في خطة تلك السنة.
            const next = (data?.[v] ?? []).filter((o) => o.type === auditType);
            if (!next.some((o) => o.name === opName)) setOpName("");
          }}
          options={YEARS.map((y) => ({ value: y, label: String(y) }))}
        />
        <label className="flex flex-col gap-1 text-sm flex-1 min-w-[280px]">
          <span className="text-slate-500 text-xs">العملية من خطة المراجعة السنوية</span>
          <select
            value={opName}
            onChange={(e) => setOpName(e.target.value)}
            className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-navy/30"
          >
            <option value="">— اختر العملية —</option>
            {options.map((o) => (
              <option key={o.id} value={o.name}>
                {o.id}. {o.name} — {o.department} · {o.status} · خطورة {o.riskScore}
              </option>
            ))}
          </select>
        </label>
      </div>

      {selected && (
        <p className="nums text-xs text-slate-500">
          خطة <strong>{year}</strong> · الإدارة تحت المراجعة:{" "}
          <strong>{selected.department}</strong> · المراجع المسؤول: <strong>{selected.owner}</strong>{" "}
          · الحالة في هذه السنة: <strong>{selected.status}</strong> · درجة المخاطر:{" "}
          <strong>{selected.riskScore}</strong> · الأطر المرجعية:{" "}
          <strong>{frameworks.map((f) => FRAMEWORK_LABEL[f]).join(" · ")}</strong>
        </p>
      )}

      <label className="block">
        <span className="text-slate-500 text-xs block mb-1">
          وصف العملية وأنشطتها — كلما كان أدقّ كان النطاق والبرنامج أدقّ
        </span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={4}
          placeholder="مثال: تغطي العملية إدارة هويات الدخول والصلاحيات على أنظمة الإنتاج (الدليل النشط، ERP، قواعد بيانات أوراكل). الأنشطة: إنشاء الحسابات، منح الصلاحيات واعتمادها، المراجعة الدورية للصلاحيات، وإلغاء الوصول عند انتهاء الخدمة…"
          className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-navy/30"
        />
      </label>

      <button
        disabled={!selected}
        onClick={() => {
          if (!selected) return;
          create({
            auditType,
            operationName: selected.name,
            operationYear: year,
            department: selected.department,
            owner: selected.owner,
            frameworks,
            description: description.trim(),
          });
          onCreated();
        }}
        className="flex items-center gap-1.5 text-sm font-medium bg-navy text-white px-4 py-2 rounded-lg hover:bg-navy-700 disabled:opacity-50"
      >
        <Plus size={15} /> ابدأ عملية المراجعة
      </button>
    </div>
  );
}

export default function AuditorPage() {
  const loading = useAuditStore((s) => s.loading);
  const data = useAuditStore((s) => s.data);
  const followUp = useAuditStore((s) => s.followUp);
  const imported = useActionsStore((s) => s.imported);
  const hydrateActions = useActionsStore((s) => s.hydrate);

  const hydrate = useEngagementStore((s) => s.hydrate);
  const engagements = useEngagementStore((s) => s.engagements);
  const current = useEngagementStore(selectCurrent);
  const select = useEngagementStore((s) => s.select);
  const remove = useEngagementStore((s) => s.remove);
  const setProcess = useEngagementStore((s) => s.setProcess);
  const setScope = useEngagementStore((s) => s.setScope);
  const setRcm = useEngagementStore((s) => s.setRcm);
  const setStage = useEngagementStore((s) => s.setStage);
  const addEvidence = useEngagementStore((s) => s.addEvidence);
  const removeEvidence = useEngagementStore((s) => s.removeEvidence);
  const toggleRowEvidence = useEngagementStore((s) => s.toggleRowEvidence);
  const recordTest = useEngagementStore((s) => s.recordTest);

  useEffect(() => {
    hydrate();
    void hydrateActions();
  }, [hydrate, hydrateActions]);

  // أي الأدلة ما زال ملفها في هذا المتصفح؟ النتائج تبقى، والملفات قد تُمسح.
  const evidenceIdsKey = (current?.evidence ?? []).map((f) => f.id).join(",");
  useEffect(() => {
    const ids = evidenceIdsKey ? evidenceIdsKey.split(",") : [];
    if (ids.length === 0) {
      setPresentIds(new Set());
      return;
    }
    let alive = true;
    void presentEvidenceIds(ids).then((s) => alive && setPresentIds(s));
    return () => {
      alive = false;
    };
  }, [evidenceIdsKey]);

  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [running, setRunning] = useState<null | "process" | "scope" | "rcm">(null);
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [violations, setViolations] = useState<RcmViolation[] | null>(null);
  const [scopeDraft, setScopeDraft] = useState<AuditScope | null>(null);
  const [presentIds, setPresentIds] = useState<Set<string>>(new Set());
  const [testingWp, setTestingWp] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  // صفوف صدر فيها حكم سلبي ولم تُصَغ لها ملاحظة. مشتقّة من المخزن لا من حالة
  // عابرة، فتبقى ظاهرة بعد الاختبار التالي وبعد إعادة تحميل الصفحة.
  const observationGaps = useMemo(() => {
    if (!current) return [];
    const written = new Set(current.observations.map((o) => o.wpRef));
    return current.testResults
      .filter((r) => r.verdict !== "فعّال" && !written.has(r.wpRef))
      .map((r) => ({ wpRef: r.wpRef, verdict: r.verdict }));
  }, [current]);

  const observations = useMemo(() => [...followUp, ...imported], [followUp, imported]);

  if (loading || !data) return <PageSkeleton />;

  async function runStage(which: "process" | "scope" | "rcm") {
    if (!current || !data) return;
    setRunning(which);
    setError(null);
    setSteps([]);
    setSeconds(0);
    setViolations(null);
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);

    let delivered = false;
    let failed = false;
    try {
      if (which === "process") {
        const kit = buildProcessKit(current, data, observations, (p) => {
          delivered = true;
          setProcess(current.id, p);
        });
        const r = await runToolAgent({
          system: processSystem(current),
          question: `ابنِ فهماً مهنياً لعملية «${current.operationName}».`,
          kit,
          maxSteps: 10,
          maxTokens: 6000,
          onStep: setSteps,
        });
        if (r.stoppedBy === "error") {
          failed = true;
          setError(r.error ?? "تعذّر تشغيل الوكيل.");
        }
      } else if (which === "scope") {
        const kit = buildScopeKit(current, observations, (s) => {
          delivered = true;
          setScopeDraft(s);
          setScope(current.id, s);
        });
        const r = await runToolAgent({
          system: scopeSystem(current),
          question: `اقترح نطاق المراجعة لعملية «${current.operationName}».`,
          kit,
          maxSteps: 10,
          maxTokens: 6000,
          onStep: setSteps,
        });
        if (r.stoppedBy === "error") {
          failed = true;
          setError(r.error ?? "تعذّر تشغيل الوكيل.");
        }
      } else {
        const kit = buildRcmKit(
          current,
          (rows, pbc) => {
            delivered = true;
            setRcm(current.id, rows, pbc);
          },
          setViolations
        );
        const r = await runToolAgent({
          system: rcmSystem(current),
          question: `ابنِ برنامج المراجعة (RCM) وقائمة المتطلبات الأولية لعملية «${current.operationName}».`,
          kit,
          maxSteps: 24,
          // مصفوفة من 12 صفاً بكل أعمدتها المهنية مخرَج ضخم
          maxTokens: 16000,
          onStep: setSteps,
        });
        if (r.stoppedBy === "error") {
          failed = true;
          setError(r.error ?? "تعذّر تشغيل الوكيل.");
        }
      }

      if (!delivered && !failed) {
        setError("لم يُسلّم الوكيل مخرَجاً لهذه المرحلة. أعد المحاولة بنطاق أضيق.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطأ غير متوقع.");
    } finally {
      window.clearInterval(timer);
      setRunning(null);
    }
  }

  async function handleUpload(file: File, pbcRef: string) {
    if (!current) return;
    const id = `EV-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    try {
      await putEvidence(id, file);
    } catch {
      setTestError("تعذّر حفظ الملف في مخزن الأدلة. تحقّق من إعدادات تخزين المتصفح.");
      return;
    }
    addEvidence(current.id, {
      id,
      name: file.name,
      size: file.size,
      mediaType: file.type,
      uploadedISO: new Date().toISOString(),
      pbcRef,
    });
    setPresentIds((prev) => new Set(prev).add(id));
  }

  async function handleRemoveEvidence(evidenceId: string) {
    if (!current) return;
    await deleteEvidence(evidenceId);
    removeEvidence(current.id, evidenceId);
    setPresentIds((prev) => {
      const next = new Set(prev);
      next.delete(evidenceId);
      return next;
    });
  }

  /**
   * اختبار صف واحد. الصف بلا دليل متاح لا يُختبر أصلاً — وهذا ما يضمن ألّا
   * تُسجَّل نتيجة «فعّال» لصف لم يُفحص دليله.
   */
  async function handleTestRow(wpRef: string) {
    if (!current) return;
    const row = current.rcm.find((r) => r.wpRef === wpRef);
    if (!row) return;

    const usableId = row.evidenceIds.find((id) => presentIds.has(id));
    if (!usableId) {
      setTestError(`لا دليل متاح مرتبط بالصف ${wpRef}.`);
      return;
    }

    setTestingWp(wpRef);
    setTestError(null);
    try {
      const file = await getEvidence(usableId);
      if (!file) throw new Error("تعذّر قراءة ملف الدليل. أعد رفعه.");

      const period = `${current.scope?.periodFrom ?? ""} — ${current.scope?.periodTo ?? ""}`;
      const result = await testControl(file, row, period);

      recordTest(
        current.id,
        {
          wpRef,
          evidenceId: usableId,
          verdict: result.verdict,
          confidence: result.confidence,
          evidenceSummary: result.evidenceSummary,
          stepsPerformed: result.stepsPerformed,
          exceptions: result.exceptions,
          coverageGaps: result.coverageGaps,
          testedISO: new Date().toISOString(),
        },
        result.observation ? { ...result.observation, wpRef } : null
      );

      // حكم سلبي بلا ملاحظة يعني رداً ناقصاً — لو مرّ بصمت لظهر في التقرير
      // ضابط غير فعّال بلا ملاحظة تُرفع عنه، وهي أسوأ نتيجة ممكنة.
      if (result.verdict !== "فعّال" && !result.observation) {
        setTestError(
          `الصف ${wpRef}: صدر الحكم «${result.verdict}» دون صياغة ملاحظة — رد ناقص. أعد الاختبار قبل إصدار التقرير.`
        );
      }
    } catch (e) {
      setTestError(e instanceof Error ? e.message : "تعذّر تنفيذ الاختبار.");
    } finally {
      setTestingWp(null);
    }
  }

  function patchScopeItem(index: number, patch: Partial<ScopeItem>) {
    if (!scopeDraft || !current) return;
    const items = scopeDraft.items.map((it, i) => (i === index ? { ...it, ...patch } : it));
    const next = { ...scopeDraft, items };
    setScopeDraft(next);
    setScope(current.id, next);
  }

  function removeScopeItem(index: number) {
    if (!scopeDraft || !current) return;
    const next = { ...scopeDraft, items: scopeDraft.items.filter((_, i) => i !== index) };
    setScopeDraft(next);
    setScope(current.id, next);
  }

  function addScopeItem() {
    if (!scopeDraft || !current) return;
    const id = `SCOPE-${String(scopeDraft.items.length + 1).padStart(2, "0")}`;
    const first = current.process?.steps[0]?.id ?? "STEP-01";
    const next = {
      ...scopeDraft,
      items: [
        ...scopeDraft.items,
        { id, title: "", rationale: "", processStepId: first },
      ],
    };
    setScopeDraft(next);
    setScope(current.id, next);
  }

  // ===== لا توجد عملية مختارة =====
  if (!current) {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-2">
          <UserCog size={22} className="text-accent" />
          <div>
            <h2 className="text-xl font-bold text-navy">المراجع الذكي</h2>
            <p className="text-sm text-slate-500">
              وكيل ينفّذ عملية المراجعة مرحلةً مرحلة: فهم العملية ← النطاق ← برنامج المراجعة
              وقائمة المتطلبات.
            </p>
          </div>
        </div>

        <Card title="عملية مراجعة جديدة" icon={<Plus size={16} />}>
          <Hint>
            اختر العملية من خطة المراجعة السنوية واكتب وصف أنشطتها. تُحدَّد الأطر المرجعية تلقائياً
            بحسب نوع المراجعة، و<strong>يختار الوكيل الضوابط من كتالوج معتمد</strong> ولا يكتب
            معرّفاً من عنده.
          </Hint>
          <SetupForm onCreated={() => setSteps([])} />
        </Card>

        {engagements.length > 0 && (
          <Card title="عمليات محفوظة" icon={<FolderOpen size={16} />}>
            <ul className="space-y-2">
              {engagements.map((e) => (
                <li
                  key={e.id}
                  className="flex items-center justify-between gap-3 border border-slate-200 rounded-xl p-3 flex-wrap"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800">{e.operationName}</p>
                    <p className="nums text-[11px] text-slate-500">
                      {e.auditType} · {e.operationYear} · {e.department} ·{" "}
                      {STAGE_LABEL[e.stage]}
                      {e.rcm.length > 0 && ` · ${e.rcm.length} صفاً`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => select(e.id)}
                      className="text-xs bg-navy text-white px-3 py-1.5 rounded-lg hover:bg-navy-700"
                    >
                      فتح
                    </button>
                    <button
                      onClick={() => remove(e.id)}
                      className="text-xs text-red-600 border border-red-200 px-2.5 py-1.5 rounded-lg hover:bg-red-50"
                      aria-label="حذف"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    );
  }

  // ===== عملية مفتوحة =====
  const stage = current.stage;
  const busy = running !== null;

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <UserCog size={22} className="text-accent" />
          <div>
            <h2 className="text-xl font-bold text-navy">{current.operationName}</h2>
            <p className="nums text-sm text-slate-500">
              {current.auditType} · {current.operationYear} · {current.department} · المراجع
              المسؤول {current.owner}
            </p>
          </div>
        </div>
        <button
          onClick={() => select(null)}
          className="flex items-center gap-1.5 text-sm text-slate-600 border border-slate-300 px-3 py-2 rounded-lg hover:bg-slate-50"
        >
          <FolderOpen size={15} /> عملية أخرى
        </button>
      </div>

      <Card>
        <Stepper stage={stage} />
      </Card>

      {error && (
        <p className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          {error}
        </p>
      )}

      {/* ===== المرحلة: فهم العملية ===== */}
      <Card title="١. فهم العملية" icon={<ListTree size={16} />}>
        <Hint>
          قبل تحديد النطاق يفهم الوكيل العملية ويقسّمها إلى خطوات — ومنها تُشتقّ المخاطر لاحقاً،
          فيصير البرنامج قابلاً للدفاع عنه: خطوة ← مخاطرة ← ضابط ← اختبار.
        </Hint>

        {!current.process ? (
          <button
            onClick={() => void runStage("process")}
            disabled={busy}
            className="flex items-center gap-1.5 text-sm font-medium bg-navy text-white px-4 py-2 rounded-lg hover:bg-navy-700 disabled:opacity-50"
          >
            {running === "process" ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Play size={15} />
            )}
            {running === "process" ? "الوكيل يحلّل العملية…" : "ابدأ فهم العملية"}
          </button>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-700 leading-relaxed bg-navy-50/50 border border-navy/10 rounded-xl p-3.5 whitespace-pre-line">
              {current.process.narrative}
            </p>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-sm border-separate border-spacing-0 min-w-[760px]">
                <thead>
                  <tr className="bg-navy-50 text-navy text-xs">
                    {["المعرّف", "الخطوة", "الوصف", "الجهة المنفّذة", "الأنظمة"].map((h) => (
                      <th
                        key={h}
                        className="font-semibold py-2.5 px-3 border-b border-s border-slate-200 text-right"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {current.process.steps.map((s, i) => (
                    <tr key={s.id} className={i % 2 ? "bg-slate-50/50" : "bg-white"}>
                      <td className="py-2.5 px-3 border-b border-s border-slate-100">
                        <span className="nums text-[11px] text-slate-500">{s.id}</span>
                      </td>
                      <td className="py-2.5 px-3 border-b border-s border-slate-100 font-medium text-slate-800">
                        {s.name}
                      </td>
                      <td className="py-2.5 px-3 border-b border-s border-slate-100 text-xs text-slate-600">
                        {s.description}
                      </td>
                      <td className="py-2.5 px-3 border-b border-s border-slate-100 text-xs text-slate-600">
                        {s.owner}
                      </td>
                      <td className="py-2.5 px-3 border-b border-s border-slate-100 text-xs text-slate-500">
                        {s.systems}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => void runStage("process")}
                disabled={busy}
                className="text-xs text-slate-600 border border-slate-300 px-3 py-2 rounded-lg hover:bg-slate-50 disabled:opacity-50"
              >
                أعد التحليل
              </button>
              {!current.scope && (
                <button
                  onClick={() => void runStage("scope")}
                  disabled={busy}
                  className="flex items-center gap-1.5 text-sm font-medium bg-status-done text-white px-4 py-2 rounded-lg hover:brightness-110 disabled:opacity-50"
                >
                  {running === "scope" ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={15} />
                  )}
                  اعتمد وانتقل لتحديد النطاق
                </button>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* ===== المرحلة: النطاق ===== */}
      {current.process && (
        <Card title="٢. نطاق المراجعة" icon={<Target size={16} />}>
          <Hint>
            النطاق مقترَح لا نهائي — عدّل ما تشاء، واحذف مجالاً، وأضِف من عندك. كل مجال مربوط
            بخطوة من خطوات العملية.
          </Hint>

          {!current.scope ? (
            <button
              onClick={() => void runStage("scope")}
              disabled={busy}
              className="flex items-center gap-1.5 text-sm font-medium bg-navy text-white px-4 py-2 rounded-lg hover:bg-navy-700 disabled:opacity-50"
            >
              {running === "scope" ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Play size={15} />
              )}
              {running === "scope" ? "الوكيل يحدّد النطاق…" : "اقترح النطاق"}
            </button>
          ) : (
            <div className="space-y-3">
              <div className="nums text-xs text-slate-600">
                فترة المراجعة: <strong>{current.scope.periodFrom}</strong> —{" "}
                <strong>{current.scope.periodTo}</strong>
              </div>

              <div>
                <p className="text-xs font-semibold text-navy mb-1">أهداف المراجعة</p>
                <ul className="space-y-1">
                  {current.scope.objectives.map((o, i) => (
                    <li key={i} className="flex items-start gap-1.5 text-xs text-slate-700">
                      <span className="shrink-0 mt-[7px] w-1 h-1 rounded-full bg-navy" />
                      {o}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <p className="text-xs font-semibold text-navy">
                    المجالات داخل النطاق ({(scopeDraft ?? current.scope).items.length})
                  </p>
                  <button
                    onClick={() => {
                      if (!scopeDraft) setScopeDraft(current.scope);
                      addScopeItem();
                    }}
                    className="flex items-center gap-1 text-[11px] text-navy border border-navy/30 px-2 py-1 rounded-lg hover:bg-navy-50"
                  >
                    <Plus size={12} /> أضِف مجالاً
                  </button>
                </div>
                <div className="space-y-2">
                  {(scopeDraft ?? current.scope).items.map((it, i) => (
                    <div
                      key={it.id}
                      className="border border-slate-200 rounded-xl p-3 bg-white space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="nums text-[11px] text-slate-400 shrink-0">{it.id}</span>
                        <input
                          value={it.title}
                          onChange={(e) => {
                            if (!scopeDraft) setScopeDraft(current.scope);
                            patchScopeItem(i, { title: e.target.value });
                          }}
                          placeholder="عنوان المجال"
                          className="flex-1 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-navy/30"
                        />
                        <span className="nums text-[10px] text-slate-400 shrink-0">
                          {it.processStepId}
                        </span>
                        <button
                          onClick={() => {
                            if (!scopeDraft) setScopeDraft(current.scope);
                            removeScopeItem(i);
                          }}
                          className="shrink-0 text-red-500 hover:bg-red-50 rounded p-1"
                          aria-label="حذف المجال"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <textarea
                        value={it.rationale}
                        onChange={(e) => {
                          if (!scopeDraft) setScopeDraft(current.scope);
                          patchScopeItem(i, { rationale: e.target.value });
                        }}
                        rows={2}
                        placeholder="مبرر الإدراج القائم على المخاطر"
                        className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-navy/30"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {current.scope.exclusions.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1">الاستثناءات</p>
                  <ul className="space-y-1">
                    {current.scope.exclusions.map((x, i) => (
                      <li key={i} className="flex items-start gap-1.5 text-xs text-slate-600">
                        <span className="shrink-0 mt-[7px] w-1 h-1 rounded-full bg-slate-400" />
                        {x}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex items-center gap-2 flex-wrap pt-1">
                <button
                  onClick={() => void runStage("scope")}
                  disabled={busy}
                  className="text-xs text-slate-600 border border-slate-300 px-3 py-2 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                >
                  اقترح نطاقاً آخر
                </button>
                {current.rcm.length === 0 && (
                  <button
                    onClick={() => void runStage("rcm")}
                    disabled={busy}
                    className="flex items-center gap-1.5 text-sm font-medium bg-status-done text-white px-4 py-2 rounded-lg hover:brightness-110 disabled:opacity-50"
                  >
                    {running === "rcm" ? (
                      <Loader2 size={15} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={15} />
                    )}
                    اعتمد النطاق وابنِ برنامج المراجعة
                  </button>
                )}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* ===== المرحلة: برنامج المراجعة ===== */}
      {current.scope && (
        <Card title="٣. برنامج المراجعة (RCM)" icon={<Table2 size={16} />}>
          <Hint>
            لكل مجال نطاق: مخاطرة ← هدف رقابة ← الضابط القائم ← ربط بضوابط مرجعية{" "}
            <strong>مختارة من الكتالوج</strong> ← الأثر والاحتمالية ← أسلوب الاختبار وعينته ←
            خطوات الاختبار. والوكيل يفحص مسودته بنفسه حتى تجتاز.
          </Hint>

          {current.rcm.length === 0 ? (
            <button
              onClick={() => void runStage("rcm")}
              disabled={busy}
              className="flex items-center gap-1.5 text-sm font-medium bg-navy text-white px-4 py-2 rounded-lg hover:bg-navy-700 disabled:opacity-50"
            >
              {running === "rcm" ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Play size={15} />
              )}
              {running === "rcm" ? "الوكيل يبني البرنامج…" : "ابنِ برنامج المراجعة"}
            </button>
          ) : (
            <div className="space-y-3">
              {violations && (
                <div
                  className={`flex items-start gap-2 text-xs rounded-lg p-3 border ${
                    violations.length === 0
                      ? "text-emerald-900 bg-emerald-50 border-emerald-200"
                      : "text-amber-900 bg-amber-50 border-amber-200"
                  }`}
                >
                  {violations.length === 0 ? (
                    <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-700" />
                  ) : (
                    <ShieldAlert size={15} className="shrink-0 mt-0.5 text-amber-700" />
                  )}
                  <div>
                    <p className="font-semibold">
                      {violations.length === 0
                        ? "اجتاز البرنامج الفحص — كل معرّفات الضوابط موجودة في الكتالوج وكل مجالات النطاق مغطّاة"
                        : `مخالفات متبقية: ${violations.length}`}
                    </p>
                    {violations.length > 0 && (
                      <ul className="mt-1 space-y-0.5">
                        {violations.slice(0, 8).map((v, i) => (
                          <li key={i}>
                            <strong>[{v.rule}]</strong> {v.detail}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              {testError && (
                <p className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                  {testError}
                </p>
              )}

              <RcmTable
                rows={current.rcm}
                scopeItems={current.scope.items}
                getControlTitle={(id) => getControl(id)?.title ?? ""}
                evidence={current.evidence}
                presentIds={presentIds}
                onTest={(wp) => void handleTestRow(wp)}
                testingWp={testingWp}
              />

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => exportRcmToExcel(current)}
                  className="flex items-center gap-1.5 text-sm bg-status-done text-white px-3 py-2 rounded-lg hover:brightness-95"
                >
                  <FileSpreadsheet size={15} /> تصدير البرنامج إلى Excel
                </button>
                <button
                  onClick={() => void runStage("rcm")}
                  disabled={busy}
                  className="text-xs text-slate-600 border border-slate-300 px-3 py-2 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                >
                  أعد بناء البرنامج
                </button>
                {stage !== "ready" && (
                  <button
                    onClick={() => setStage(current.id, "ready")}
                    className="text-xs text-navy border border-navy/30 px-3 py-2 rounded-lg hover:bg-navy-50"
                  >
                    اعتمد البرنامج
                  </button>
                )}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* ===== قائمة المتطلبات الأولية ===== */}
      {current.pbc.length > 0 && (
        <Card title="قائمة المتطلبات الأولية (PBC)" icon={<ClipboardList size={16} />}>
          <Hint>
            تُرسَل للإدارة المعنية لجمع الأدلة. كل بند مربوط بأوراق العمل التي يخدمها — فلا يُطلب
            دليل لا يخدم اختباراً، ولا يبقى اختبار بلا دليل.
          </Hint>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-sm border-separate border-spacing-0 min-w-[840px]">
              <thead>
                <tr className="bg-navy-50 text-navy text-xs">
                  {["المرجع", "المطلوب", "التفصيل", "أوراق العمل", "الصيغة"].map((h) => (
                    <th
                      key={h}
                      className="font-semibold py-2.5 px-3 border-b border-s border-slate-200 text-right"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {current.pbc.map((p, i) => (
                  <tr key={p.ref} className={i % 2 ? "bg-slate-50/50" : "bg-white"}>
                    <td className="py-2.5 px-3 border-b border-s border-slate-100">
                      <span className="nums text-[11px] text-slate-500">{p.ref}</span>
                    </td>
                    <td className="py-2.5 px-3 border-b border-s border-slate-100 font-medium text-slate-800">
                      {p.title}
                    </td>
                    <td className="py-2.5 px-3 border-b border-s border-slate-100 text-xs text-slate-600">
                      {p.description}
                    </td>
                    <td className="py-2.5 px-3 border-b border-s border-slate-100">
                      <span className="nums text-[11px] text-slate-500">
                        {p.relatedWpRefs.join("، ")}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 border-b border-s border-slate-100 text-xs text-slate-500">
                      {p.format}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* ===== العمل الميداني: الأدلة ===== */}
      {current.rcm.length > 0 && (
        <Card title="٤. أدلة العمل الميداني" icon={<Paperclip size={16} />}>
          <Hint>
            ارفع ما ترسله الإدارة واربط كل دليل بأوراق العمل التي يخدمها، ثم اضغط{" "}
            <strong>«اختبر»</strong> في عمود «فحص الدليل». الصف بلا دليل يبقى{" "}
            <strong>«لم يُختبر»</strong> ولا يُعدّ فعّالاً.
          </Hint>
          <EvidencePanel
            evidence={current.evidence}
            rows={current.rcm}
            pbc={current.pbc}
            presentIds={presentIds}
            onUpload={(f, ref) => void handleUpload(f, ref)}
            onRemove={(id) => void handleRemoveEvidence(id)}
            onToggleLink={(wp, id) => toggleRowEvidence(current.id, wp, id)}
          />
        </Card>
      )}

      {/* ===== مسودة الملاحظات ===== */}
      {current.rcm.length > 0 && (
        <Card title="٥. مسودة الملاحظات" icon={<FileWarning size={16} />}>
          <Hint>
            تتكوّن أثناء الاختبار لا بعده. كل ملاحظة بعناصرها الخمسة، وتمرّ على{" "}
            <strong>بوابة ضبط الجودة</strong> فوراً: اكتمال العناصر وتكميم الحالة.
          </Hint>
          <ObservationsPanel observations={current.observations} gaps={observationGaps} />
        </Card>
      )}

      {/* ===== إصدار التقرير ===== */}
      {current.rcm.length > 0 && (
        <Card title="٦. إصدار التقرير" icon={<FileCheck2 size={16} />}>
          <Hint>
            الأرقام والملاحظات من بيانات المنصة، و<strong>النثر وحده</strong> هو ما يكتبه الوكيل:
            الملخص التنفيذي ورأي المراجعة. وأوراق العمل التي لم تُختبر تُذكر{" "}
            <strong>قيداً على نطاق العمل</strong> لا نتيجةً إيجابية.
          </Hint>
          <ReportPanel engagement={current} />
        </Card>
      )}

      <AgentTrace steps={steps} seconds={seconds} title="مسار عمل الوكيل" />
    </div>
  );
}
