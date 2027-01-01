import { readdir, readFile } from 'node:fs/promises';
import { decode, readCharacters } from './ocr.js';

describe('Texte du modèle', () => {
  it('lit la liste des caractères, guillemets compris', () =>
    expect(readCharacters("PostProcess:\n  name: CTC\n  character_dict:\n  - '!'\n  - ''''\n  - A\n  - \"\\u3000\"\n")).toEqual(['!', "'", 'A', '\u3000', ' ']));

  it('retire les vides et les répétitions', () => {
    // Trois sorties par pas : rien, A, B
    const steps = [[0, 0.9, 0], [0, 0.8, 0], [1, 0, 0], [0, 0.7, 0], [0, 0, 0.5]];
    const { text, confidence } = decode(new Float32Array(steps.flat()), steps.length, ['A', 'B']);
    expect([text, confidence.toFixed(2)]).toEqual(['AAB', '0.70']);
    expect(decode(new Float32Array([1, 0, 0]), 1, ['A', 'B'])).toEqual({ text: '', confidence: 0 });
  });
});

// À partir de la version 1.29, onnxruntime envoie des mesures d'usage à Microsoft ; rien ne doit sortir du service.
it('n’embarque aucune télémétrie', async () => {
  const folder = new URL('../node_modules/onnxruntime-node/bin/napi-v6/linux/x64/', import.meta.url);
  const files = (await readdir(folder)).filter((name) => name.includes('.so') || name.endsWith('.node'));
  expect(files.length).toBeGreaterThan(1);
  for (const name of files) expect((await readFile(new URL(name, folder))).includes('events.data.microsoft')).toBe(false);
});
