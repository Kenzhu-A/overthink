import { motion } from 'framer-motion';
import type { ReactNode } from 'react';

interface Props { title: string; onClose: () => void; cork?: boolean; children: ReactNode }

export function Panel({ title, onClose, cork, children }: Props) {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/55">
      <motion.div role="dialog" aria-label={title} initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        className={`${cork ? 'px-cork w-[min(36em,92%)]' : 'px-panel w-[min(28em,90%)]'} flex max-h-[92%] flex-col gap-[0.6em] overflow-auto p-[1em]`}>
        <div className="flex items-center justify-between">
          <h2 className="m-0 text-[1.2em] text-[#f8c86c]">{title}</h2>
          <button className="px-btn !px-[0.5em] !py-0" onClick={onClose}>Esc</button>
        </div>
        {children}
      </motion.div>
    </div>
  );
}
