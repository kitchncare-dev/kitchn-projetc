import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { deflateSync } from "node:zlib";

import type { Page } from "@playwright/test";
import QRCode from "qrcode";

import { parsePlateCode } from "../lib/plate/plate-code";
import { confirmWithCodes, keptDetails, mergeDetails, mergePlate } from "../lib/plate/plate-merge";
import { expect, test } from "./support";

// Scan de la plaque signalétique (F32, ADR 0030). Le service de lecture n'existe pas ici : sa réponse est simulée, sauf
// dans le dernier parcours, où l'API répond vraiment « indisponible ». Le code, lui, est lu pour de vrai.

type Case = { text: string; brand?: string; model?: string; serial?: string; raw?: string };
const CASES = JSON.parse(
  readFileSync(resolve(__dirname, "../../ios/KitchnCore/Tests/KitchnCoreTests/plate-codes.json"), "utf8"),
) as Case[];

/** Photo sans aucun code : un aplat gris. */
function blankPng(): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    let crc = ~0;
    for (const byte of body) {
      crc ^= byte;
      for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
    const size = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(~crc >>> 0);
    return Buffer.concat([size, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(64, 0);
  header.writeUInt32BE(64, 4);
  header[8] = 8; // 8 bits, niveaux de gris
  const rows = Buffer.concat(Array.from({ length: 64 }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 190)])));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const EMPTY = {
  brand_id: null,
  brand_name: null,
  equipment_type_id: null,
  equipment_type_name: null,
  model: null,
  serial_number: null,
  power_kw: null,
  plate_details: [],
};

async function choosePlate(page: Page, button: string, buffer: Buffer) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: button }).click();
  await (await chooser).setFiles({ name: "plaque.png", mimeType: "image/png", buffer });
}

/** Réponse du service de lecture, rendue quand le parcours le décide. */
async function fakeReading(page: Page, fields: Partial<Record<keyof typeof EMPTY, unknown>>) {
  let release = () => {};
  const released = new Promise<void>((done) => (release = done));
  let calls = 0;
  await page.route("**/bff/plaques", async (route) => {
    calls++;
    await released;
    await route.fulfill({ json: { ...EMPTY, ...fields } }).catch(() => {});
  });
  return { release, calls: () => calls };
}

test("un code de plaque donne les mêmes champs que sur l'iPhone", () => {
  for (const { text, ...expected } of CASES) expect(parsePlateCode(text), text).toEqual(expected);
});

test("une valeur lue remplit un champ vide, jamais un champ saisi", () => {
  expect(mergePlate({ model: "KF", serial: " ab1 " }, { brand: "Hoshizaki", model: "KF-22", serial: "AB1", power: "" })).toEqual({
    fill: { brand: "Hoshizaki" },
    suggest: { model: "KF-22" },
  });
  const tension = { label: "Tension", value: "400 V" };
  // Saisie gardée, valeur de la photo précédente corrigée, nouvelle information ajoutée
  expect(
    mergeDetails([{ label: "Gaz", value: "G31" }, { label: "tension", value: "40 V" }], [{ label: "Gaz", value: "G20" }, tension, { label: "Poids", value: "74 kg" }], [
      { label: "Tension", value: "40 V" },
    ]),
  ).toEqual([{ label: "Gaz", value: "G31" }, tension, { label: "Poids", value: "74 kg" }]);
  expect(keptDetails([{ label: "Gaz", value: "  " }, tension])).toEqual([tension]);
  expect(confirmWithCodes("F0231OK", [{ raw: "F02310K" }])).toBe("F02310K");
  expect(confirmWithCodes("F0231OK", [{ raw: "F02319K" }, { serial: "F02310K" }])).toBe("F0231OK");
});

