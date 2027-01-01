/* global importScripts, ZXingWASM */
// Lecteur de codes des plaques signalétiques (F32, ADR 0030), dans un fil séparé : l'écran ne se fige pas, et
// l'autorisation d'exécuter du WebAssembly reste limitée à ce fichier (en-tête propre, next.config.ts).
// Copié dans public/vendor/zxing/ par copy-vendor.mjs, à côté de la bibliothèque zxing-wasm (MIT).
importScripts("/vendor/zxing/reader.js");
ZXingWASM.prepareZXingModule({ overrides: { locateFile: () => "/vendor/zxing/zxing_reader.wasm" } });

self.onmessage = async ({ data: image }) => {
  try {
    const found = await ZXingWASM.readBarcodes(image, { tryHarder: true, maxNumberOfSymbols: 8 });
    self.postMessage(found.filter((code) => code.isValid).map((code) => code.text));
  } catch {
    self.postMessage([]);
  }
};
