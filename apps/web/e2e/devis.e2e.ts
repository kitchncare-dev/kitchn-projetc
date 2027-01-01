import type { Page } from "@playwright/test";

import { expect, expireDecision, test } from "./support";

// Du rapport rapide à la fin de l'intervention (F15, F16). Règle vérifiée à chaque étape : l'un des deux côtés a
// un bouton pour avancer, et l'autre lit ce qu'il attend. Personne ne se retrouve bloqué.

/** Envoi terminé : pendant qu'il dure, le bouton s'intitule « Envoi… » et rien n'est encore enregistré. */
const sent = (page: Page, button: string) =>
  expect(page.getByRole("button", { name: new RegExp(`^(Envoi…|${button})$`) })).toHaveCount(0);

/** Le technicien envoie son rapport, puis un devis « tout de suite », sans créneau. */
async function sendReportAndQuote(page: Page) {
  await page.getByText("Oui, cause identifiée").click();
  await page.getByLabel("Constat").fill("Résistance hors service");
  await page.getByRole("button", { name: "Envoyer le rapport" }).click();
  await page.getByLabel(/Prix unitaire/).fill("150");
  await page.getByRole("button", { name: "Envoyer le devis" }).click();
  await sent(page, "Envoyer le devis");
}

const openQuote = (page: Page) => page.getByRole("button", { name: /^Devis/ }).click();

async function proposeSlot(page: Page) {
  await page.getByRole("button", { name: "Envoyer les créneaux" }).click();
  await sent(page, "Envoyer les créneaux");
}

test("réparer maintenant : du devis à la fin de l'intervention", async ({ world, customerAt, technicianAt }) => {
  const { requestId, assignmentId } = await world.arrivedMission();
  const technician = await technicianAt(`/technicien/affectations/${assignmentId}`);
  await sendReportAndQuote(technician);

  const customer = await customerAt(`/demandes/${requestId}`);
  await openQuote(customer);
  for (const name of ["Réparer maintenant", "Planifier", "Refuser"])
    await expect(customer.getByRole("button", { name, exact: true })).toBeVisible();
  await customer.getByRole("button", { name: "Réparer maintenant" }).click();
  await customer.getByRole("button", { name: "Confirmer" }).click();
  await expect.poll(() => world.quoteStatus(requestId)).toBe("ACCEPTED");

  await technician.reload();
  await technician.getByRole("button", { name: "Démarrer l'intervention" }).click();
  await technician.getByLabel("Travaux faits").fill("Résistance remplacée, four testé");
  await technician.getByText("Oui, remis en service").click();
  await technician.getByRole("button", { name: "Terminer l'intervention" }).click();
  await technician.getByRole("button", { name: "Confirmer la fin" }).click();
  await expect.poll(() => world.requestStatus(requestId)).toBe("COMPLETED");
});

for (const [title, plan] of [
  [
    "planifier : le technicien propose ses créneaux, le client en choisit un",
    async (customer: Page) => {
      await customer.getByRole("button", { name: "Planifier", exact: true }).click();
      await customer.getByRole("button", { name: "Confirmer" }).click();
    },
  ],
  ["sans réponse dans le délai : même suite, sans impasse", null],
] as const) {
  test(title, async ({ world, customerAt, technicianAt }) => {
    const { requestId, assignmentId } = await world.arrivedMission();
    const technician = await technicianAt(`/technicien/affectations/${assignmentId}`);
    await sendReportAndQuote(technician);

    if (!plan) expireDecision(requestId);
    const customer = await customerAt(`/demandes/${requestId}`);
    await openQuote(customer);
    if (plan) await plan(customer);
    await expect.poll(() => world.quoteStatus(requestId)).toBe("TO_SCHEDULE");
    // Au technicien d'agir : l'écran du client le dit, et ne lui réclame aucune décision
    await customer.reload();
    await expect(customer.getByRole("button", { name: "Devis à décider" })).toHaveCount(0);
    await openQuote(customer);
    await expect(customer.getByText("En attente des créneaux du technicien", { exact: true })).toBeVisible();
    await expect(customer.getByRole("button", { name: "Proposer un créneau" })).toBeVisible();

    await technician.reload();
    // Dans la page seulement : au rechargement, le rendu progressif garde un instant une copie du texte hors écran
    await expect(technician.locator("#contenu").getByText("à vous de proposer des créneaux")).toBeVisible();
    await proposeSlot(technician);

    await customer.reload();
    await customer.getByRole("button", { name: "Devis à décider" }).click();
    await customer.getByRole("button", { name: "Choisir", exact: true }).click();
    await expect.poll(() => world.quoteStatus(requestId)).toBe("SCHEDULED");

    await technician.reload();
    await expect(technician.getByRole("button", { name: "Démarrer l'intervention" })).toBeVisible();
  });
}

test("le client propose son créneau : le technicien l'accepte", async ({ world, customerAt, technicianAt }) => {
  const { requestId, assignmentId } = await world.arrivedMission();
  const technician = await technicianAt(`/technicien/affectations/${assignmentId}`);
  await sendReportAndQuote(technician);

  const customer = await customerAt(`/demandes/${requestId}`);
  await openQuote(customer);
  await customer.getByRole("button", { name: "Planifier", exact: true }).click();
  await customer.getByRole("button", { name: "Confirmer" }).click();
  await customer.getByRole("button", { name: "Proposer un créneau" }).click();
  await customer.getByLabel("Début du créneau 1").fill("09:00");
  await customer.getByLabel("Fin du créneau 1").fill("11:00");
  await customer.getByRole("button", { name: "Envoyer au technicien" }).click();
  await expect(customer.getByText("Créneau proposé au technicien", { exact: true }).first()).toBeVisible();
  await expect(customer.getByRole("button", { name: "Changer mon créneau" })).toBeVisible();

  await technician.reload();
  await expect(technician.getByText(/09:00 – 11:00/).first()).toBeVisible();
  // L'autre réponse reste possible
  await expect(technician.getByRole("button", { name: "Proposer d'autres créneaux" })).toBeVisible();
  await technician.getByRole("button", { name: "Accepter ce créneau" }).click();
  await expect.poll(() => world.quoteStatus(requestId)).toBe("SCHEDULED");
  await expect(technician.getByRole("button", { name: "Démarrer l'intervention" })).toBeVisible();

  await customer.reload();
  await openQuote(customer);
  await expect(customer.getByText(/09:00 – 11:00/).first()).toBeVisible();
});

test("refuser : la demande est clôturée des deux côtés", async ({ world, customerAt, technicianAt }) => {
  const { requestId, assignmentId } = await world.arrivedMission();
  await sendReportAndQuote(await technicianAt(`/technicien/affectations/${assignmentId}`));

  const customer = await customerAt(`/demandes/${requestId}`);
  await openQuote(customer);
  await customer.getByRole("button", { name: "Refuser", exact: true }).click();
  await customer.getByRole("button", { name: "Refuser", exact: true }).click();
  await expect.poll(() => world.requestStatus(requestId)).toBe("COMPLETED");
});
