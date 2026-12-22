// The only serverless endpoint. Keys stay here; the browser only ever sees { data, meta }.
import { requestSchema } from '../src/game/aiContract.js';
import { runDirector } from '../server/runDirector.js';

const MAX_BODY_CHARS = 4000;

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export async function POST(request: Request): Promise<Response> {
  // Browsers label cross-site calls themselves; other sites may not spend this quota.
  if (request.headers.get('sec-fetch-site') === 'cross-site') return reply({ error: 'forbidden' }, 403);

  const text = await request.text();
  if (text.length > MAX_BODY_CHARS) return reply({ error: 'too_large' }, 413);

  let body: unknown;
  try { body = JSON.parse(text); } catch { return reply({ error: 'invalid_json' }, 400); }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return reply({ error: 'invalid_request' }, 400);

  return reply(await runDirector(parsed.data));
}
