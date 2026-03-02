import { GoogleGenAI } from "@google/genai";
import { AI_MODELS, TASK_COMPLEXITY, type AIModelId } from "@shared/schema";
import { db } from "../db";
import { platformSettings } from "@shared/schema";
import { eq } from "drizzle-orm";
import { agentBus } from "./agentEvents";

export interface ModelCallResult {
  text: string;
  model: AIModelId;
  tokensUsed: number;
  costUsd: number;
  fallback: boolean;
}

function getGeminiClient() {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  return key ? new GoogleGenAI({ apiKey: key }) : null;
}

async function callGemini(prompt: string, jsonMode = false): Promise<{ text: string; tokens: number }> {
  const client = getGeminiClient();
  if (!client) throw new Error("GEMINI_API_KEY not configured");
  const config: any = { temperature: 0.7, maxOutputTokens: 4096 };
  if (jsonMode) config.responseMimeType = "application/json";
  const response = await client.models.generateContent({
    model: "gemini-2.5-pro",
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config,
  });
  const text = response.text || "";
  const tokens = text.length / 4;
  return { text, tokens: Math.ceil(tokens) };
}

async function callOpenAI(prompt: string, jsonMode = false): Promise<{ text: string; tokens: number }> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY not configured");
  const body: any = {
    model: "gpt-4o",
    messages: [{ role: "user", content: prompt }],
    temperature: 0.7,
    max_tokens: 4096,
  };
  if (jsonMode) body.response_format = { type: "json_object" };
  const resp = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  if (!resp.ok) throw new Error(`OpenAI API error: ${resp.status}`);
  const data = await resp.json();
  const text = data.choices?.[0]?.message?.content || "";
  const tokens = data.usage?.total_tokens || Math.ceil(text.length / 4);
  return { text, tokens };
}

async function callClaude(prompt: string, jsonMode = false): Promise<{ text: string; tokens: number }> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY not configured");
  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 4096,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!resp.ok) throw new Error(`Claude API error: ${resp.status}`);
  const data = await resp.json();
  const text = data.content?.[0]?.text || "";
  const tokens = (data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0);
  return { text, tokens: tokens || Math.ceil(text.length / 4) };
}

export function getAvailableModels(): Array<{ id: AIModelId; name: string; available: boolean; provider: string }> {
  return (Object.entries(AI_MODELS) as Array<[AIModelId, typeof AI_MODELS[AIModelId]]>).map(([id, m]) => ({
    id,
    name: m.name,
    provider: m.provider,
    available:
      m.provider === "google" ? !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) :
      m.provider === "openai" ? !!process.env.OPENAI_API_KEY :
      m.provider === "anthropic" ? !!process.env.ANTHROPIC_API_KEY :
      false,
  }));
}

export function getOptimalModel(taskType: string, complexity: keyof typeof TASK_COMPLEXITY = "moderate"): AIModelId {
  const available = getAvailableModels().filter(m => m.available);
  if (available.length === 0) return "gemini-2.5-pro";

  const preferred = TASK_COMPLEXITY[complexity]?.preferredModel || "gemini-2.5-pro";
  if (available.find(m => m.id === preferred)) return preferred;

  for (const [id, model] of Object.entries(AI_MODELS) as Array<[AIModelId, typeof AI_MODELS[AIModelId]]>) {
    if (available.find(m => m.id === id) && model.bestFor.includes(taskType as any)) return id;
  }

  return available[0]?.id || "gemini-2.5-pro";
}

export async function callModel(
  modelId: AIModelId,
  prompt: string,
  options: { jsonMode?: boolean } = {}
): Promise<ModelCallResult> {
  const model = AI_MODELS[modelId];
  let fallback = false;

  try {
    let result: { text: string; tokens: number };
    if (model.provider === "google") {
      result = await callGemini(prompt, options.jsonMode);
    } else if (model.provider === "openai") {
      result = await callOpenAI(prompt, options.jsonMode);
    } else if (model.provider === "anthropic") {
      result = await callClaude(prompt, options.jsonMode);
    } else {
      throw new Error(`Unknown provider: ${model.provider}`);
    }

    const costUsd = (result.tokens / 1000) * model.costPer1kTokens;
    return { text: result.text, model: modelId, tokensUsed: result.tokens, costUsd, fallback: false };
  } catch (err: any) {
    agentBus.log("System", `Model ${modelId} failed: ${err.message} — falling back to Gemini`, "warn");
    fallback = true;
    if (modelId !== "gemini-2.5-pro") {
      try {
        const result = await callGemini(prompt, options.jsonMode);
        const costUsd = (result.tokens / 1000) * AI_MODELS["gemini-2.5-pro"].costPer1kTokens;
        return { text: result.text, model: "gemini-2.5-pro", tokensUsed: result.tokens, costUsd, fallback: true };
      } catch { /* fall through */ }
    }
    throw err;
  }
}

export async function getDefaultModel(): Promise<AIModelId> {
  try {
    const [row] = await db.select().from(platformSettings).where(eq(platformSettings.key, "defaultModel"));
    if (row && row.value in AI_MODELS) return row.value as AIModelId;
  } catch { /* ignore */ }
  return "gemini-2.5-pro";
}

export async function setDefaultModel(modelId: AIModelId): Promise<void> {
  const existing = await db.select().from(platformSettings).where(eq(platformSettings.key, "defaultModel"));
  if (existing.length > 0) {
    await db.update(platformSettings).set({ value: modelId, updatedAt: new Date() }).where(eq(platformSettings.key, "defaultModel"));
  } else {
    await db.insert(platformSettings).values({ key: "defaultModel", value: modelId });
  }
}

export async function getSetting(key: string): Promise<string | null> {
  try {
    const [row] = await db.select().from(platformSettings).where(eq(platformSettings.key, key));
    return row?.value || null;
  } catch { return null; }
}

export async function setSetting(key: string, value: string): Promise<void> {
  const existing = await db.select().from(platformSettings).where(eq(platformSettings.key, key));
  if (existing.length > 0) {
    await db.update(platformSettings).set({ value, updatedAt: new Date() }).where(eq(platformSettings.key, key));
  } else {
    await db.insert(platformSettings).values({ key, value });
  }
}
