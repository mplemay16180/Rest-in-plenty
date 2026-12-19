# Met un numero de version sur les modules (?v=...) pour que le navigateur ne garde pas
# un vieux fichier .js en cache a cote d'un index.html neuf. A lancer avant chaque commit :
#   python3 tools/stamp.py
import re, time, pathlib
v = time.strftime('%Y%m%d%H%M')
root = pathlib.Path(__file__).resolve().parent.parent
for f in [root / 'index.html', *sorted((root / 'src').glob('*.js'))]:
    s = f.read_text(encoding='utf-8')
    n = re.sub(r"""(['"](?:\./|src/)[\w-]+\.js)(\?v=\d+)?(['"])""", rf'\1?v={v}\3', s)
    if n != s: f.write_text(n, encoding='utf-8')
print('version', v)
