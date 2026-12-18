// Vercel Serverless Function — اختبار فاعلية ضابط على دليل مرفق.
import Anthropic from "@anthropic-ai/sdk";
import { runControlTest, validateControlTestRequest } from "./_controlTest.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      error: "مفتاح Anthropic API غير مهيأ. أضِفه في server/.env أو في إعدادات Vercel.",
    });
    return;
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }

  const invalid = validateControlTestRequest(body);
  if (invalid) {
    res.status(400).json({ error: invalid });
    return;
  }

  try {
    const client = new Anthropic({ apiKey });
    const model = process.env.CLAUDE_MODEL || "claude-sonnet-4-6";
    const result = await runControlTest(client, model, body.fileBase64, body.mediaType, body.row);
    res.status(200).json(result);
  } catch (err) {
    const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
    res.status(status).json({
      error: err?.error?.error?.message || err?.message || "تعذّر تنفيذ اختبار الضابط.",
    });
  }
}
