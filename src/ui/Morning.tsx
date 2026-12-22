import { motion } from 'framer-motion';
import { useEffect } from 'react';

interface Props { lanterns: number; lanternTotal: number; onClose: () => void }

/** Caption on the windowsill. The sunrise itself is painted on the game canvas. */
export function Morning({ lanterns, lanternTotal, onClose }: Props) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.code === 'KeyE' && !e.repeat) onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const line = (delay: number) => ({ initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { delay, duration: 1.4 } });
  return (
    <div role="dialog" aria-label="Morning" className="absolute inset-x-0 bottom-[0.6em] z-30 flex flex-col items-center gap-[0.15em] text-center">
      <motion.p {...line(1.2)} className="m-0 text-[1.15em] text-[#fff1c4]">It was not too late. You are home, and the window is open.</motion.p>
      <motion.p {...line(3.4)} className="m-0 text-[#ffd27a]">
        {lanterns > 0 ? `Small wins: ${lanterns}/${lanternTotal} lanterns. Each one is a lit window out there.` : 'The lanterns you passed are still there, whenever you like.'}
      </motion.p>
      <motion.button {...line(4.6)} className="px-pill mt-[0.3em]" autoFocus onClick={onClose}>Back inside</motion.button>
    </div>
  );
}