test("un code complet remplit la fiche sans envoyer la photo, puis la plaque est jointe", async ({ customerAt }) => {
  const page = await customerAt("/equipements/nouveau");
  const reading = await fakeReading(page, {});
  const serial = `F${Date.now()}`;
  await choosePlate(page, "Photographier la plaque", await QRCode.toBuffer(`Marque: Hoshizaki\nModèle: IM-45CNE\nS/N: ${serial}`, { width: 480 }));
  await expect(page.getByText("Plaque lue : vérifiez les valeurs proposées.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Marque" })).toHaveValue("Hoshizaki");
  await expect(page.getByRole("textbox", { name: "Modèle" })).toHaveValue("IM-45CNE");
  await expect(page.getByRole("textbox", { name: "Numéro de série" })).toHaveValue(serial);
  expect(reading.calls()).toBe(0);

  const name = `Machine ${serial}`;
  await page.getByLabel("Type", { exact: true }).fill("Machine à glaçons d'essai");
  await page.getByText("Froid", { exact: true }).click();
  await page.getByLabel("Nom", { exact: false }).last().fill(name);
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  await page.waitForURL("**/equipements?ajoutes=1");
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await page.waitForURL(/\/equipements\/[0-9a-f-]{36}/);
  await expect(page.getByText(serial, { exact: true })).toBeVisible();
  await page.goto(`${page.url().split("?")[0]}?onglet=documents`);
  await expect(page.getByText("Plaque signalétique")).toBeVisible();
});

test("la lecture continue pendant la saisie et ne remplace rien", async ({ customerAt }) => {
  const page = await customerAt("/equipements/nouveau");
  const reading = await fakeReading(page, { brand_name: "Rational", model: "LM100DE", serial_number: "E11SJ23", power_kw: 18.9 });
  await choosePlate(page, "Photographier la plaque", blankPng());
  await expect(page.getByText("Lecture de la plaque…")).toBeVisible();
  await page.getByRole("button", { name: /Plus de détails/ }).click();
  await page.getByRole("textbox", { name: "Modèle" }).fill("SCC 101");
  await expect.poll(reading.calls).toBe(1);
  reading.release();

  await expect(page.getByRole("textbox", { name: "Numéro de série" })).toHaveValue("E11SJ23");
  await expect(page.getByRole("textbox", { name: "Marque" })).toHaveValue("Rational");
  await expect(page.getByRole("textbox", { name: "Puissance (kW)" })).toHaveValue("18,9");
  await expect(page.getByRole("textbox", { name: "Modèle" })).toHaveValue("SCC 101");
  await page.getByRole("button", { name: "Utiliser LM100DE (Modèle)" }).click();
  await expect(page.getByRole("textbox", { name: "Modèle" })).toHaveValue("LM100DE");
  await expect(page.getByText("Lu sur la plaque :")).toHaveCount(0);
});

test("les autres informations de la plaque se corrigent, se retirent et s'enregistrent", async ({ customerAt }, info) => {
  const page = await customerAt("/equipements/nouveau");
  const reading = await fakeReading(page, {
    plate_details: [
      { label: "Tension", value: "40 V" },
      { label: "Gaz", value: "G20 20 mbar" },
      { label: "Boiler", value: "5,7 kW" },
    ],
  });
  reading.release();
  await choosePlate(page, "Photographier la plaque", blankPng());
  const details = page.getByRole("group", { name: "Informations de la plaque" });
  await details.getByRole("textbox", { name: "Tension" }).fill("400 V");
  await details.getByRole("button", { name: "Retirer Gaz" }).click();
  await expect(details.getByRole("textbox")).toHaveCount(2);
  await details.screenshot({ path: info.outputPath("plaque-informations.png") });

  const name = `Lave-vaisselle ${Date.now()}`;
  await page.getByLabel("Type", { exact: true }).fill("Lave-vaisselle d'essai");
  await page.getByText("Chaud", { exact: true }).click();
  await page.getByLabel("Nom", { exact: false }).last().fill(name);
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  await page.waitForURL("**/equipements?ajoutes=1");
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await page.waitForURL(/\/equipements\/[0-9a-f-]{36}/);
  await expect(page.getByText("400 V", { exact: true })).toBeVisible();
  await expect(page.getByText("5,7 kW", { exact: true })).toBeVisible();
  await expect(page.getByText("G20 20 mbar")).toHaveCount(0);

  await page.getByRole("button", { name: "Modifier", exact: true }).click();
  await page.getByRole("button", { name: "Retirer Boiler" }).click();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("5,7 kW", { exact: true })).toHaveCount(0);
  await expect(page.getByText("400 V", { exact: true })).toBeVisible();
});

