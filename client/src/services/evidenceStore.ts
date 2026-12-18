// تخزين ملفات الأدلة في IndexedDB.
//
// لماذا لا localStorage؟ لأنه نصّي ومحدود بميغابايتات قليلة، وملف دليل واحد
// قد يبلغ 3 ميغابايت. IndexedDB يخزّن الـ Blob كما هو.
//
// الفصل مقصود: البيانات الوصفية (الاسم، الحجم، الارتباطات) تعيش في مخزن
// العملية مع بقية المستند، و**الملف نفسه** هنا. فلو تعذّر فتح IndexedDB بقيت
// نتائج الاختبارات والملاحظات سليمة، وفُقد الملف وحده.
const DB_NAME = "audit-ai-evidence";
const STORE = "files";
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("تعذّر فتح مخزن الأدلة."));
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("فشل في مخزن الأدلة."));
        t.oncomplete = () => db.close();
      })
  );
}

export async function putEvidence(id: string, file: File): Promise<void> {
  await tx("readwrite", (s) => s.put(file, id));
}

export async function getEvidence(id: string): Promise<File | null> {
  try {
    const value = await tx<File | undefined>("readonly", (s) => s.get(id));
    return value ?? null;
  } catch {
    return null;
  }
}

export async function deleteEvidence(id: string): Promise<void> {
  try {
    await tx("readwrite", (s) => s.delete(id));
  } catch {
    // تجاهل: فشل الحذف لا يجوز أن يُسقط الواجهة
  }
}

/** أي الأدلة ما زالت ملفاتها موجودة فعلاً — تُستخدم لتمييز المفقود بعد مسح التخزين */
export async function presentEvidenceIds(ids: string[]): Promise<Set<string>> {
  const present = new Set<string>();
  for (const id of ids) {
    const f = await getEvidence(id);
    if (f) present.add(id);
  }
  return present;
}

/** تحويل الملف إلى base64 بلا بادئة data: */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("تعذّرت قراءة الملف."));
    reader.readAsDataURL(file);
  });
}
