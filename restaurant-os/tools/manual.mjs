/**
 * AGENT_APP.md from its frame (tools/AGENT_APP.src.md).
 *
 * The frame is the manual in its final order; each `<!-- generated: name -->`
 * in it is filled from the app's own declarations:
 *   modules        the module table (manifest.json, operations.json)
 *   person-only    the catalog's operations that agents are not offered
 *   module guides  the rules and events of each pb/pb_hooks/guide_*.js
 *   operations     every operation with its params, by module
 *   jobs           each job of events.json with its instruction
 *   system files   the kit's hash-locked files
 *
 * The framework refuses to install an app when the text up to the end of
 * "## Conventions" is not within the first 12,000 characters an agent reads.
 * Its check also needs a section that fits after Conventions, so the frame
 * keeps the short "## More in this manual" there. buildManual() throws when
 * either is missing or too long.
 */
const FIRST_READ = 12000;
const code = (names) => names.map((n) => '`' + n + '`').join(', ');

function moduleTable(modules, operations) {
  const rows = modules.map((m) => {
    const count = operations.filter((o) => o.module === m.name).length;
    return `| \`${m.name}\` | ${m.summary} | ${count} | ${code(m.entities) || 'none'} |`;
  });
  return ['| Module | What it holds | Operations | Collections |', '| --- | --- | --- | --- |', ...rows].join('\n');
}

function moduleGuides(guides) {
  return guides
    .map((g) => {
      const lines = ['### Module: ' + g.title, '', ...(g.rules || []).map((r) => '- ' + r)];
      if ((g.events || []).length > 0) lines.push('', 'Events:', '', ...g.events.map((e) => '- `' + e + '`'));
      return lines.join('\n');
    })
    .join('\n\n');
}

function operationLists(modules, operations, descriptions) {
  const line = (o) => {
    const flags = [o.destructive ? 'destructive' : '', o.readOnly ? 'read-only' : ''].filter(Boolean).join(', ');
    const params = Object.entries(o.params || {}).map(([n, p]) => `\`${n}\` (${p.type === 'enum' ? p.values.join('|') : p.type}${p.required ? ', required' : ''})`);
    return `- \`${o.name}\`${flags ? ` *(${flags})*` : ''}: ${String(descriptions[o.name] || o.description || '').trim()}${params.length > 0 ? ' Params: ' + params.join(', ') + '.' : ''}`;
  };
  return modules
    .map((m) => ({ name: m.name, mine: operations.filter((o) => o.module === m.name) }))
    .filter((m) => m.mine.length > 0)
    .map((m) => `### ${m.name}\n\n${m.mine.map(line).join('\n')}`)
    .join('\n\n');
}

function jobs(events, triggers) {
  return events
    .map((ev) => {
      const ids = Object.keys(ev.payload || {}).filter((k) => k !== 'request');
      const instruction = String((triggers[ev.type] || {}).instruction || '')
        // The declarations keep the catalog's short call form (they are capped at 1,000 characters).
        .replace('agent-app run <project> <op> --param value', 'a2app <app> <module> <op> --param value (`a2app <app> --find <op>` names the module of an operation)');
      return [`#### \`${ev.type}\``, `${ev.description}.`.replace(/\.\.$/, '.'), `Payload: \`request\` (the app's request id)${ids.length > 0 ? ', ' + code(ids) : ''}.`, instruction].join('\n\n');
    })
    .join('\n\n');
}

export function buildManual({ frame, manifest, operations, descriptions, personOnly, guides, events, triggers, systemPaths }) {
  const parts = {
    modules: moduleTable(manifest.modules, operations),
    'person-only': code(personOnly) + '.',
    'module guides': moduleGuides(guides),
    operations: operationLists(manifest.modules, operations, descriptions),
    jobs: jobs(events, triggers),
    'system files': code(systemPaths) + '.',
  };
  const left = new Set(Object.keys(parts));
  const md =
    frame
      .replace(/\r\n/g, '\n')
      .trimEnd()
      .replace(/<!-- generated: ([a-z -]+?) -->/g, (all, name) => {
        if (!left.delete(name)) throw new Error('AGENT_APP.src.md: ' + (name in parts ? 'two marks for "' : 'no generated part "') + name + '"');
        return parts[name];
      }) + '\n';
  if (left.size > 0) throw new Error('AGENT_APP.src.md has no mark for: ' + [...left].join(', '));

  const heads = [...md.matchAll(/^## (.+)$/gm)];
  const at = heads.findIndex((h) => h[1] === 'Conventions');
  if (at < 0 || heads[at + 2] === undefined) throw new Error('AGENT_APP.src.md needs "## Conventions" with a short section after it');
  const firstRead = heads[at + 2].index;
  if (firstRead > FIRST_READ) throw new Error(`AGENT_APP.md: "## ${heads[at + 1][1]}" ends at character ${firstRead}; agents first read ${FIRST_READ} and the framework refuses the app past that. Shorten what comes before it.`);
  return { md, firstRead };
}
