import { motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { SpiritReaction } from '../game/aiContract';
import { isTyping } from '../game/input';
import type { SpiritScript } from '../game/spirits';
import { CareNote } from './CareNote';

type Phase = { step: 'choose' } | { step: 'thinking'; said: string } | { step: 'done'; reaction: SpiritReaction };

interface Props {
  /** The game loop moves this element so it follows the spirit without re-rendering. */
  anchor: RefObject<HTMLDivElement | null>;
  spirit: SpiritScript;
  /** A panel is open on top, so the bubble takes no input. */
  covered: boolean;
  onAnswer: (text: string) => Promise<SpiritReaction | null>;
  onClose: () => void;
}

const READ_MS = 5200;

/** A small speech bubble over the canvas. The game keeps running underneath. */
export function SpiritBubble({ anchor, spirit, covered, onAnswer, onClose }: Props) {
  const [phase, setPhase] = useState<Phase>({ step: 'choose' });
  const input = useRef<HTMLInputElement>(null);
  const care = phase.step === 'done' && phase.reaction.care;

  const answer = useCallback(async (raw: string) => {
    const said = raw.trim();
    if (!said) return;
    input.current?.blur();
    setPhase({ step: 'thinking', said });
    const reaction = await onAnswer(said);
    if (reaction) setPhase({ step: 'done', reaction });
    else onClose();
  }, [onAnswer, onClose]);

  useEffect(() => {
    if (covered || care) return; // a helpline stays up until the player closes it
    if (phase.step === 'done') {
      const timer = window.setTimeout(onClose, READ_MS);
      return () => window.clearTimeout(timer);
    }
    if (phase.step !== 'choose') return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (e.code === 'Digit1') void answer(spirit.comebacks[0]);
      else if (e.code === 'Digit2') void answer(spirit.comebacks[1]);
      else if (e.code === 'Enter') { e.preventDefault(); input.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase.step, covered, care, answer, onClose, spirit]);

  return (
    <div ref={anchor} inert={covered} className="absolute left-0 top-0 z-10 w-[33em]">
      <motion.div role="dialog" aria-label={`${spirit.name}, a thought spirit`} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.14 }} className="px-bubble" style={{ transformOrigin: '50% 100%' }}>
        <p className="m-0 text-[#c9bdf0]" aria-live="polite">
          {phase.step === 'choose' && spirit.line}
          {phase.step === 'thinking' && <span className="text-[#8d879a]">"{phase.said}"</span>}
          {phase.step === 'done' && <span className="text-[#ffe7b0]">{phase.reaction.reply}</span>}
        </p>
        {phase.step === 'choose' && (
          <>
            <div className="mt-[0.5em] flex gap-[0.5em]">
              {spirit.comebacks.map((text, i) => (
                <button key={text} className="px-btn flex-1 !px-[0.5em] !py-[0.35em] text-left" onClick={() => void answer(text)}>
                  <span className="text-[#f8c86c]">{i + 1}</span> {text}
                </button>
              ))}
            </div>
            <form className="mt-[0.45em]" onSubmit={(e) => { e.preventDefault(); void answer(input.current?.value ?? ''); }}>
              <input ref={input} className="px-input" maxLength={120} placeholder="or say something back..." aria-label="Say something back" />
            </form>
          </>
        )}
        {phase.step === 'thinking' && <p className="px-dots m-0 mt-[0.3em] text-[#c9bdf0]" aria-label="The spirit is thinking"><i /><i /><i /></p>}
        {care && (
          <div className="mt-[0.6em] flex flex-col gap-[0.6em]">
            <CareNote />
            <button className="px-btn" onClick={onClose}>Close</button>
          </div>
        )}
        {phase.step === 'done' && !care && (
          <p className="m-0 mt-[0.45em] text-[0.82em] leading-snug text-[#a9a3b8]">
            <span className="mr-[0.6em] bg-[#f8c86c] px-[0.45em] py-[0.1em] text-[#2a1d10]">{phase.reaction.buffLabel}</span>
            {phase.reaction.reasoning}
          </p>
        )}
      </motion.div>
    </div>
  );
}
