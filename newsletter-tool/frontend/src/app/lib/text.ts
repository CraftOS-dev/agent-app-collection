/** Text helpers for showing issue content in lists. */

const TAG_WORD: Record<string, string> = {
  first_name: 'first name',
  last_name: 'last name',
  name: 'name',
  email: 'email',
  newsletter: 'newsletter name',
  firstName: 'first name',
  lastName: 'last name',
};

let NEWSLETTER = '';

/** The newsletter's name, for {newsletter} in subjects (set from the app status). */
export function setNewsletterName(name: string): void {
  NEWSLETTER = name;
}

/**
 * A subject as a reader would roughly see it in a list: "{first_name|you}"
 * shows its fallback ("you"), "{newsletter}" the newsletter's name, and
 * "{first_name}" the field's name (no brackets: it is not text to replace).
 */
export function readable(text: string): string {
  return String(text || '').replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)(\|([^{}]*))?\}/g, (_m, key: string, _bar: string | undefined, fb: string | undefined) =>
    fb !== undefined && fb !== '' ? fb : key === 'newsletter' && NEWSLETTER !== '' ? NEWSLETTER : (TAG_WORD[key] ?? key.replace(/_/g, ' ')),
  );
}

export function subjectOf(subject: string): string {
  const s = readable(subject).trim();
  return s === '' ? 'Untitled issue' : s;
}
