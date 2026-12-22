import type { Prompt } from './prompts.js';

export interface Provider {
  id: 'gemini' | 'groq';
  /** Tried in order; a later model only gets the time the earlier ones left. */
  models: readonly string[];
  /** For all of this provider's models together. */
  timeoutMs: number;
  apiKey(): string | undefined;
  ask(prompt: Prompt, model: string, apiKey: string, signal: AbortSignal): Promise<unknown>;
}

const MAX_OUTPUT_TOKENS = 700;

async function postJson(url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function parseJsonText(text: string | undefined): unknown {
  if (!text) throw new Error('empty response');
  return JSON.parse(text);
}

interface GeminiReply { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] }

/** Gemini 3.5+ takes no temperature, top_p or top_k, and must not be given a prefilled model turn. */
export const gemini: Provider = {
  id: 'gemini',
  models: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'], // 3.5 answers 503 when it is in high demand
  timeoutMs: 4500,
  apiKey: () => process.env.GEMINI_API_KEY,
  async ask(prompt, model, apiKey, signal) {
    const reply = (await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      { 'x-goog-api-key': apiKey },
      {
        system_instruction: { parts: [{ text: prompt.system }] },
        contents: [{ role: 'user', parts: [{ text: prompt.user }] }],
        generation_config: {
          response_mime_type: 'application/json',
          response_json_schema: prompt.schema,
          thinking_config: { thinking_level: 'minimal' },
          max_output_tokens: MAX_OUTPUT_TOKENS,
        },
      },
      signal,
    )) as GeminiReply;
    const parts = reply.candidates?.[0]?.content?.parts ?? [];
    return parseJsonText(parts.filter((p) => !p.thought).map((p) => p.text ?? '').join(''));
  },
};

interface GroqReply { choices?: { message?: { content?: string } }[] }

export const groq: Provider = {
  id: 'groq',
  models: ['openai/gpt-oss-20b'],
  timeoutMs: 3500,
  apiKey: () => process.env.GROQ_API_KEY,
  async ask(prompt, model, apiKey, signal) {
    const reply = (await postJson(
      'https://api.groq.com/openai/v1/chat/completions',
      { authorization: `Bearer ${apiKey}` },
      {
        model,
        messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }],
        response_format: { type: 'json_schema', json_schema: { name: prompt.name, strict: true, schema: prompt.schema } },
        reasoning_effort: 'low',
        include_reasoning: false,
        max_completion_tokens: MAX_OUTPUT_TOKENS * 2, // reasoning tokens share this budget
      },
      signal,
    )) as GroqReply;
    return parseJsonText(reply.choices?.[0]?.message?.content);
  },
};
