// مخزن عمليات المراجعة — منفصل عن auditStore و actionsStore.
//
// يُحفظ في localStorage بالنمط نفسه الذي استخدمناه في طبقة الإجراءات: مستودع
// واحد خلف الواجهة، فيكون الانتقال إلى تخزين مشترك لاحقاً تغييراً في مكان واحد.
import { create } from "zustand";
import type {
  AuditReport,
  ControlTestResult,
  Engagement,
  EngagementStage,
  EngagementsSnapshot,
  AuditScope,
  EvidenceFile,
  Observation,
  ProcessUnderstanding,
  PbcItem,
  RcmRow,
} from "../types/engagement";
import { EMPTY_ENGAGEMENTS, ENGAGEMENTS_VERSION, severityFromResidual } from "../types/engagement";
import type { AuditType } from "../types/audit";
import type { Framework } from "../data/controlCatalog";

const STORAGE_KEY = "audit-ai:engagements:v1";

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `eng-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function load(): EngagementsSnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_ENGAGEMENTS;
    const parsed = JSON.parse(raw) as Partial<EngagementsSnapshot>;
    if (
      typeof parsed?.version !== "number" ||
      parsed.version > ENGAGEMENTS_VERSION ||
      !Array.isArray(parsed.engagements)
    ) {
      return EMPTY_ENGAGEMENTS;
    }
    // ترحيل: العمليات المحفوظة قبل الدفعة (ب) لا تحمل حقول الأدلة والملاحظات
    const engagements = parsed.engagements.map((e) => ({
      ...e,
      evidence: Array.isArray(e.evidence) ? e.evidence : [],
      testResults: Array.isArray(e.testResults) ? e.testResults : [],
      observations: Array.isArray(e.observations) ? e.observations : [],
      report: e.report ?? null,
      rcm: (e.rcm ?? []).map((r) => ({
        ...r,
        evidenceIds: Array.isArray(r.evidenceIds) ? r.evidenceIds : [],
      })),
    }));
    return {
      version: ENGAGEMENTS_VERSION,
      engagements,
      currentId: parsed.currentId ?? null,
    };
  } catch {
    return EMPTY_ENGAGEMENTS;
  }
}

interface NewEngagementInput {
  auditType: AuditType;
  operationName: string;
  operationYear: number;
  department: string;
  owner: string;
  frameworks: Framework[];
  description: string;
}

interface EngagementState {
  engagements: Engagement[];
  currentId: string | null;
  hydrated: boolean;

  hydrate: () => void;
  create: (input: NewEngagementInput) => string;
  select: (id: string | null) => void;
  remove: (id: string) => void;
  setStage: (id: string, stage: EngagementStage) => void;
  setDescription: (id: string, description: string) => void;
  setProcess: (id: string, process: ProcessUnderstanding) => void;
  setScope: (id: string, scope: AuditScope) => void;
  setRcm: (id: string, rcm: RcmRow[], pbc: PbcItem[]) => void;
  updateRow: (id: string, wpRef: string, patch: Partial<RcmRow>) => void;
  addEvidence: (id: string, file: EvidenceFile) => void;
  removeEvidence: (id: string, evidenceId: string) => void;
  toggleRowEvidence: (id: string, wpRef: string, evidenceId: string) => void;
  recordTest: (
    id: string,
    result: ControlTestResult,
    observation: Omit<Observation, "id" | "severity" | "createdISO"> | null
  ) => void;
  setReport: (id: string, report: AuditReport) => void;
  markPushed: (id: string) => void;
}

const EMPTY_LIST: Engagement[] = [];

export const useEngagementStore = create<EngagementState>((set, get) => {
  function persist() {
    const { engagements, currentId } = get();
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ version: ENGAGEMENTS_VERSION, engagements, currentId })
      );
    } catch {
      // تخزين ممتلئ أو معطّل — لا يجوز أن يُسقط الواجهة
    }
  }

  /** تعديل عملية واحدة مع تحديث ختم الوقت */
  function patch(id: string, fn: (e: Engagement) => Engagement) {
    set({
      engagements: get().engagements.map((e) =>
        e.id === id ? { ...fn(e), updatedISO: new Date().toISOString() } : e
      ),
    });
    persist();
  }

  return {
    engagements: EMPTY_LIST,
    currentId: null,
    hydrated: false,

    hydrate: () => {
      if (get().hydrated) return;
      const snap = load();
      set({ engagements: snap.engagements, currentId: snap.currentId, hydrated: true });
    },

    create: (input) => {
      const now = new Date().toISOString();
      const engagement: Engagement = {
        id: newId(),
        createdISO: now,
        updatedISO: now,
        stage: "setup",
        ...input,
        process: null,
        scope: null,
        rcm: [],
        pbc: [],
        evidence: [],
        testResults: [],
        observations: [],
        report: null,
      };
      set({ engagements: [engagement, ...get().engagements], currentId: engagement.id });
      persist();
      return engagement.id;
    },

    select: (currentId) => {
      set({ currentId });
      persist();
    },

    remove: (id) => {
      const next = get().engagements.filter((e) => e.id !== id);
      set({
        engagements: next,
        currentId: get().currentId === id ? next[0]?.id ?? null : get().currentId,
      });
      persist();
    },

    setStage: (id, stage) => patch(id, (e) => ({ ...e, stage })),

    setDescription: (id, description) => patch(id, (e) => ({ ...e, description })),

    setProcess: (id, process) =>
      patch(id, (e) => ({ ...e, process, stage: "process" })),

    setScope: (id, scope) => patch(id, (e) => ({ ...e, scope, stage: "scope" })),

    setRcm: (id, rcm, pbc) => patch(id, (e) => ({ ...e, rcm, pbc, stage: "rcm" })),

    updateRow: (id, wpRef, rowPatch) =>
      patch(id, (e) => ({
        ...e,
        rcm: e.rcm.map((r) => (r.wpRef === wpRef ? { ...r, ...rowPatch } : r)),
      })),

    addEvidence: (id, file) => patch(id, (e) => ({ ...e, evidence: [...e.evidence, file] })),

    removeEvidence: (id, evidenceId) =>
      patch(id, (e) => ({
        ...e,
        evidence: e.evidence.filter((f) => f.id !== evidenceId),
        rcm: e.rcm.map((r) => ({
          ...r,
          evidenceIds: r.evidenceIds.filter((x) => x !== evidenceId),
        })),
      })),

    toggleRowEvidence: (id, wpRef, evidenceId) =>
      patch(id, (e) => ({
        ...e,
        rcm: e.rcm.map((r) =>
          r.wpRef === wpRef
            ? {
                ...r,
                evidenceIds: r.evidenceIds.includes(evidenceId)
                  ? r.evidenceIds.filter((x) => x !== evidenceId)
                  : [...r.evidenceIds, evidenceId],
              }
            : r
        ),
      })),

    setReport: (id, report) => patch(id, (e) => ({ ...e, report, stage: "report" })),

    markPushed: (id) =>
      patch(id, (e) => ({
        ...e,
        report: e.report
          ? { ...e.report, pushedToFollowUpISO: new Date().toISOString() }
          : e.report,
      })),

    /**
     * تسجيل نتيجة اختبار. إعادة اختبار الصف نفسه **تستبدل** نتيجته وملاحظته
     * ولا تُراكم — وإلا امتلأ التقرير بملاحظات مكررة من محاولات متتابعة.
     */
    recordTest: (id, result, observation) =>
      patch(id, (e) => {
        const row = e.rcm.find((r) => r.wpRef === result.wpRef);
        const note = result.exceptions.length
          ? `${result.evidenceSummary} — استثناءات: ${result.exceptions.length}`
          : result.evidenceSummary;

        const observations = e.observations.filter((o) => o.wpRef !== result.wpRef);
        if (observation) {
          observations.push({
            ...observation,
            id: `OBS-${result.wpRef}`,
            wpRef: result.wpRef,
            // الشدّة من المخاطر المتبقية في المصفوفة لا من رأي النموذج
            severity: severityFromResidual(row?.residualRisk ?? "متوسط"),
            createdISO: new Date().toISOString(),
          });
        }

        return {
          ...e,
          rcm: e.rcm.map((r) =>
            r.wpRef === result.wpRef
              ? { ...r, testResult: result.verdict, evidenceNote: note }
              : r
          ),
          testResults: [
            ...e.testResults.filter((t) => t.wpRef !== result.wpRef),
            result,
          ],
          observations,
        };
      }),
  };
});

/** العملية المختارة حالياً */
export function selectCurrent(state: EngagementState): Engagement | null {
  if (!state.currentId) return null;
  return state.engagements.find((e) => e.id === state.currentId) ?? null;
}
