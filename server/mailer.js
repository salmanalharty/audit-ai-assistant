// ناقل البريد المحلي (SMTP) — للعرض التوضيحي من جهاز المستخدم.
//
// هذا الملف موجود في `server/` وليس في `client/api/` عن قصد: الوكيل الذي
// يرسل تلقائياً بلا موافقة يجب ألّا يكون موجوداً أصلاً على أي نشر عام.
// دوال Vercel لا ترى هذا الملف، فالإرسال التلقائي محصور في الجهاز المحلي.
import nodemailer from "nodemailer";

/**
 * قفل المستلم: كل رسالة تذهب إلى هذا العنوان مهما كان المستلم الاسمي.
 * بيانات المنصة وهمية وعناوينها (@company.sa) غير حقيقية، فلا يجوز أن
 * يحاول الوكيل مراسلتها. وهذا أيضاً ما طلبه المستخدم: عنوان واحد ثابت.
 */
function lockedRecipient() {
  return process.env.MAIL_TO;
}

/** سقف عدد الرسائل في التشغيل الواحد — يمنع إغراق الصندوق بنقرة واحدة */
export const MAX_PER_RUN = 10;

/**
 * جوجل تعرض كلمة مرور التطبيق مقسّمة بمسافات للقراءة («abcd efgh ijkl mnop»)
 * بينما الكلمة الفعلية بلا مسافات — فننزعها حتى لا يفشل الاتصال بلا سبب واضح.
 */
function smtpPass() {
  return (process.env.SMTP_PASS || "").replace(/\s+/g, "");
}

export function mailerStatus() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = smtpPass();
  const to = lockedRecipient();
  return {
    enabled: Boolean(host && user && pass && to),
    host: host || null,
    from: process.env.MAIL_FROM || user || null,
    // نكشف المستلم عمداً: هو ضمانة ظاهرة للمستخدم بأن لا بريد يغادر إليه هو
    to: to || null,
    maxPerRun: MAX_PER_RUN,
  };
}

let cached = null;

function transport() {
  if (cached) return cached;
  const port = Number(process.env.SMTP_PORT || 587);
  cached = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    // 465 = TLS ضمني، و587 = STARTTLS بعد الاتصال
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: smtpPass() },
    // مُهَل صريحة: المهلة الافتراضية في nodemailer دقيقتان، فتبدو الواجهة
    // معلّقة بلا سبب على شبكة تحجب المنفذ. خمس عشرة ثانية تكفي للحكم.
    connectionTimeout: 15000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
  return cached;
}

/**
 * ترجمة خطأ SMTP إلى سبب يفهمه المستخدم ويستطيع التصرّف بناءً عليه.
 *
 * بلا هذه الدالة كانت الواجهة تعرض «تعذَّر إرسال الرسالة» وحدها — وهي جملة
 * لا تُفرّق بين منفذ محجوب وكلمة مرور خاطئة وعنوان مرفوض، فيضيع وقت المستخدم
 * في البحث عن خطأ ليس عنده. والأسوأ أن بعض أخطاء الشبكة تصل بـ message فارغ،
 * فلا يبقى على الشاشة إلا الجملة العامة.
 */
export function describeMailError(err, { host, port } = {}) {
  const code = err?.code || err?.errno || "";
  const where = `${host || process.env.SMTP_HOST}:${port || process.env.SMTP_PORT || 587}`;
  const raw = String(err?.message || "").trim();

  if (code === "ETIMEDOUT" || code === "ECONNREFUSED" || code === "EHOSTUNREACH") {
    return (
      `تعذّر الوصول إلى ${where} (${code}). ` +
      `المنفذ محجوب على هذه الشبكة — وهو شائع في شبكات الجهات الحكومية والشركات. ` +
      `جرّب شبكة أخرى (نقطة اتصال الجوال مثلاً) أو استخدم إرسالاً عبر HTTPS بدل SMTP.`
    );
  }
  if (code === "EAUTH") {
    return (
      `رفض خادم البريد بيانات الدخول (${code}). ` +
      `تأكّد أن SMTP_PASS كلمة مرور تطبيق من جوجل (16 حرفاً) لا كلمة مرور الحساب، ` +
      `وأن التحقق بخطوتين مفعَّل على ${process.env.SMTP_USER || "الحساب"}.` +
      (raw ? ` رد الخادم: ${raw}` : "")
    );
  }
  if (code === "ESOCKET" || code === "ECONNECTION") {
    return `انقطع الاتصال بـ ${where} (${code}).${raw ? " " + raw : ""} تحقّق من المنفذ وإعداد TLS.`;
  }
  if (code === "EENVELOPE") {
    return `رفض الخادم عنوان المرسِل أو المستلم (${code}).${raw ? " " + raw : ""}`;
  }
  if (raw) return raw;
  return `فشل الاتصال بـ ${where}${code ? ` (${code})` : ""} دون رسالة من الخادم.`;
}

/** التحقق من بيانات الاعتماد دون إرسال أي رسالة */
export async function verifyMailer() {
  await transport().verify();
}

/**
 * إرسال رسالة واحدة.
 * @param {{subject:string, html:string, intendedTo?:string, intendedName?:string}} msg
 */
export async function sendMail(msg) {
  const to = lockedRecipient();
  if (!to) throw new Error("MAIL_TO غير مضبوط — لا مستلم.");

  const fromAddress = process.env.MAIL_FROM || process.env.SMTP_USER;
  const fromName = process.env.MAIL_FROM_NAME || "إدارة المراجعة الداخلية";

  // المستلم الاسمي يُحفظ في ترويسة وفي بداية الرسالة، ليبقى العرض مفهوماً:
  // «هذه الرسالة كانت ستذهب إلى فلان».
  const banner = msg.intendedName
    ? `<div style="font-family:Tahoma,Arial,sans-serif;font-size:12px;color:#64748b;background:#f1f5f9;border-right:3px solid #c9a94e;padding:8px 12px;margin-bottom:14px" dir="rtl">
         نسخة عرض توضيحي — المستلم الأصلي: <strong>${msg.intendedName}</strong>${
        msg.intendedTo ? ` &lt;${msg.intendedTo}&gt;` : ""
      }
       </div>`
    : "";

  const info = await transport().sendMail({
    from: `"${fromName}" <${fromAddress}>`,
    to,
    subject: msg.subject,
    html: banner + msg.html,
    headers: msg.intendedTo ? { "X-Intended-Recipient": msg.intendedTo } : undefined,
  });

  return { messageId: info.messageId, accepted: info.accepted };
}
