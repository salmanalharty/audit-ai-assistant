// الوكيل التلقائي للمتابعة.
//
// يعمل بلا موافقة على كل رسالة: يحسب المستحق حتمياً، يجمّعه حسب المسؤول،
// يصوغ النثر بالذكاء الاصطناعي، يبني الجدول من البيانات، ثم يرسل.
// البنية نفسها المستخدمة في المسار اليدوي — الفرق الوحيد أنه لا يتوقف ليسأل.
import type { EffectiveAction } from "../utils/workflow";
import type { EmailDraft } from "../utils/emailTemplates";
import { buildDrafts, draftHtml } from "../utils/emailTemplates";
import { polishEmailProse } from "./chatApi";

export interface MailerStatus {
  enabled: boolean;
  host: string | null;
  from: string | null;
  /** المستلم المقفول — كل رسالة تذهب إليه مهما كان المسؤول الاسمي */
  to: string | null;
  maxPerRun: number;
}

export interface AgentStep {
  recipientName: string;
  recipientEmail: string;
  obsIds: string[];
  subject: string;
  status: "pending" | "composing" | "sending" | "sent" | "failed";
  error?: string;
}

export async function fetchMailerStatus(): Promise<MailerStatus> {
  try {
    const res = await fetch("/api/send-email", { cache: "no-store" });
    if (!res.ok) return { enabled: false, host: null, from: null, to: null, maxPerRun: 0 };
    return (await res.json()) as MailerStatus;
  } catch {
    return { enabled: false, host: null, from: null, to: null, maxPerRun: 0 };
  }
}

export interface MailCheck {
  ok: boolean;
  error?: string;
  host?: string | null;
  from?: string | null;
  to?: string | null;
}

/** اختبار بيانات الاعتماد دون إرسال رسالة */
export async function checkMailer(): Promise<MailCheck> {
  try {
    const res = await fetch("/api/mail-check", { cache: "no-store" });
    return (await res.json()) as MailCheck;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "تعذّر الاتصال بالخادم." };
  }
}

async function sendOne(draft: EmailDraft, html: string): Promise<void> {
  const res = await fetch("/api/send-email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      subject: draft.subject,
      html,
      intendedTo: draft.recipientEmail,
      intendedName: draft.recipientName,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data?.error || "تعذّر الإرسال.");
}

export interface AgentOptions {
  /** أقصى عدد مستلمين في هذا التشغيل */
  limit: number;
  /** تحسين الصياغة بالذكاء الاصطناعي (إيقافه يجعل التشغيل فورياً) */
  useAi: boolean;
  onStep: (steps: AgentStep[]) => void;
  /** يُستدعى بعد نجاح الإرسال لمجموعة — لتسجيل التذكير في سجل التدقيق */
  onSent: (obsIds: string[]) => void;
}

/**
 * تشغيلة واحدة للوكيل. تعيد عدد الرسائل المُرسلة.
 * تتعامل مع فشل أي مجموعة على حدة فلا تُسقط التشغيلة كلها.
 */
export async function runAgent(
  rows: EffectiveAction[],
  options: AgentOptions
): Promise<{ sent: number; failed: number }> {
  const drafts = buildDrafts("تذكير", rows).slice(0, Math.max(1, options.limit));

  const steps: AgentStep[] = drafts.map((d) => ({
    recipientName: d.recipientName,
    recipientEmail: d.recipientEmail,
    obsIds: d.rows.map((a) => a.obs.obsId),
    subject: d.subject,
    status: "pending",
  }));
  options.onStep([...steps]);

  let sent = 0;
  let failed = 0;

  for (let i = 0; i < drafts.length; i += 1) {
    let draft = drafts[i];

    try {
      if (options.useAi) {
        steps[i].status = "composing";
        options.onStep([...steps]);
        const prose = await polishEmailProse(
          "تذكير",
          draft.recipientName,
          draft.rows.length,
          draft.intro,
          draft.closing
        );
        draft = { ...draft, ...prose };
      }

      steps[i].status = "sending";
      options.onStep([...steps]);

      await sendOne(draft, draftHtml("تذكير", draft));

      steps[i].status = "sent";
      sent += 1;
      options.onSent(draft.rows.map((a) => a.obs.obsId));
    } catch (e) {
      steps[i].status = "failed";
      steps[i].error = e instanceof Error ? e.message : "خطأ غير معروف";
      failed += 1;
    }
    options.onStep([...steps]);
  }

  return { sent, failed };
}
