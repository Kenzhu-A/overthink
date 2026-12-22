import { motion } from 'framer-motion';
import { useState } from 'react';
import type { Mode } from '../game/climb';
import type { Engine } from '../game/engine';
import { ConfirmButton } from './bits';
import { ClimbStart } from './ClimbStart';
import { ModePill } from './ModePill';

interface Props { game: Engine; onPlay: (mode: Mode, fresh?: boolean) => void }

export function Title({ game, onPlay }: Props) {
  const [mode, setMode] = useState<Mode>('story');
  return (
    <motion.div exit={{ opacity: 0 }} className="absolute inset-0 flex flex-col items-center overflow-y-auto pt-[4em]">
      <h1 className="m-0 text-[4em] font-black tracking-[0.2em] text-[#f8c86c]" style={{ textShadow: '0.08em 0.08em 0 #3a2a55' }}>OVERTHINK</h1>
      <p className="mt-[0.3em] text-[#b9b2c9]">a small climb out of your own head</p>
      <div className="mt-[1em] flex flex-col items-center gap-[1em]">
        {mode === 'story' ? (
          <div className="flex items-center gap-[1em]">
            <button className="px-btn text-[1.4em]" autoFocus onClick={() => onPlay('story')}>{game.hasProgress ? 'Continue' : 'Play'}</button>
            {game.hasProgress && (
              <ConfirmButton label="Start over" question="Clear your story?" confirm="Yes, start over" onConfirm={() => onPlay('story', true)} />
            )}
          </div>
        ) : (
          <div className="px-panel flex w-[30em] flex-col gap-[0.7em] p-[0.9em]">
            <ClimbStart mode={mode} records={game.records} onStart={(fresh) => onPlay(mode, fresh)} />
          </div>
        )}
        <ModePill mode={mode} onChange={setMode} />
      </div>
    </motion.div>
  );
}
