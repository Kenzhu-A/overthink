import { HELPLINES } from '../game/care';

const link = 'text-[#ffd27a] underline';

/** Where to find a real person. Shown whenever `care.ts` has stepped in. */
export function CareNote() {
  const { anywhere, philippines } = HELPLINES;
  return (
    <div role="note" className="flex flex-col gap-[0.4em] bg-[#1b1a2c] p-[0.7em] text-[#ffe7b0]">
      <p className="m-0">If you or someone else may not be safe, please talk to a real person now: someone you trust, your local emergency number, or a free helpline.</p>
      <p className="m-0">Any country: <a className={link} href={anywhere.href} target="_blank" rel="noreferrer">{anywhere.label}</a></p>
      <p className="m-0">
        Philippines, free, day and night: {philippines.map(({ label, href }, i) => <span key={label}>{i > 0 && ' or, from a mobile, '}<a className={link} href={href}>{label}</a></span>)}
      </p>
    </div>
  );
}
