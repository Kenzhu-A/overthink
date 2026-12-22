// Every sprite is painted procedurally into offscreen canvases once at startup.
import { mix } from './color';
import type { Room, Theme } from './types';

export type Sprite = HTMLCanvasElement;

function make(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): Sprite {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!);
  return c;
}

/** Character-map painter: each char is one pixel, '.' is transparent. */
function art(rows: string[], pal: Record<string, string>): Sprite {
  return make(rows[0].length, rows.length, (g) =>
    rows.forEach((r, y) => [...r].forEach((ch, x) => {
      if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); }
    })));
}

function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

type R = (x: number, y: number, w: number, h: number, c: string) => void;
const rect = (g: CanvasRenderingContext2D): R => (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

interface Colors { base: string; dark: string; light: string; top: string }
const THEMES: Record<Theme, Colors> = {
  hub: { base: '#4a3a35', dark: '#2e2421', light: '#62504a', top: '#7a6255' },
  messy: { base: '#4d4152', dark: '#302839', light: '#655870', top: '#8a735c' },
  unread: { base: '#2b4a60', dark: '#1a3042', light: '#3b6680', top: '#5d93a8' },
  deadline: { base: '#4b2b30', dark: '#2c181e', light: '#6b3d3b', top: '#9a5a43' },
  worry: { base: '#4d4152', dark: '#302839', light: '#655870', top: '#8a735c' },
};

/** Builds masonry colours from the two hex values a compiled worry brings along. */
const colorsFrom = ({ accent, bg }: { accent: string; bg: string }): Colors => ({
  base: mix(bg, accent, 0.2), dark: mix(bg, '#05050a', 0.35), light: mix(bg, accent, 0.34), top: mix(bg, accent, 0.6),
});

function solidTile(theme: Theme, c: Colors, variant: number) {
  return make(16, 16, (g) => {
    const r = rect(g), rnd = rng(7 + variant * 31 + theme.length * 101);
    r(0, 0, 16, 16, c.base);
    if (theme === 'hub') { // wood planks
      for (let y = 0; y < 16; y += 5) r(0, y, 16, 1, c.dark);
      r(variant * 5 + 2, 1, 1, 4, c.dark); r(14 - variant * 3, 6, 1, 4, c.dark);
    } else if (theme === 'unread') { // plaster panels
      r(0, 0, 16, 1, c.light); r(0, 15, 16, 1, c.dark); r(15, 0, 1, 16, c.dark);
    } else { // brick
      for (let row = 0; row < 4; row++) {
        r(0, row * 4 + 3, 16, 1, c.dark);
        r((row % 2 ? 4 : 11) + (variant % 2), row * 4, 1, 3, c.dark);
        r((row % 2 ? 5 : 12) + (variant % 2), row * 4, 3, 1, c.light);
      }
    }
    for (let i = 0; i < 9; i++) r(Math.floor(rnd() * 16), Math.floor(rnd() * 16), 1, 1, rnd() > 0.5 ? c.light : c.dark);
  });
}

function capTile(c: Colors) {
  return make(16, 5, (g) => {
    const r = rect(g);
    r(0, 0, 16, 2, c.top); r(0, 2, 16, 1, c.light); r(0, 3, 16, 1, c.dark);
    r(3, 2, 2, 1, c.top); r(11, 2, 1, 2, c.top);
  });
}

function platTile(c: Colors) {
  return make(16, 7, (g) => {
    const r = rect(g);
    r(0, 0, 16, 2, c.top); r(0, 2, 16, 3, c.base); r(0, 5, 16, 1, c.dark);
    r(2, 3, 1, 1, c.light); r(13, 3, 1, 1, c.light); r(7, 2, 1, 3, c.dark);
  });
}

function clutterTile(v: number) {
  return make(16, 16, (g) => {
    const r = rect(g);
    if (v === 0) { // taped crate
      r(1, 1, 14, 15, '#8b6a48'); r(1, 1, 14, 2, '#b08a5e'); r(1, 14, 14, 2, '#5d452f');
      r(7, 1, 3, 15, '#c9ab74'); r(3, 6, 3, 1, '#5d452f'); r(11, 9, 3, 3, '#d8cbb0');
    } else if (v === 1) { // paper stack
      for (let i = 0; i < 5; i++) {
        const x = [1, 2, 0, 3, 1][i];
        r(x, 1 + i * 3, 13, 3, i % 2 ? '#c8c2b4' : '#e4ddcc'); r(x, 3 + i * 3, 13, 1, '#8d879a');
        r(x + 2, 2 + i * 3, 6, 1, '#8d879a');
      }
    } else if (v === 2) { // mug on books
      r(0, 11, 16, 5, '#6d4a6b'); r(1, 12, 14, 1, '#d8cbb0'); r(2, 8, 13, 3, '#44667a');
      r(4, 1, 7, 7, '#b4544c'); r(5, 2, 5, 1, '#3a2420'); r(11, 3, 2, 3, '#b4544c'); r(5, 3, 1, 4, '#d9847a');
    } else { // laundry
      r(2, 6, 12, 10, '#5f6f96'); r(0, 10, 16, 6, '#596389'); r(4, 3, 7, 5, '#8c5f78');
      r(6, 2, 4, 2, '#a97b91'); r(1, 12, 5, 2, '#d0c6b2'); r(10, 8, 4, 2, '#7f91bb'); r(7, 9, 1, 5, '#424a6b');
    }
  });
}

const scrapTile = () => make(16, 16, (g) => {
  const r = rect(g);
  r(0, 0, 16, 16, '#9a7650'); r(0, 0, 16, 1, '#d2ab72'); r(0, 15, 16, 1, '#4e3926');
  r(0, 0, 1, 16, '#b58d5e'); r(15, 0, 1, 16, '#4e3926');
  r(1, 7, 14, 1, '#5d452f'); r(8, 1, 1, 6, '#5d452f'); r(4, 8, 1, 7, '#5d452f');
  for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) r(x, y, 1, 1, '#e8d3a0');
});

