// 3×5 bitmap font so in-canvas text stays pixel-sharp.
const G: Record<string, string> = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101111011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', '0': '111101101101111', '1': '010110010010111', '2': '110001010100111', '3': '110001010001110',
  '4': '101101111001001', '5': '111100110001110', '6': '011100110101010', '7': '111001010010010', '8': '010101010101010',
  '9': '010101011001110', '.': '000000000000010', ',': '000000000010100', "'": '010010000000000', '"': '101101000000000',
  '!': '010010010000010', '?': '110001010000010', '-': '000000111000000', '+': '000010111010000', ':': '000010000010000',
  ';': '000010000010100', '(': '010100100100010', ')': '010001001001010', '%': '101001010100101', '&': '010101010101011',
  '=': '000111000111000', '#': '101111101111101', '$': '011110010011110', '₱': '110111110100100', '…': '000000000000101',
  '[': '110100100100110', ']': '011001001001011', '/': '001001010100100', ' ': '000000000000000',
};

/** Upper-cases, drops accents, and skips anything the bitmap font cannot draw. */
export const pixelText = (s: string) =>
  [...s.normalize('NFKD').replace(/\p{M}/gu, '').toUpperCase()].filter((ch) => G[ch]).join('');

/** Greedy word wrap, measured in characters. */
export function wrapText(s: string, max: number): string[] {
  const lines: string[] = [];
  for (const word of s.split(' ')) {
    const last = lines.length - 1;
    if (last >= 0 && lines[last].length + word.length < max) lines[last] += ` ${word}`;
    else lines.push(word);
  }
  return lines;
}

export const textWidth = (s: string) => pixelText(s).length * 4 - 1;

export function drawText(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, color: string, shadow = true) {
  const paint = (ox: number, oy: number, c: string) => {
    ctx.fillStyle = c;
    [...pixelText(s)].forEach((ch, i) => {
      const g = G[ch];
      for (let k = 0; k < 15; k++)
        if (g[k] === '1') ctx.fillRect(Math.round(x) + i * 4 + (k % 3) + ox, Math.round(y) + Math.floor(k / 3) + oy, 1, 1);
    });
  };
  if (shadow) paint(1, 1, '#07070c');
  paint(0, 0, color);
}
