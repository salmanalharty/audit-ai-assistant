// الإرسال الفعلي للمراسلات — معطّل ما لم يُهيَّأ على الخادم.
//
// الرمز يُحفظ في sessionStorage لا localStorage: ينتهي بإغلاق التبويب،
// فلا يبقى سرّ الإرسال مخزّناً على جهاز مشترك.
const TOKEN_KEY = "audit-ai:mail-token";

export interface SendPayload {
  to: string;
  subject: string;
  html: string;
  /** المستلم الاسمي — يظهر في شريط «المستلم الأصلي» أعلى الرسالة */
  intendedTo?: string;
  intendedName?: string;
}

export interface SendStatus {
  enabled: boolean;
  /** هل يطلب الخادم رمز إرسال؟ المحلي لا يطلبه، والنشر العام يطلبه. */
  requiresToken: boolean;
  /** المستلم المقفول إن وُجد (الخادم المحلي) */
  to?: string | null;
}

/** هل الإرسال الفعلي مفعّل على هذا النشر؟ */
const DISABLED: SendStatus = { enabled: false, requiresToken: false };

export async function fetchSendStatus(): Promise<SendStatus> {
  try {
    const res = await fetch("/api/send-email", { cache: "no-store" });
    if (!res.ok) return DISABLED;
    const data = (await res.json()) as Partial<SendStatus>;
    return {
      enabled: Boolean(data?.enabled),
      requiresToken: Boolean(data?.requiresToken),
      to: data?.to ?? null,
    };
  } catch {
    return DISABLED;
  }
}

export function getMailToken(): string {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setMailToken(token: string): void {
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* تخزين معطّل — نكمل بلا حفظ */
  }
}

export function clearMailToken(): void {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* تجاهل */
  }
}

/** إرسال رسالة واحدة. يرمي خطأً مقروءاً عند الرفض أو فشل الخدمة. */
export async function sendEmail(payload: SendPayload, token?: string): Promise<string | null> {
  const res = await fetch("/api/send-email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(token ? { ...payload, token } : payload),
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string; id?: string };
  if (!res.ok) {
    throw new Error(data?.error || "تعذّر إرسال الرسالة.");
  }
  return data?.id ?? null;
}
