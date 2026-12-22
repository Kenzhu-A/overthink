import { finalize } from '../src/game/aiClamp.js';
import { envelope, type DirectorRequest, type Envelope } from '../src/game/aiContract.js';
import { fallbackDirector } from '../src/game/aiFallback.js';
import { inDanger } from '../src/game/care.js';
import { buildPrompt } from './prompts.js';
import { gemini, groq, type Provider } from './providers.js';

/** Gemini and its backup model, then Groq, then local rules. Always resolves, never throws. */
export async function runDirector(req: DirectorRequest, providers: Provider[] = [gemini, groq]): Promise<Envelope> {
  const startedAt = Date.now();
  if (inDanger(req)) return fallbackDirector(req, startedAt);
  const prompt = buildPrompt(req);
  for (const provider of providers) {
    const apiKey = provider.apiKey();
    if (!apiKey) continue;
    const signal = AbortSignal.timeout(provider.timeoutMs);
    for (const model of provider.models) {
      if (signal.aborted) break;
      try {
        const raw = await provider.ask(prompt, model, apiKey, signal);
        return envelope(req, finalize(req, raw), { provider: provider.id, model }, startedAt);
      } catch (error) {
        // Name and status only: never the key, the prompt or the player's words.
        const why = error instanceof Error ? (error.name === 'ZodError' ? 'unusable shape' : error.message) : 'unknown error';
        console.warn(`[director] ${model} failed on ${req.action}: ${why}`);
      }
    }
  }
  return fallbackDirector(req, startedAt);
}
