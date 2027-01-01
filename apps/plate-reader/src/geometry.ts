export interface Point {
  x: number;
  y: number;
}

/** Rectangle incliné : `angle` en radians, du bord `width`. */
export interface Box {
  center: Point;
  width: number;
  height: number;
  angle: number;
}

/** Taches de pixels retenus (8 voisins) : pour chacune, ses points de contour et la moyenne de ses valeurs. */
export function blobs(
  map: Float32Array,
  width: number,
  height: number,
  threshold: number,
): { points: Point[]; score: number }[] {
  const seen = new Uint8Array(map.length);
  const found: { points: Point[]; score: number }[] = [];
  const stack: number[] = [];
  for (let start = 0; start < map.length; start++) {
    if (seen[start] || (map[start] ?? 0) <= threshold) continue;
    const points: Point[] = [];
    let sum = 0;
    let count = 0;
    seen[start] = 1;
    stack.push(start);
    for (let at = stack.pop(); at !== undefined; at = stack.pop()) {
      const x = at % width;
      const y = (at - x) / width;
      sum += map[at] ?? 0;
      count++;
      let inside = true;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          const next = ny * width + nx;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height || (map[next] ?? 0) <= threshold) inside = false;
          else if (!seen[next]) {
            seen[next] = 1;
            stack.push(next);
          }
        }
      if (!inside) points.push({ x, y });
    }
    found.push({ points, score: sum / count });
  }
  return found;
}

/** Enveloppe convexe (chaîne monotone d'Andrew). */
function hull(points: Point[]): Point[] {
  const sorted = points.toSorted((a, b) => a.x - b.x || a.y - b.y);
  const chain = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      for (;;) {
        const a = out.at(-2);
        const b = out.at(-1);
        if (!a || !b || (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return sorted.length < 3 ? sorted : [...chain(sorted), ...chain(sorted.toReversed())];
}

/** Plus petit rectangle, incliné au besoin, qui contient les points ; son angle est entre -45° et 45°. */
export function smallestBox(points: Point[]): Box {
  const corners = hull(points);
  let best: Box | null = null;
  corners.forEach((a, index) => {
    const b = corners[(index + 1) % corners.length] ?? a;
    let angle = Math.atan2(b.y - a.y, b.x - a.x);
    angle -= (Math.round(angle / (Math.PI / 2)) * Math.PI) / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const along = corners.map((p) => p.x * cos + p.y * sin);
    const across = corners.map((p) => p.y * cos - p.x * sin);
    const [left, right, top, bottom] = [Math.min(...along), Math.max(...along), Math.min(...across), Math.max(...across)];
    const [width, height] = [right - left, bottom - top];
    if (best && best.width * best.height <= width * height) return;
    const [u, v] = [(left + right) / 2, (top + bottom) / 2];
    best = { center: { x: u * cos - v * sin, y: u * sin + v * cos }, width, height, angle };
  });
  return best ?? { center: points[0] ?? { x: 0, y: 0 }, width: 0, height: 0, angle: 0 };
}

const median = (values: number[]): number => values.toSorted((a, b) => a - b)[values.length >> 1] ?? 0;

/**
 * Ordre de lecture : les zones d'une même rangée vont ensemble, de gauche à droite. L'inclinaison générale de la
 * photo est retirée avant de comparer les hauteurs.
 */
export function rows<T extends { box: Box }>(items: T[]): T[][] {
  const tilt = median(items.map((item) => item.box.angle));
  const at = ({ box: { center } }: T) => ({
    x: center.x * Math.cos(tilt) + center.y * Math.sin(tilt),
    y: center.y * Math.cos(tilt) - center.x * Math.sin(tilt),
  });
  const found: T[][] = [];
  for (const item of items.toSorted((a, b) => at(a).y - at(b).y)) {
    const row = found.at(-1);
    const last = row?.at(-1);
    if (row && last && at(item).y - at(last).y < Math.min(item.box.height, last.box.height) / 2) row.push(item);
    else found.push([item]);
  }
  return found.map((row) => row.toSorted((a, b) => at(a).x - at(b).x));
}
