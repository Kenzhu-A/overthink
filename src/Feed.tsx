import type { State } from './game/types';
const panel = 'rounded-md border border-[#72f0e0]/40 bg-[#0d1522]/90 p-3';
export function Feed({ s, open, toggle }: { s: State; open: boolean; toggle: () => void }) {
  const d = s.director, b = s.bounty, t = d?.meta.telemetrySnapshot;
  const name = d && { gemini: 'Gemini', groq: 'Groq', fallback: 'Local Fallback' }[d.meta.provider];
  return <>
    {b && <p className="pointer-events-none absolute left-3 top-36 max-w-[55%] rounded-md bg-[#0d1522]/85 px-3 py-1 text-xs text-[#ffdfa0]">Bounty: {b.title} ({b.state}) +{b.bonusScore}</p>}
    {d && d.t > 0 && !s.offer && <div className={`pointer-events-none absolute inset-x-0 top-52 mx-auto w-80 max-w-[90%] text-center text-sm sm:top-4 ${panel}`} role="status">
      <p className="text-lg text-[#72f0e0]">{d.meta.provider === 'fallback' ? 'OFFLINE RULES' : 'AI ADAPTED'}: {d.r.hollowMutation.name}</p><p>{d.change}</p></div>}
    {s.toast && s.toast.t > 0 && <p className="pointer-events-none absolute inset-x-0 bottom-28 mx-auto w-fit rounded-full bg-[#f6b756] px-4 py-1 text-sm text-[#0d1522]" role="status">{s.toast.text}</p>}
    <button className="absolute right-3 top-16 cursor-pointer rounded-full border border-[#72f0e0]/40 bg-[#0d1522]/80 px-3 py-1 text-xs text-[#72f0e0]" aria-expanded={open} onClick={e => { toggle(); e.currentTarget.blur(); }}>✦ Director (Tab)</button>
    {open && <aside className={`absolute bottom-44 right-3 top-28 z-10 w-72 max-w-[85%] overflow-y-auto text-xs ${panel}`}>
      {!d || !t ? <p>No adaptation yet. Light a stone.</p> : <>
        <p className="text-sm text-[#72f0e0]">{name}, {d.meta.latencyMs} ms{d.meta.cached ? ' (cached)' : ''}</p><p className="opacity-70">{d.meta.model}</p>
        <p className="mt-2">Sent: sprint {Math.round(t.sprintRatio * 100)}%, oil {t.oilPercent}%, decoys {t.decoysUsed}, flares {t.flaresFired}, closest call {t.closestCall}</p>
        <p className="mt-2">{d.r.hollowMutation.name}: {d.r.hollowMutation.reasonTag}</p><p className="italic">{d.r.reasoning}</p>
        <p className="mt-2">Hazards: {d.change}. Now active: {s.hazards.length}{s.sunk ? `, bridge sunk ${Math.ceil(s.sunk.t)}s` : ''}.</p>
        {b && <p>Bounty: {b.title}, {b.state}{b.conditionType === 'hide_in_reeds' ? ` (${Math.min(2, b.progress).toFixed(1)}/2s)` : ''}</p>}
        <ol className="mt-2 border-t border-white/10 pt-2">{s.log.map((l, i) => <li key={i} className="mb-1">Night {l.night}: {l.name}. {l.change}. {l.result}</li>)}</ol>
      </>}
    </aside>}
  </>;
}
