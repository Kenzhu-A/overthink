// Talks to /api/director. Always resolves: a slow, missing or broken endpoint is
// answered by the local fallback. Real answers are cached to spare free-tier quota.
import * as z from 'zod';
import { isCare, metaSchema, responseSchemas, type Action, type DirectorMeta, type DirectorRequest, type Envelope, type RequestOf } from './aiContract';
import { fallbackDirector, hash, normalize, playstyle } from './aiFallback';
import { inDanger } from './care';

const ENDPOINT = '/api/director';
/** Gemini (4.5s) plus Groq (3.5s) plus a little travel time. */
const TIMEOUT_MS = 9000;
const CACHE_KEY = 'overthink.ai.v2';
const MAX_CACHED = 40;
const MAX_LOG = 60;

export interface LogEntry {
  id: number;
  at: number;
  meta: DirectorMeta;
  data: Envelope['data'];
  cached: boolean;
  /** Filled in once the engine has acted on the answer. */
  applied: string | null;
}

/** Identical situations share a key: same words, same floor, same style of play. */
export function cacheKey(req: DirectorRequest): string {
  switch (req.action) {
    case 'spirit_react':
      return `spirit:${req.floorId}:${hash(req.spiritLine)}:${normalize(req.playerChoiceOrText)}:${playstyle(req.telemetrySnapshot)}`;
    case 'world_tweak':
      return `tweak:${req.fromFloor}>${req.toFloor}:${playstyle(req.telemetry)}`;
    case 'compile_worry':
      return `worry:${normalize(req.worry)}`;
  }
}

function parseEnvelope<A extends Action>(action: A, value: unknown): Envelope<A> {
  const { data, meta } = z.object({ data: z.unknown(), meta: metaSchema }).parse(value);
  return { data: responseSchemas[action].parse(data) as Envelope<A>['data'], meta };
}

export class DirectorClient {
  private cache = new Map<string, unknown>();
  private inFlight = new Map<string, Promise<Envelope>>();
  private log: readonly LogEntry[] = [];
  private listeners = new Set<() => void>();
  private nextId = 1;
  /** Goes up when the player clears everything, so late answers are not remembered. */
  private era = 0;

  constructor() {
    try {
      this.cache = new Map(JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? '[]') as [string, unknown][]);
    } catch { /* storage unavailable or corrupt: start empty */ }
  }

  /* External store API for React's useSyncExternalStore. */
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getLog = () => this.log;

  async ask<A extends Action>(req: RequestOf<A>): Promise<{ data: Envelope<A>['data']; entry: number }> {
    const key = cacheKey(req), era = this.era;
    const hit = this.fromCache(req.action as A, key);
    if (hit) return { data: hit.data, entry: this.record(hit, true) };

    const shared = this.inFlight.get(key);
    const pending = shared ?? this.fetchEnvelope(req).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, pending);
    const envelope = (await pending) as Envelope<A>;
    if (era !== this.era) return { data: envelope.data, entry: 0 };
    // Local answers are not cached, so the next try can still reach a real model. Words of real danger are never kept.
    if (envelope.meta.provider !== 'fallback' && !isCare(envelope.data)) this.store(key, envelope);
    return { data: envelope.data, entry: this.record(envelope, shared !== undefined) };
  }

  /** Records the exact change the engine made for a logged answer. */
  markApplied(entry: number, applied: string) {
    this.log = this.log.map((e) => (e.id === entry ? { ...e, applied } : e));
    this.emit();
  }

  /** Drops the log and every cached answer, and with them the words the player typed. */
  forget() {
    this.era++;
    this.cache.clear();
    this.inFlight.clear();
    this.log = [];
    try { sessionStorage.removeItem(CACHE_KEY); } catch { /* nothing was stored */ }
    this.emit();
  }

  private async fetchEnvelope(req: DirectorRequest): Promise<Envelope> {
    const startedAt = Date.now();
    if (inDanger(req)) return fallbackDirector(req, startedAt); // these words never leave the browser
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(req),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseEnvelope(req.action, await res.json());
    } catch {
      return fallbackDirector(req, startedAt);
    }
  }

  private fromCache<A extends Action>(action: A, key: string): Envelope<A> | null {
    if (!this.cache.has(key)) return null;
    try { return parseEnvelope(action, this.cache.get(key)); } catch { this.cache.delete(key); return null; }
  }

  private store(key: string, envelope: Envelope) {
    this.cache.set(key, envelope);
    while (this.cache.size > MAX_CACHED) this.cache.delete(this.cache.keys().next().value!);
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify([...this.cache])); } catch { /* memory cache still works */ }
  }

  private record({ data, meta }: Envelope, cached: boolean): number {
    const id = this.nextId++;
    this.log = [...this.log, { id, at: Date.now(), meta: cached ? { ...meta, latencyMs: 0 } : meta, data, cached, applied: null }].slice(-MAX_LOG);
    this.emit();
    return id;
  }

  private emit() { for (const fn of this.listeners) fn(); }
}
