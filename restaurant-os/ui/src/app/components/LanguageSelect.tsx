/**
 * The language picker of Your account, a device's settings and an outlet's
 * details. Each language reads in its own words ("English", "العربية",
 * "Bahasa Melayu"); the list is the languages that have copy (lib/i18n.ts),
 * narrowed to `only` when given (an outlet offers its country's languages).
 * `auto` adds a first choice that follows the outlet ('' as the value).
 */
import { Select } from './ui.tsx';
import { languageName, languages } from '../lib/i18n.ts';

export function LanguageSelect({ value, onChange, label, auto, only, className }: { value: string; onChange: (v: string) => void; label: string; auto?: string | undefined; only?: string[] | undefined; className?: string | undefined }): React.JSX.Element {
  const have = languages();
  const list = only === undefined ? have : have.filter((l) => only.includes(l.code) || l.code === 'en' || l.code === value);
  if (value !== '' && !list.some((l) => l.code === value)) list.push({ code: value, name: languageName(value) });
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={className}>
      {auto !== undefined && <option value="">{auto}</option>}
      {list.map((l) => (
        <option key={l.code} value={l.code} lang={l.code}>
          {l.name}
        </option>
      ))}
    </Select>
  );
}
