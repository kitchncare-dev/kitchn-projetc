import { join } from "node:path";

import { expect, test } from "./support";

// Vidéo de 50 secondes (ADR 0026) : réduite à ses 45 premières secondes dans le navigateur, et annoncée avant l'envoi.

test("messagerie : une vidéo trop longue est coupée, et c'est dit avant l'envoi", async ({
  world,
  customerAt,
}) => {
  const { requestId } = await world.arrivedMission();
  const customer = await customerAt(`/demandes/${requestId}`);
  await customer.getByRole("button", { name: /^Messages/ }).click();

  const chooser = customer.waitForEvent("filechooser");
  await customer.getByRole("button", { name: "Vidéo", exact: true }).click();
  await (await chooser).setFiles(join(__dirname, "fichiers/video-50s.webm"));
  await expect(customer.getByText("seules les 45 premières secondes seront envoyées")).toBeVisible();
  await customer.screenshot({ path: test.info().outputPath("video-coupee.png") });

  // Le stockage simulé ne reçoit pas de fichier : le parcours s'arrête à l'annonce faite à l'API.
  // Taille annoncée : celle de la vidéo coupée, plus légère que l'originale (33 385 octets)
  const announced = customer.waitForRequest((request) => (request.postData() ?? "").includes("video-50s.webm"));
  await customer.getByRole("button", { name: "Envoyer", exact: true }).click();
  const size = Number(/"size":(\d+)/.exec((await announced).postData() ?? "")?.[1]);
  expect(size).toBeGreaterThan(0);
  expect(size).toBeLessThan(33_385);
});
