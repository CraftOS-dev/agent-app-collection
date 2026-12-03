# Undo a line-ending-only conflict: take "ours" (mine) back out of the conflict markers, then merge
# again with every side in LF.   python remerge.py <scratch i18n dir> <file>...
import io, subprocess, sys, os
root = sys.argv[1]
for f in sys.argv[2:]:
    app = os.path.join(root, 'app', f)
    s = io.open(app, encoding='utf8', newline='').read().replace('\r\n', '\n')
    out = []
    state = None
    for line in s.split('\n'):
        if line.startswith('<<<<<<< '):
            state = 'ours'
            continue
        if line.startswith('=======') and state == 'ours':
            state = 'theirs'
            continue
        if line.startswith('>>>>>>> ') and state == 'theirs':
            state = None
            continue
        if state == 'theirs':
            continue
        out.append(line)
    mine = '\n'.join(out)
    io.open(app, 'w', encoding='utf8', newline='').write(mine)
    base = io.open(os.path.join(root, 'base', f), encoding='utf8', newline='').read().replace('\r\n', '\n')
    theirs = io.open(os.path.join(root, 'base2', f), encoding='utf8', newline='').read().replace('\r\n', '\n')
    tb = os.path.join(root, 'tmp_base'); tt = os.path.join(root, 'tmp_theirs')
    io.open(tb, 'w', encoding='utf8', newline='').write(base)
    io.open(tt, 'w', encoding='utf8', newline='').write(theirs)
    r = subprocess.run(['git', 'merge-file', app, tb, tt])
    print(f, 'conflicts' if r.returncode else 'merged', r.returncode)
    os.remove(tb); os.remove(tt)
