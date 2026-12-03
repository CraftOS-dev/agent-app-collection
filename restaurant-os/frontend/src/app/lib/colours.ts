/**
 * The 12 fixed staff colours (BUILD_SPEC 3.3.2): used only to tell people
 * apart (the initials on the PIN tiles, the owner badge on a table). Deep,
 * muted hues that carry white initials at 4.5:1 in light and dark, and that
 * never read as the meaning colours (late red, ready green, low amber).
 *
 * staff.colour stores the number of the colour (1 to 12, in this order);
 * a '#rrggbb' value is used as it is, and an empty one picks a steady
 * colour from the name.
 */

export const STAFF_COLOURS: { key: string; hex: string }[] = [
  { key: 'slate', hex: '#475569' },
  { key: 'indigo', hex: '#4338ca' },
  { key: 'blue', hex: '#1d4ed8' },
  { key: 'cyan', hex: '#0e7490' },
  { key: 'teal', hex: '#0f766e' },
  { key: 'olive', hex: '#4d7c0f' },
  { key: 'brown', hex: '#92400e' },
  { key: 'rust', hex: '#b45309' },
  { key: 'plum', hex: '#86198f' },
  { key: 'rose', hex: '#9f1239' },
  { key: 'violet', hex: '#6d28d9' },
  { key: 'stone', hex: '#57534e' },
];

const BY_KEY = new Map(STAFF_COLOURS.map((c) => [c.key, c.hex]));

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** The CSS colour of a staff colour value (1 to 12, a key, a hex, or empty with a name to pick from). */
export function staffColour(value: string | number | null | undefined, name = ''): string {
  if (typeof value === 'number') return STAFF_COLOURS[(Math.max(1, Math.min(12, Math.round(value))) - 1) % STAFF_COLOURS.length]?.hex ?? '#475569';
  const v = (value ?? '').trim();
  if (/^\d{1,2}$/.test(v)) return staffColour(Number(v), name);
  if (/^#[0-9a-f]{6}$/i.test(v)) return v;
  const known = BY_KEY.get(v.toLowerCase());
  if (known !== undefined) return known;
  return STAFF_COLOURS[hash(name === '' ? v : name) % STAFF_COLOURS.length]?.hex ?? '#475569';
}
