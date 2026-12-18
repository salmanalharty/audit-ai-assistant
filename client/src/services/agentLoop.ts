// حلقة استخدام الأدوات — البنية المشتركة لكل الوكلاء في المنصة.
//
// الفرق بين هذا وبين كل ما سبقه في المشروع: الاستدعاءات السابقة كانت نداءً
// واحداً بمخرَج معروف الشكل. هنا **النموذج يقرّر** أي أداة يستدعي ومتى يتوقف،
// فعدد الخطوات وترتيبها غير معروفين قبل التشغيل — وهذا هو تعريف الوكيل.
//
// كل نداء أداة يُسجَّل في `trace` ويُعرض للمستخدم، فيبقى مسار استدلال الوكيل
// قابلاً للمراجعة — وهو شرط لا تنازل عنه في بيئة المراجعة الداخلية.

/** تعريف أداة بصيغة Anthropic */
export interface ToolSpec {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

/** منفّذ الأداة — دالة نقية تعمل على البيانات المحمّلة في المتصفح */
export type ToolRunner = (input: Record<string, unknown>) => unknown;

export interface ToolKit {
  specs: ToolSpec[];
  runners: Record<string, ToolRunner>;
  /** وصف عربي مختصر لما تفعله الأداة بهذه المدخلات — للعرض الحيّ */
  describe?: (name: string, input: Record<string, unknown>) => string;
}

export type StepStatus = "running" | "done" | "failed";

export interface AgentStep {
  kind: "thinking" | "tool";
  /** نص تفكير النموذج، أو وصف نداء الأداة */
  label: string;
  toolName?: string;
  input?: Record<string, unknown>;
  status: StepStatus;
  /** ملخص قصير لنتيجة الأداة */
  resultSummary?: string;
  error?: string;
}

export interface AgentRunResult {
  answer: string;
  steps: AgentStep[];
  toolCalls: number;
  stoppedBy: "answer" | "max_steps" | "error";
  error?: string;
}

interface ContentBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
}

interface TurnResponse {
  stopReason: string;
  content: ContentBlock[];
  error?: string;
}

async function turn(
  system: string,
  messages: unknown[],
  tools: ToolSpec[],
  maxTokens: number
): Promise<TurnResponse> {
  const res = await fetch("/api/agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ system, messages, tools, maxTokens }),
  });
  const data = (await res.json().catch(() => ({}))) as TurnResponse;
  if (!res.ok) throw new Error(data?.error || "تعذّر تشغيل الوكيل.");
  return data;
}

/** اختصار نتيجة الأداة حتى لا يتضخّم الحوار ولا تبطؤ الحلقة */
function trimResult(value: unknown, maxChars: number): string {
  const json = JSON.stringify(value ?? null);
  if (json.length <= maxChars) return json;
  return (
    json.slice(0, maxChars) +
    `… [اختُصرت النتيجة: ${json.length} محرفاً. استخدم مُرشِّحات أضيق للحصول على تفصيل أدق]`
  );
}

function summarize(value: unknown): string {
  if (Array.isArray(value)) return `${value.length} صفاً`;
  if (value && typeof value === "object") {
    const keys = Object.keys(value as object);
    return keys.length <= 4 ? keys.join("، ") : `${keys.length} حقلاً`;
  }
  return String(value ?? "—");
}

export interface RunOptions {
  system: string;
  question: string;
  kit: ToolKit;
  /** سقف دورات الحلقة — حماية من التكرار اللانهائي ومن تضخّم الكلفة */
  maxSteps?: number;
  /**
   * سقف مخرجات الدورة الواحدة. الوكيل الذي يبني مخرَجاً كبيراً (خطة من عشرين
   * عملية بمبرراتها) يحتاج سقفاً عالياً، وإلا قُطع نداء الأداة في منتصفه.
   */
  maxTokens?: number;
  onStep: (steps: AgentStep[]) => void;
}

export async function runToolAgent(options: RunOptions): Promise<AgentRunResult> {
  const { system, question, kit, onStep } = options;
  const maxSteps = options.maxSteps ?? 12;
  const maxTokens = options.maxTokens ?? 2048;

  const messages: unknown[] = [{ role: "user", content: question }];
  const steps: AgentStep[] = [];
  let toolCalls = 0;

  for (let i = 0; i < maxSteps; i += 1) {
    let response: TurnResponse;
    try {
      response = await turn(system, messages, kit.specs, maxTokens);
    } catch (e) {
      const error = e instanceof Error ? e.message : "خطأ غير معروف";
      return { answer: "", steps, toolCalls, stoppedBy: "error", error };
    }

    const textBlocks = response.content.filter((b) => b.type === "text" && b.text?.trim());
    const toolUses = response.content.filter((b) => b.type === "tool_use");

    // النموذج يشرح ما ينوي فعله قبل نداء الأداة — نعرضه كخطوة تفكير
    for (const t of textBlocks) {
      if (toolUses.length > 0) {
        steps.push({ kind: "thinking", label: t.text!.trim(), status: "done" });
      }
    }

    // قطع بسبب سقف المخرجات: الرد ناقص وقد يكون نداء أداة مبتوراً — لا يجوز
    // أن نعامله كإجابة نهائية، فذلك يُخفي الخلل خلف نتيجة تبدو سليمة.
    if (response.stopReason === "max_tokens") {
      onStep([...steps]);
      return {
        answer: "",
        steps,
        toolCalls,
        stoppedBy: "error",
        error:
          "تجاوز رد النموذج الحد الأقصى للمخرجات قبل اكتماله. جرّب نطاقاً أضيق أو ارفع السقف.",
      };
    }

    if (response.stopReason !== "tool_use" || toolUses.length === 0) {
      const answer = textBlocks.map((b) => b.text!.trim()).join("\n\n");
      onStep([...steps]);
      return { answer, steps, toolCalls, stoppedBy: "answer" };
    }

    messages.push({ role: "assistant", content: response.content });

    const results: unknown[] = [];
    for (const call of toolUses) {
      const name = String(call.name);
      const input = (call.input ?? {}) as Record<string, unknown>;
      const step: AgentStep = {
        kind: "tool",
        toolName: name,
        input,
        label: kit.describe?.(name, input) ?? name,
        status: "running",
      };
      steps.push(step);
      onStep([...steps]);
      toolCalls += 1;

      const runner = kit.runners[name];
      if (!runner) {
        step.status = "failed";
        step.error = "أداة غير معروفة";
        results.push({
          type: "tool_result",
          tool_use_id: call.id,
          is_error: true,
          content: `الأداة ${name} غير موجودة.`,
        });
        onStep([...steps]);
        continue;
      }

      try {
        const value = runner(input);
        step.status = "done";
        step.resultSummary = summarize(value);
        results.push({
          type: "tool_result",
          tool_use_id: call.id,
          content: trimResult(value, 6000),
        });
      } catch (e) {
        step.status = "failed";
        step.error = e instanceof Error ? e.message : "فشل تنفيذ الأداة";
        results.push({
          type: "tool_result",
          tool_use_id: call.id,
          is_error: true,
          content: step.error,
        });
      }
      onStep([...steps]);
    }

    messages.push({ role: "user", content: results });
  }

  return {
    answer: "",
    steps,
    toolCalls,
    stoppedBy: "max_steps",
  };
}
