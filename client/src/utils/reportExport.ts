// تصدير تقرير المراجعة عبر طباعة المتصفح — آمن للعربية RTL تماماً،
// بخلاف مكتبات PDF التي تكسر تشكيل الحروف وترتيبها.
import type { Engagement } from "../types/engagement";
import { reportFacts } from "../agents/reporter";
import { formatLocalDate } from "./format";

function esc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function para(s: string): string {
  return esc(s)
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, "<br/>")}</p>`)
    .join("");
}

export function printReport(e: Engagement): void {
  if (!e.report) return;
  const f = reportFacts(e);

  const observations = e.observations
    .map(
      (o, i) => `
      <section class="obs">
        <h3>${i + 1}. ${esc(o.title)}
          <span class="sev sev-${o.severity === "عالي" ? "h" : o.severity === "متوسط" ? "m" : "l"}">${esc(
            o.severity
          )}</span>
        </h3>
        <p class="ref">مرجع ورقة العمل: ${esc(o.wpRef)}</p>
        <p><strong>ملخص الملاحظة:</strong> ${esc(o.condition)}</p>
        <p><strong>المعيار:</strong> ${esc(o.criteria)}</p>
        <p><strong>السبب:</strong> ${esc(o.cause)}</p>
        <p><strong>الأثر:</strong> ${esc(o.effect)}</p>
        <p><strong>التوصية:</strong> ${esc(o.recommendation)}</p>
      </section>`
    )
    .join("");

  const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8">
<title>تقرير المراجعة — ${esc(e.operationName)} ${e.operationYear}</title>
<style>
  @page { margin: 2cm; }
  body { font-family: "IBM Plex Sans Arabic", Tahoma, Arial, sans-serif; color: #1e293b;
         font-size: 12px; line-height: 1.9; }
  h1 { color: #0f2837; font-size: 20px; text-align: center; margin: 0 0 4px; }
  h2 { color: #0f2837; font-size: 14px; border-bottom: 2px solid #eb5a3c;
       padding-bottom: 4px; margin: 22px 0 8px; }
  h3 { color: #0f2837; font-size: 12.5px; margin: 16px 0 4px; }
  .sub { text-align: center; color: #64748b; margin-bottom: 18px; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 11px; }
  th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: right; vertical-align: top; }
  th { background: #0f2837; color: #fff; font-weight: 600; }
  tr:nth-child(even) td { background: #f1f5f9; }
  .obs { page-break-inside: avoid; border-top: 1px solid #e2e8f0; padding-top: 6px; }
  .ref { color: #64748b; font-size: 10.5px; margin: 0 0 6px; }
  .sev { font-size: 10px; padding: 1px 7px; border-radius: 9px; margin-inline-start: 6px; }
  .sev-h { background: #fee2e2; color: #b91c1c; }
  .sev-m { background: #fef3c7; color: #b45309; }
  .sev-l { background: #d1fae5; color: #047857; }
  .note { background: #f8fafc; border-inline-start: 3px solid #eb5a3c; padding: 8px 12px;
          color: #475569; font-size: 11px; }
  p { margin: 5px 0; }
</style></head><body>
  <h1>تقرير المراجعة الداخلية</h1>
  <p class="sub">${esc(e.operationName)} — ${e.operationYear}</p>

  <table>
    <tr><th style="width:170px">الإدارة تحت المراجعة</th><td>${esc(e.department)}</td></tr>
    <tr><th>نوع المراجعة</th><td>${esc(e.auditType)}</td></tr>
    <tr><th>المراجع المسؤول</th><td>${esc(e.owner)}</td></tr>
    <tr><th>فترة المراجعة</th><td>${esc(e.scope?.periodFrom ?? "—")} — ${esc(
      e.scope?.periodTo ?? "—"
    )}</td></tr>
    <tr><th>تاريخ إصدار التقرير</th><td>${formatLocalDate(new Date(e.report.generatedISO))}</td></tr>
  </table>

  <h2>١. الملخص التنفيذي</h2>
  ${para(e.report.executiveSummary)}

  <h2>٢. أهداف المراجعة ونطاقها</h2>
  <ul>${(e.scope?.objectives ?? []).map((o) => `<li>${esc(o)}</li>`).join("")}</ul>
  ${
    (e.scope?.exclusions ?? []).length
      ? `<p><strong>الاستثناءات:</strong></p><ul>${(e.scope?.exclusions ?? [])
          .map((x) => `<li>${esc(x)}</li>`)
          .join("")}</ul>`
      : ""
  }

  <h2>٣. نتائج العمل الميداني</h2>
  <table>
    <tr><th>إجمالي أوراق العمل</th><td>${f.total}</td>
        <th>المُختبَر</th><td>${f.testedCount}</td></tr>
    <tr><th>فعّال</th><td>${f.byResult["فعّال"]}</td>
        <th>فعّال جزئياً</th><td>${f.byResult["فعّال جزئياً"]}</td></tr>
    <tr><th>غير فعّال</th><td>${f.byResult["غير فعّال"]}</td>
        <th>لم يُختبر</th><td>${f.byResult["لم يُختبر"]}</td></tr>
  </table>
  ${
    f.byResult["لم يُختبر"] > 0
      ? `<p class="note">قيد على نطاق العمل: بقيت ${f.byResult["لم يُختبر"]} ورقة عمل دون اختبار لعدم توفّر أدلة كافية، ويحدّ ذلك من شمول رأي المراجعة.</p>`
      : ""
  }

  <h2>٤. الملاحظات والتوصيات (${e.observations.length})</h2>
  ${observations || "<p>لم تُرصد ملاحظات في نطاق هذه المراجعة.</p>"}

  <h2>٥. رأي المراجعة</h2>
  ${para(e.report.overallConclusion)}

  <p class="note">أُعدّ هذا التقرير بمعاونة أدوات ذكاء اصطناعي ضمن منصة المراجعة الداخلية، واعتمده
  المراجع المسؤول. الأرقام الواردة فيه مستخرجة من برنامج المراجعة ونتائج اختباراته.</p>
</body></html>`;

  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(html);
  w.document.close();
  w.focus();
  w.print();
}
