// رفع الأدلة وربطها بأوراق العمل.
//
// الدليل يُرفع **مرة واحدة للعملية** وتشير إليه الصفوف — لأن مستنداً واحداً
// (سياسة، تصدير إعدادات) يخدم عادةً عدة صفوف، فرفعه لكل صف هدر في الوقت
// والكلفة معاً.
import { useRef, useState } from "react";
import { UploadCloud, FileText, Trash2, Link2, AlertTriangle, Paperclip } from "lucide-react";
import type { EvidenceFile, PbcItem, RcmRow } from "../../types/engagement";
import { ALLOWED_EVIDENCE_TYPES, MAX_EVIDENCE_BYTES } from "../../utils/evidenceLimits";

export function EvidencePanel({
  evidence,
  rows,
  pbc,
  presentIds,
  onUpload,
  onRemove,
  onToggleLink,
}: {
  evidence: EvidenceFile[];
  rows: RcmRow[];
  pbc: PbcItem[];
  /** الأدلة التي ما زال ملفها موجوداً في هذا المتصفح */
  presentIds: Set<string>;
  onUpload: (file: File, pbcRef: string) => void;
  onRemove: (evidenceId: string) => void;
  onToggleLink: (wpRef: string, evidenceId: string) => void;
}) {
  const [pbcRef, setPbcRef] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function handle(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!ALLOWED_EVIDENCE_TYPES.includes(file.type)) {
      setError("صيغة الملف غير مدعومة. المسموح: PDF أو صورة.");
      return;
    }
    if (file.size > MAX_EVIDENCE_BYTES) {
      setError(
        `حجم الملف ${(file.size / 1e6).toFixed(1)} ميغابايت ويتجاوز الحد (${(
          MAX_EVIDENCE_BYTES / 1e6
        ).toFixed(1)}).`
      );
      return;
    }
    onUpload(file, pbcRef);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-3 flex-wrap">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-slate-500 text-xs">البند الذي جاء الدليل رداً عليه</span>
          <select
            value={pbcRef}
            onChange={(e) => setPbcRef(e.target.value)}
            className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-navy/30 max-w-[320px]"
          >
            <option value="">— غير محدّد —</option>
            {pbc.map((p) => (
              <option key={p.ref} value={p.ref}>
                {p.ref} — {p.title}
              </option>
            ))}
          </select>
        </label>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => handle(e.target.files?.[0])}
      />

      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handle(e.dataTransfer.files?.[0]);
        }}
        className="border-2 border-dashed border-slate-300 rounded-xl p-5 text-center cursor-pointer hover:border-navy hover:bg-navy-50/30 transition-colors"
      >
        <UploadCloud size={22} className="mx-auto text-slate-400" />
        <p className="text-sm text-slate-700 font-medium mt-2">
          اسحب أدلة الإدارة هنا أو اضغط للاختيار
        </p>
        <p className="nums text-xs text-slate-500 mt-1">
          PDF أو صورة · حتى {(MAX_EVIDENCE_BYTES / 1e6).toFixed(1)} ميغابايت للملف
        </p>
      </div>

      {error && (
        <p className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          {error}
        </p>
      )}

      {evidence.length === 0 ? (
        <p className="text-xs text-slate-500">لم تُرفع أدلة بعد.</p>
      ) : (
        <div className="space-y-2.5">
          {evidence.map((f) => {
            const missing = !presentIds.has(f.id);
            const linked = rows.filter((r) => r.evidenceIds.includes(f.id));
            return (
              <div
                key={f.id}
                className={`border rounded-xl p-3 space-y-2.5 ${
                  missing ? "border-amber-300 bg-amber-50/40" : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="flex items-start gap-2 min-w-0">
                    <FileText size={15} className="shrink-0 mt-0.5 text-navy" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 break-all">{f.name}</p>
                      <p className="nums text-[11px] text-slate-500">
                        {(f.size / 1024).toFixed(0)} كيلوبايت
                        {f.pbcRef && ` · رداً على ${f.pbcRef}`} · مرتبط بـ {linked.length} ورقة عمل
                      </p>
                      {missing && (
                        <p className="flex items-center gap-1 text-[11px] text-amber-800 mt-0.5">
                          <AlertTriangle size={11} />
                          الملف غير موجود في هذا المتصفح — أعد رفعه لإعادة الاختبار
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => onRemove(f.id)}
                    className="shrink-0 text-red-500 hover:bg-red-50 rounded p-1"
                    aria-label={`حذف ${f.name}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>

                <div>
                  <p className="flex items-center gap-1.5 text-[11px] text-slate-500 mb-1.5">
                    <Link2 size={12} />
                    اربط الدليل بأوراق العمل التي يخدمها
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {rows.map((r) => {
                      const on = r.evidenceIds.includes(f.id);
                      return (
                        <button
                          key={r.wpRef}
                          onClick={() => onToggleLink(r.wpRef, f.id)}
                          title={r.riskDescription}
                          className={`nums text-[11px] px-2 py-1 rounded-lg border transition-colors ${
                            on
                              ? "bg-navy text-white border-navy"
                              : "bg-white text-slate-500 border-slate-300 hover:border-navy"
                          }`}
                        >
                          {on && <Paperclip size={10} className="inline ms-0.5" />}
                          {r.wpRef}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
