// List t()/tn() calls evaluated at module load (not inside any function), per file.
const ts = require(process.argv[2] + '/frontend/node_modules/typescript');
const fs = require('fs'), path = require('path');
const root = process.argv[2] + '/frontend/src/app';
const out = [];
function walk(d) { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) { if (n !== 'i18n') walk(p); } else if (/\.tsx?$/.test(n)) scan(p); } }
function scan(file) {
  const src = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  function visit(node, inFn) {
    const fn = inFn || ts.isFunctionLike(node);
    if (!inFn && ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ['t', 'tn'].includes(node.expression.text)) {
      const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
      out.push(path.relative(root, file).split(path.sep).join('/') + ':' + (line + 1) + '  ' + node.getText().slice(0, 70));
    }
    ts.forEachChild(node, (c) => visit(c, fn));
  }
  visit(sf, false);
}
walk(root);
console.log(out.join('\n'));
console.log('total', out.length);
