// Recherche de chemin A* sur la grille (4 directions).
// cost(x, y) donne le temps pour entrer dans la case, ou Infinity si on ne peut pas y marcher.
// Retourne la liste des cases [x, y] depuis le depart (exclu) jusqu'a l'arrivee (incluse),
// une liste vide si on est deja arrive, ou null s'il n'y a pas de chemin.

export function findPath(width, height, cost, fromX, fromY, toX, toY, minCost) {
  if (fromX === toX && fromY === toY) return [];
  if (cost(toX, toY) === Infinity) return null;
  const n = width * height;
  const g = new Float64Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const start = fromY * width + fromX;
  const goal = toY * width + toX;
  const h = i => (Math.abs((i % width) - toX) + Math.abs(Math.floor(i / width) - toY)) * minCost;
  // file de priorite simple (tas binaire) de [f, ordre, index] ; l'ordre rend le resultat stable
  const heap = [];
  let order = 0;
  const push = (f, i) => {
    heap.push([f, order++, i]);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (less(heap[k], heap[p])) { [heap[k], heap[p]] = [heap[p], heap[k]]; k = p; } else break;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && less(heap[l], heap[m])) m = l;
        if (r < heap.length && less(heap[r], heap[m])) m = r;
        if (m === k) break;
        [heap[k], heap[m]] = [heap[m], heap[k]];
        k = m;
      }
    }
    return top;
  };
  g[start] = 0;
  push(h(start), start);
  const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  while (heap.length) {
    const [, , i] = pop();
    if (closed[i]) continue;
    if (i === goal) break;
    closed[i] = 1;
    const x = i % width, y = Math.floor(i / width);
    for (const [dx, dy] of dirs) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if (closed[j]) continue;
      const c = cost(nx, ny);
      if (c === Infinity) continue;
      const ng = g[i] + c;
      if (ng < g[j]) { g[j] = ng; came[j] = i; push(ng + h(j), j); }
    }
  }
  if (g[goal] === Infinity) return null;
  const out = [];
  for (let i = goal; i !== start; i = came[i]) out.push([i % width, Math.floor(i / width)]);
  out.reverse();
  out.cost = g[goal];
  return out;
}

function less(a, b) { return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]); }
