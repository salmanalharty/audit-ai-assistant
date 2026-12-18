// تصدير برنامج المراجعة وقائمة المتطلبات إلى Excel.
// فرق المراجعة تعمل على إكسل فعلياً، فالبرنامج الذي لا يخرج منه ناقص.
import * as XLSX from "xlsx";
import type { Engagement, PbcItem, RcmRow } from "../types/engagement";
import { getControl } from "../data/controlCatalog";

function controlLabel(ids: string[]): string {
  return ids
    .map((id) => {
      const c = getControl(id);
      return c ? `${c.id} — ${c.title}` : id;
    })
    .join("\n");
}

function rcmRow(r: RcmRow, stepName: string, scopeTitle: string) {
  return {
    "مرجع ورقة العمل": r.wpRef,
    "مجال النطاق": scopeTitle || r.scopeItemId,
    "خطوة العملية": stepName || r.processStepId,
    المخاطر: r.riskDescription,
    "هدف الرقابة": r.controlObjective,
    "الضابط القائم": r.existingControl,
    "نوع الضابط": r.controlType,
    "طبيعة الضابط": r.controlNature,
    "تكرار التطبيق": r.frequency,
    "الضوابط المرجعية": controlLabel(r.frameworkRefs),
    الأثر: r.impact,
    الاحتمالية: r.likelihood,
    "المخاطر المتأصلة": r.inherentRisk,
    "المخاطر المتبقية": r.residualRisk,
    "أسلوب الاختبار": r.testMethod,
    "حجم العينة ومنهجها": r.sampleBasis,
    "خطوات الاختبار": r.testSteps,
    "فحص الدليل": r.evidenceNote,
    "نتيجة الاختبار": r.testResult,
  };
}

function pbcRow(p: PbcItem) {
  return {
    "مرجع البند": p.ref,
    المطلوب: p.title,
    التفصيل: p.description,
    "أوراق العمل المرتبطة": p.relatedWpRefs.join("، "),
    "الصيغة المطلوبة": p.format,
  };
}

export function exportRcmToExcel(e: Engagement): void {
  const stepName = new Map((e.process?.steps ?? []).map((s) => [s.id, s.name]));
  const scopeTitle = new Map((e.scope?.items ?? []).map((s) => [s.id, s.title]));

  const wb = XLSX.utils.book_new();

  // ورقة المعلومات العامة — ملف المراجعة يبدأ بغلاف
  const cover = [
    { الحقل: "العملية", القيمة: e.operationName },
    { الحقل: "السنة", القيمة: e.operationYear },
    { الحقل: "نوع المراجعة", القيمة: e.auditType },
    { الحقل: "الإدارة تحت المراجعة", القيمة: e.department },
    { الحقل: "المراجع المسؤول", القيمة: e.owner },
    { الحقل: "فترة المراجعة", القيمة: `${e.scope?.periodFrom ?? ""} — ${e.scope?.periodTo ?? ""}` },
    { الحقل: "أهداف المراجعة", القيمة: (e.scope?.objectives ?? []).join("\n") },
    { الحقل: "الاستثناءات", القيمة: (e.scope?.exclusions ?? []).join("\n") },
    { الحقل: "عدد صفوف البرنامج", القيمة: e.rcm.length },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cover), "معلومات العملية");

  const rcmSheet = XLSX.utils.json_to_sheet(
    e.rcm.map((r) =>
      rcmRow(r, stepName.get(r.processStepId) ?? "", scopeTitle.get(r.scopeItemId) ?? "")
    )
  );
  // عرض أعمدة معقول — وإلا خرج الملف بأعمدة ضيقة غير قابلة للقراءة
  rcmSheet["!cols"] = [
    { wch: 14 }, { wch: 24 }, { wch: 20 }, { wch: 46 }, { wch: 36 }, { wch: 40 },
    { wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 34 }, { wch: 7 }, { wch: 9 },
    { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 26 }, { wch: 60 }, { wch: 26 }, { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, rcmSheet, "برنامج المراجعة RCM");

  if (e.pbc.length > 0) {
    const pbcSheet = XLSX.utils.json_to_sheet(e.pbc.map(pbcRow));
    pbcSheet["!cols"] = [{ wch: 12 }, { wch: 34 }, { wch: 60 }, { wch: 22 }, { wch: 26 }];
    XLSX.utils.book_append_sheet(wb, pbcSheet, "قائمة المتطلبات الأولية");
  }

  if (e.process) {
    const steps = e.process.steps.map((s) => ({
      المعرّف: s.id,
      الخطوة: s.name,
      الوصف: s.description,
      "الجهة المنفّذة": s.owner,
      الأنظمة: s.systems,
    }));
    const ws = XLSX.utils.json_to_sheet(steps);
    ws["!cols"] = [{ wch: 10 }, { wch: 28 }, { wch: 60 }, { wch: 24 }, { wch: 24 }];
    XLSX.utils.book_append_sheet(wb, ws, "فهم العملية");
  }

  const safe = e.operationName.replace(/[\\/:*?"<>|]/g, "-");
  XLSX.writeFile(wb, `برنامج_المراجعة_${safe}_${e.operationYear}.xlsx`);
}
