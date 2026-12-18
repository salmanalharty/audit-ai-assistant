// حدود ملفات الأدلة — مصدر واحد تشترك فيه الواجهة والخادم.
// مطابقة لما في api/_controlTest.js: حدّ جسم الطلب في Vercel 4.5MB وترميز
// base64 يضخّم الحجم 4/3، فـ 3MB خام هو السقف الآمن.
export const MAX_EVIDENCE_BYTES = 3_000_000;

export const ALLOWED_EVIDENCE_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
];