test("on enregistre sans attendre la fin de la lecture", async ({ customerAt }) => {
  const page = await customerAt("/equipements/nouveau");
  const reading = await fakeReading(page, { model: "TROP-TARD" });
  await choosePlate(page, "Photographier la plaque", blankPng());
  await expect.poll(reading.calls).toBe(1);
  await page.getByLabel("Type", { exact: true }).fill("Four d'essai");
  await page.getByText("Chaud", { exact: true }).click();
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  await page.waitForURL("**/equipements?ajoutes=1");
  reading.release();
});

test("hors ligne, le code est lu et la plaque attend dans la file avec l'équipement", async ({ customerAt }) => {
  const page = await customerAt("/equipements/nouveau");
  // Lecteur de codes gardé sur l'appareil dès la première visite (`waitForFunction` n'attend pas une promesse)
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const files = ["worker.js", "reader.js", "zxing_reader.wasm"].map((file) => caches.match(`/vendor/zxing/${file}`));
        return (await Promise.all(files)).filter(Boolean).length;
      }),
    )
    .toBe(3);
  await expect(page.getByRole("button", { name: "Photographier la plaque" })).toBeVisible();
  await page.context().setOffline(true);
  const name = `Cave ${Date.now()}`;
  await choosePlate(page, "Photographier la plaque", await QRCode.toBuffer("Modèle: KF-22", { width: 480 }));
  await expect(page.getByText("Plaque lue : vérifiez les valeurs proposées.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Modèle" })).toHaveValue("KF-22");
  await page.getByLabel("Type", { exact: true }).fill("Cave à vin d'essai");
  await page.getByText("Froid", { exact: true }).click();
  await page.getByLabel("Nom", { exact: false }).last().fill(name);
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(page.getByText(/En attente d'envoi/).first()).toBeVisible();
  // Le formulaire suivant repart de la plaque
  await expect(page.getByRole("button", { name: "Photographier la plaque" })).toBeVisible();

  await page.context().setOffline(false);
  await expect(page.getByText(`Équipement ajouté : ${name}`)).toBeVisible({ timeout: 30_000 });
  await page.goto("/equipements");
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await page.waitForURL(/\/equipements\/[0-9a-f-]{36}/);
  await page.goto(`${page.url().split("?")[0]}?onglet=documents`);
  await expect(page.getByText("Plaque signalétique")).toBeVisible();
});

test("depuis la fiche, la plaque se scanne et se joint même si la lecture est indisponible", async ({ customerAt }) => {
  const page = await customerAt("/equipements/nouveau");
  const name = `Plonge ${Date.now()}`;
  await page.getByRole("button", { name: "Continuer sans plaque" }).click();
  await page.getByLabel("Type", { exact: true }).fill("Lave-verres d'essai");
  await page.getByText("Chaud", { exact: true }).click();
  await page.getByRole("button", { name: /Plus de détails/ }).click();
  await page.getByLabel("Nom", { exact: false }).last().fill(name);
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  await page.waitForURL("**/equipements?ajoutes=1");
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await page.waitForURL(/\/equipements\/[0-9a-f-]{36}/);

  await choosePlate(page, "Scanner la plaque", blankPng());
  await expect(page.getByText("La lecture est indisponible pour le moment")).toBeVisible();
  await page.getByRole("textbox", { name: "Marque" }).fill("Winterhalter");
  await page.getByRole("textbox", { name: "Puissance (kW)" }).fill("7,5");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("7,5 kW")).toBeVisible();
  await expect(page.getByText("Winterhalter")).toBeVisible();
  await page.goto(`${page.url().split("?")[0]}?onglet=documents`);
  await expect(page.getByText("Plaque signalétique")).toBeVisible();
});

test("sans session, la lecture est refusée avant de recevoir la photo", async ({ request }) => {
  const response = await request.post("/bff/plaques", { data: "x" });
  expect(response.status()).toBe(401);
});

test("seul le lecteur de codes peut exécuter du WebAssembly", async ({ request }) => {
  const worker = (await request.get("/vendor/zxing/worker.js")).headers()["content-security-policy"];
  expect(worker).toBe("default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'");
  expect((await request.get("/connexion")).headers()["content-security-policy"]).not.toContain("wasm");
});