const gateTile = () => make(16, 16, (g) => {
  const r = rect(g);
  r(3, 0, 10, 16, '#3a2f55');
  for (let y = 0; y < 16; y += 4) { r(4, y, 8, 2, '#6b5aa0'); r(6 + (y % 8 ? 2 : 0), y + 2, 3, 1, '#a795e0'); }
});

/** The spirit's stepping-stone form: a sleeping face pressed into gold. */
const goldTile = () => make(16, 16, (g) => {
  const r = rect(g);
  r(0, 0, 16, 16, '#e0a050'); r(1, 1, 14, 13, '#ffd27a'); r(1, 1, 14, 2, '#fff6cf'); r(0, 15, 16, 1, '#8a6230');
  r(4, 7, 3, 1, '#8a6230'); r(9, 7, 3, 1, '#8a6230'); r(6, 10, 4, 1, '#c98a3c');
  r(2, 12, 2, 1, '#e0a050'); r(12, 12, 2, 1, '#e0a050');
});

const bridgeTile = () => make(16, 8, (g) => {
  const r = rect(g);
  r(0, 0, 16, 6, '#8b6a48');
  for (const x of [0, 5, 11]) { r(x, 0, 4, 1, '#c9ab74'); r(x + 4, 0, 1, 6, '#4e3926'); r(x + 1, 3, 1, 1, '#4e3926'); }
  r(0, 6, 16, 1, '#4e3926');
});

const keycapTile = () => art([
  '.ooooooooo.',
  'olllllllllo',
  'olkkkkkkklo',
  'olkeeeeeklo',
  'olkekkkkklo',
  'olkeeeekklo',
  'olkekkkkklo',
  'olkeeeeeklo',
  'olkkkkkkklo',
  'osssssssso.',
  '.ooooooooo.',
], { o: '#171523', l: '#fff6cf', k: '#f1dfb0', e: '#3d2e22', s: '#b08a5e' });

