import { useEffect, useRef, useState } from 'react';
import { formatTime, lanternTally, shareRows, shareText, type DailyResult, type Summit } from '../game/climb';
import { Key } from './bits';
import { Panel } from './Panel';

/** The address goes along only when it is one a friend could open. */
const publicLink = () =>
  location.protocol.startsWith('http') && !/^(localhost|127\.|0\.|10\.|192\.168\.|\[)/.test(location.hostname) ? location.origin + location.pathname : '';

/** Uses the Clipboard API, or the old selection trick where that is blocked. */
async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* try the older way */ }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  try { return document.execCommand('copy'); } catch { return false; } finally { area.remove(); }
}

export function DailyCard({ result, best, onAgain, onClose }: { result: DailyResult; best: DailyResult; onAgain: () => void; onClose: () => void }) {
  const [copied, setCopied] = useState<'idle' | 'yes' | 'no'>('idle');
  return (
    <Panel title={`Daily Climb ${result.date}`} onClose={onClose}>
      <p className="m-0 text-center">
        <span className="block text-[2.4em] leading-tight text-[#ffd27a]">{formatTime(result.seconds, true)}</span>
        <span className="text-[#a9a3b8]">{lanternTally(result.floors)} lanterns. {best === result ? 'That is your best climb today.' : `Your best today is ${formatTime(best.seconds, true)}.`}</span>
      </p>
      <pre className="px-share" aria-label="Your climb as an emoji grid">{shareRows(result.floors).join('\n')}</pre>
      <button className="px-btn" autoFocus onClick={() => void copy(shareText(result, publicLink())).then((ok) => setCopied(ok ? 'yes' : 'no'))}>
        {copied === 'yes' ? 'Copied' : copied === 'no' ? 'Copying is blocked here' : 'Copy to share, no spoilers'}
      </button>
      <div className="flex gap-[0.6em]">
        <button className="px-btn flex-1" onClick={onAgain}>Climb it again</button>
        <button className="px-btn flex-1" onClick={onClose}>Back to the bedroom</button>
      </div>
    </Panel>
  );
}

interface PausedProps { summit: Summit; best: Summit; onRetry: () => void; onFresh: () => void; onClose: () => void }

export function PausedCard({ summit, best, onRetry, onFresh, onClose }: PausedProps) {
  const retry = useRef(onRetry);
  retry.current = onRetry;
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey) retry.current(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  return (
    <Panel title={`Paused at Floor ${summit.floor}`} onClose={onClose}>
      <p className="m-0">That was a lot at once. The climb keeps your place, for a minute or for a month.</p>
      <p className="m-0 text-[#ffd27a]">{summit.metres} m up, {summit.score} points.{best.score > summit.score ? ` Your highest is ${best.metres} m.` : ' Your highest yet.'}</p>
      <button className="px-btn" autoFocus onClick={onRetry}><Key>R</Key> Try floor {summit.floor} again</button>
      <div className="flex gap-[0.6em]">
        <button className="px-btn flex-1" onClick={onFresh}>Fresh climb</button>
        <button className="px-btn flex-1" onClick={onClose}>Rest in the bedroom</button>
      </div>
    </Panel>
  );
}
