// Turn module-level `key: t('...')` properties into getters (`get key() { return t('...'); }`) so
// route titles, nav labels and inbox section labels read the language in force when they are shown.
//   node getters.cjs <app dir> [--dry]
const ts = require(process.argv[2] + '/frontend/node_modules/typescript');
const fs = require('fs'), path = require('path');
const root = process.argv[2] + '/frontend/src/app';
const dry = process.argv.includes('--dry');
let total = 0;
const left = [];
function walk(d) { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) { if (n !== 'i18n') walk(p); } else if (/\.tsx?$/.test(n)) fix(p); } }
function fix(file) {
  const src = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = [];
  function visit(node, inFn) {
    const fn = inFn || ts.isFunctionLike(node);
    if (!inFn && ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ['t', 'tn'].includes(node.expression.text)) {
      const pa = node.parent;
      if (ts.isPropertyAssignment(pa) && pa.initializer === node && ts.isIdentifier(pa.name)) {
        edits.push({ start: pa.getStart(), end: pa.getEnd(), text: `get ${pa.name.text}() { return ${node.getText()}; }` });
      } else {
        const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
        left.push(path.relative(root, file) + ':' + (line + 1));
      }
      return;
    }
    ts.forEachChild(node, (c) => visit(c, fn));
  }
  visit(sf, false);
  if (edits.length === 0) return;
  let out = src;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  total += edits.length;
  if (!dry) fs.writeFileSync(file, out);
  console.log(path.relative(root, file), edits.length);
}
walk(root);
console.log('getters', total, 'left', left.join(', ') || 'none');