/** The same drawing as one flat, see-through colour. */
const silhouette = (s: Sprite, color: string) => make(s.width, s.height, (g) => {
  g.drawImage(s, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, s.width, s.height);
});

const HOOD = { o: '#171523', h: '#5a4f86', H: '#7a6db0', f: '#f1c9a5', e: '#2a1d28', b: '#3d3a5c', B: '#2a2842', s: '#2b2233' };
const HEAD = [
  '....oooo....',
  '..oohHHHoo..',
  '.ohhHHHHHHo.',
  '.ohhhffffho.',
  '.ohhffefefo.',
  '.ohhffffffo.',
  '..ohhffffo..',
  '...oooooo...',
  '..obbbbbbo..',
  '.obBbbbbbbo.',
  '.ofBbbbbbfo.',
  '..oBbbbbbo..',
];
const legs = (a: string, b: string) => art([...HEAD, a, b], HOOD);

/** Everything about a room's masonry that depends on its colours. */
export interface Skin { solid: Sprite[]; cap: Sprite; plat: Sprite }
const makeSkin = (theme: Theme, c: Colors): Skin => ({
  solid: [0, 1, 2].map((v) => solidTile(theme, c, v)), cap: capTile(c), plat: platTile(c),
});

/** Skins are painted once per theme, or once per palette for pinned worries. */
export function skinFor(atlas: Atlas, room: Room): Skin {
  const key = room.palette ? `${room.palette.accent}${room.palette.bg}` : room.theme;
  let skin = atlas.skins.get(key);
  if (!skin) {
    skin = makeSkin(room.theme, room.palette ? colorsFrom(room.palette) : THEMES[room.theme]);
    atlas.skins.set(key, skin);
  }
  return skin;
}

export interface Atlas {
  skins: Map<string, Skin>;
  clutter: Sprite[];
  scrap: Sprite;
  gate: Sprite;
  gold: Sprite;
  bridge: Sprite;
  note: Sprite;
  idle: Sprite; blink: Sprite; run: Sprite[]; air: Sprite;
  ghost: { idle: Sprite; run: Sprite[]; air: Sprite };
  keycap: Sprite;
  lanternOff: Sprite; lanternOn: Sprite;
  valve: Sprite[]; switchUp: Sprite; switchDown: Sprite;
  sign: Sprite; muteOn: Sprite; muteOff: Sprite;
  ping: Sprite[];
  spirit: Sprite[];
  friend: Sprite[];
  flag: Sprite; flagOn: Sprite;
  door: Sprite; morningDoor: Sprite; elevator: Sprite; board: Sprite;
  lights: Map<number, Sprite>;
}

