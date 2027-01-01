import { blobs, rows, smallestBox, type Box } from './geometry.js';

const box = (x: number, y: number, angle = 0): Box => ({ center: { x, y }, width: 80, height: 20, angle });

describe('Géométrie des lignes', () => {
  it('sépare les taches et moyenne leurs valeurs', () => {
    // Deux taches ; la première se touche en diagonale
    const map = new Float32Array([0.9, 0, 0, 0, 0, 0, 0.7, 0, 0, 0.5, 0, 0, 0, 0, 0.5]);
    const found = blobs(map, 5, 3, 0.2);
    expect(found.map(({ score }) => Number(score.toFixed(2)))).toEqual([0.8, 0.5]);
    expect(found[1]?.points).toEqual([{ x: 4, y: 1 }, { x: 4, y: 2 }]);
  });

  it('trouve le rectangle incliné', () => {
    const angle = 0.2;
    const corners = [[-50, -10], [50, -10], [50, 10], [-50, 10], [0, 0]].map(([x = 0, y = 0]) => ({
      x: 200 + x * Math.cos(angle) - y * Math.sin(angle),
      y: 100 + x * Math.sin(angle) + y * Math.cos(angle),
    }));
    const found = smallestBox(corners);
    expect([found.center.x, found.center.y, found.width, found.height, found.angle].map((n) => Math.round(n * 10) / 10)).toEqual([200, 100, 100, 20, 0.2]);
    expect(smallestBox([{ x: 3, y: 4 }])).toMatchObject({ width: 0, height: 0 });
  });

  it('remet les lignes dans l’ordre de lecture, même de biais', () => {
    const tilt = 0.1;
    const at = (x: number, y: number) => box(x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt), tilt);
    const items = [
      { name: 'd', box: at(500, 60) },
      { name: 'a', box: at(100, 20) },
      { name: 'c', box: at(100, 60) },
      { name: 'b', box: at(500, 22) },
    ];
    expect(rows(items).map((row) => row.map(({ name }) => name).join(''))).toEqual(['ab', 'cd']);
  });
});