export function buildAtlas(): Atlas {
  const lantern = (on: boolean) => make(12, 18, (g) => {
    const r = rect(g);
    r(5, 0, 2, 2, '#8d879a'); r(3, 2, 6, 2, '#57506b'); r(2, 4, 8, 10, '#57506b');
    r(3, 5, 6, 8, on ? '#ffd27a' : '#26233a'); r(5, 7, 2, 5, on ? '#fff6cf' : '#3b3656');
    r(5, 5, 1, 8, '#57506b'); r(3, 14, 6, 2, '#3d3850'); r(4, 16, 4, 2, '#57506b');
  });
  const valve = (turn: boolean) => make(16, 16, (g) => {
    const r = rect(g);
    r(6, 8, 4, 8, '#6d5a3a'); r(4, 13, 8, 3, '#4e3f2a');
    r(4, 2, 8, 1, '#e8b85a'); r(4, 11, 8, 1, '#a57a35'); r(2, 4, 1, 6, '#e8b85a'); r(13, 4, 1, 6, '#a57a35');
    r(3, 3, 1, 1, '#e8b85a'); r(12, 3, 1, 1, '#e8b85a'); r(3, 10, 1, 1, '#a57a35'); r(12, 10, 1, 1, '#a57a35');
    if (turn) for (let i = 0; i < 8; i++) { r(4 + i, 3 + i, 1, 1, '#c99a48'); r(11 - i, 3 + i, 1, 1, '#c99a48'); }
    else { r(7, 3, 2, 8, '#c99a48'); r(3, 6, 10, 2, '#c99a48'); }
    r(6, 5, 4, 4, '#fbe3a0');
  });
  const lever = (down: boolean) => make(16, 16, (g) => {
    const r = rect(g);
    r(3, 11, 10, 5, '#4a4358'); r(3, 11, 10, 1, '#736a88');
    for (let i = 0; i < 6; i++) r(down ? 8 + i : 8 - i, 10 - i, 2, 2, '#b9b2c9');
    r(down ? 12 : 1, 3, 4, 4, down ? '#6fcf8a' : '#e06a55');
  });
  const ping = (flap: boolean) => art([
    flap ? 'w..........w' : '............',
    'ww........ww',
    '.wcccccccc w',
    '..cwccccwc..',
    '..ccwccwcc..',
    flap ? '..cceWWecc..' : 'w.cceWWecc.w',
    '..cccccccc..',
    '............',
  ], { w: '#bdf4ff', c: '#6de4ff', W: '#e9fdff', e: '#10202c' });
  const SPIRIT = { v: '#6b5aa0', V: '#9c8ad6', e: '#1c1630', W: '#f4f0ff', m: '#3b2d5e' };
  const FRIEND = { ...SPIRIT, v: '#c98a3c', V: '#ffd27a', m: '#8a6230' };
  const FROWN = ['.vVVVVmmmmVVVVv.', '.vVVVmVVVVmVVVv.'], SMILE = [FROWN[1], FROWN[0]];
  const spirit = (f: number, colors: Record<string, string>, mouth: string[]) => art([
    '......vvvv......',
    '....vvVVVVvv....',
    '...vVVVVVVVVv...',
    '..vVVVVVVVVVVv..',
    '..vVeeVVVVeeVv..',
    '.vVVeWVVVVeWVVv.',
    '.vVVVVVVVVVVVVv.',
    ...mouth,
    '..vVVVVVVVVVVv..',
    f ? '..vVVvVVVVvVVv..' : '..vVVVvVVvVVVv..',
    f ? '...vv.vVVv.vv...' : '..vv..vvvv..vv..',
  ], colors);
  const flag = (on: boolean) => make(12, 16, (g) => {
    const r = rect(g);
    r(2, 1, 1, 15, '#b9b2c9'); r(0, 15, 6, 1, '#57506b');
    r(3, 2, 7, 5, on ? '#ffd27a' : '#514b68'); r(3, 6, 4, 1, on ? '#e0a050' : '#3b3656');
  });
  const door = (gold: boolean) => make(20, 32, (g) => {
    const r = rect(g);
    r(0, 0, 20, 32, gold ? '#8a6230' : '#3b3450'); r(2, 2, 16, 30, gold ? '#f8c86c' : '#5a4f86');
    if (gold) { r(4, 4, 12, 12, '#fff1c4'); r(9, 4, 2, 12, '#e0a050'); r(4, 9, 12, 2, '#e0a050'); }
    else { r(4, 4, 12, 10, '#453c68'); r(4, 18, 12, 10, '#453c68'); }
    r(14, 18, 2, 2, '#fbe3a0');
  });

  const hero = {
    idle: legs('...oBo.oBo..', '...sss.sss..'),
    run: [legs('..oBo...oBo.', '.sss.....ss.'), legs('...oBooBo...', '...sssss....'), legs('...oBo.oBo..', '.sss....sss.'), legs('....oBBo....', '....sssss...')],
    air: legs('..oBo..oBo..', '..ss....ss..'),
  };
  const cyan = (s: Sprite) => silhouette(s, '#6de4ff');

  return {
    skins: new Map(),
    clutter: [0, 1, 2, 3].map(clutterTile),
    scrap: scrapTile(),
    gate: gateTile(),
    gold: goldTile(),
    bridge: bridgeTile(),
    note: make(8, 9, (g) => { const r = rect(g); r(0, 0, 8, 9, '#f8e3a0'); r(3, 0, 2, 2, '#b4544c'); r(1, 3, 6, 1, '#a58a4a'); r(1, 5, 5, 1, '#a58a4a'); r(1, 7, 3, 1, '#a58a4a'); }),
    ...hero,
    ghost: { idle: cyan(hero.idle), run: hero.run.map(cyan), air: cyan(hero.air) },
    keycap: keycapTile(),
    blink: art([...HEAD.slice(0, 4), '.ohhffffffo.', ...HEAD.slice(5), '...oBo.oBo..', '...sss.sss..'], HOOD),
    lanternOff: lantern(false), lanternOn: lantern(true),
    valve: [valve(false), valve(true)],
    switchUp: lever(false), switchDown: lever(true),
    sign: make(16, 16, (g) => { const r = rect(g); r(7, 8, 2, 8, '#6d5338'); r(0, 1, 16, 8, '#b08a5e'); r(0, 8, 16, 1, '#6d5338'); }),
    muteOn: make(12, 16, (g) => { const r = rect(g); r(0, 0, 12, 16, '#35506a'); r(2, 2, 8, 12, '#16283a'); r(4, 9, 4, 4, '#6fcf8a'); }),
    muteOff: make(12, 16, (g) => { const r = rect(g); r(0, 0, 12, 16, '#35506a'); r(2, 2, 8, 12, '#16283a'); r(4, 3, 4, 4, '#e06a55'); }),
    ping: [ping(false), ping(true)],
    spirit: [spirit(0, SPIRIT, FROWN), spirit(1, SPIRIT, FROWN)],
    friend: [spirit(0, FRIEND, SMILE), spirit(1, FRIEND, SMILE)],
    flag: flag(false), flagOn: flag(true),
    door: door(false), morningDoor: door(true),
    elevator: make(34, 40, (g) => {
      const r = rect(g);
      r(0, 0, 34, 40, '#6b6580'); r(3, 6, 28, 34, '#0c0b14'); r(3, 6, 28, 2, '#2a2740');
      r(16, 6, 1, 26, '#57506b'); r(5, 34, 24, 3, '#8d879a'); r(13, 1, 8, 4, '#1c1a2a'); r(15, 2, 4, 2, '#ffd27a');
    }),
    board: make(40, 28, (g) => {
      const r = rect(g);
      r(0, 0, 40, 28, '#6d5338'); r(2, 2, 36, 24, '#b08a5e');
      const notes: [number, number, string][] = [[5, 5, '#e4ddcc'], [16, 4, '#f8c86c'], [27, 7, '#8fd3e8'], [9, 16, '#e99aa8'], [23, 17, '#e4ddcc']];
      for (const [x, y, c] of notes) { r(x, y, 8, 7, c); r(x + 3, y, 2, 2, '#b4544c'); r(x + 1, y + 3, 6, 1, '#6d5338'); r(x + 1, y + 5, 4, 1, '#6d5338'); }
      r(12, 9, 14, 1, '#b4544c');
    }),
    lights: new Map(),
  };
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** White, ordered-dithered radial falloff, cached per radius. */
export function lightSprite(atlas: Atlas, radius: number, color = '#ffffff'): Sprite {
  const key = radius * 16777216 + parseInt(color.slice(1), 16);
  let s = atlas.lights.get(key);
  if (!s) {
    s = make(radius * 2, radius * 2, (g) => {
      g.fillStyle = color;
      for (let y = 0; y < radius * 2; y++)
        for (let x = 0; x < radius * 2; x++) {
          const d = Math.hypot(x - radius, y - radius) / radius;
          const level = Math.max(0, Math.min(1, (1 - d) * 1.6));
          if (level * 4 > 0) {
            const stepped = Math.floor(level * 4 + BAYER[(y % 4) * 4 + (x % 4)] / 16) / 4;
            if (stepped > 0) { g.globalAlpha = Math.min(1, stepped); g.fillRect(x, y, 1, 1); }
          }
        }
    });
    atlas.lights.set(key, s);
  }
  return s;
}
