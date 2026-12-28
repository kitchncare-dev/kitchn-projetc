import type { Page, Request } from "@playwright/test";

import { expect, test } from "./support";

// Messagerie (F22) : la saisie n'est jamais perdue, et un envoi continue quand la conversation est quittée.

const row = (page: Page) => page.getByRole("button", { name: /^Messages/ });
const field = (page: Page) => page.getByRole("textbox", { name: "Votre message" });
const submit = (page: Page) => page.getByRole("button", { name: "Envoyer", exact: true }).click();

/** Action serveur d'envoi : la seule de la page qui porte un formulaire. */
const isSending = (request: Request) =>
  request.method() === "POST" && (request.headers()["content-type"] ?? "").startsWith("multipart/form-data");

async function addPhoto(page: Page) {
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 64, height: 64 } });
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Photo", exact: true }).click();
  await (await chooser).setFiles({ name: "panne.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("button", { name: "Retirer la photo" })).toBeVisible();
}

test("brouillon : texte et photo reviennent après fermeture et rechargement", async ({ world, customerAt }) => {
  const { requestId } = await world.arrivedMission();
  const customer = await customerAt(`/demandes/${requestId}`);
  await row(customer).click();
  await field(customer).fill("Le four affiche E4");
  await addPhoto(customer);
  await customer.getByRole("button", { name: "Fermer" }).click();
  await expect(row(customer)).toContainText("Brouillon");
  await customer.screenshot({ path: test.info().outputPath("brouillon.png") });

  await customer.reload();
  await expect(row(customer)).toContainText("Brouillon");
  await row(customer).click();
  await expect(field(customer)).toHaveValue("Le four affiche E4");
  await expect(customer.getByRole("button", { name: "Retirer la photo" })).toBeVisible();

  await submit(customer);
  await expect(customer.getByRole("log").getByRole("img", { name: /Photo envoyée par vous/ })).toBeVisible();
  await customer.reload();
  await expect(row(customer)).not.toContainText("Brouillon");
  await row(customer).click();
  await expect(field(customer)).toHaveValue("");
});

test("conversation quittée pendant l'envoi : la photo arrive quand même", async ({ world, customerAt, technicianAt }) => {
  const { requestId, assignmentId } = await world.arrivedMission();
  const customer = await customerAt(`/demandes/${requestId}`);
  await row(customer).click();
  await field(customer).fill("Voici la panne");
  await addPhoto(customer);

  // Réseau lent : l'envoi est retenu jusqu'à ce que la personne soit sur une autre page
  let release = () => undefined as void;
  const left = new Promise<void>((resolve) => (release = resolve));
  await customer.route(`**/demandes/${requestId}*`, async (route) => {
    if (isSending(route.request())) await left;
    await route.continue();
  });
  await submit(customer);
  await customer.getByRole("button", { name: "Fermer" }).click();
  await expect(row(customer)).toContainText("Envoi en cours…");
  await customer.getByRole("link", { name: "Notifications" }).first().click();
  await expect(customer).toHaveURL(/notifications/);
  release();

  const technician = await technicianAt(`/technicien/affectations/${assignmentId}`);
  await row(technician).click();
  await expect(technician.getByRole("log").getByText("Voici la panne")).toBeVisible({ timeout: 20_000 });
  await expect(technician.getByRole("log").getByRole("img", { name: /Photo envoyée par/ })).toBeVisible();
});

test("page rechargée pendant l'envoi : le message est gardé, et n'arrive qu'une fois", async ({
  world,
  customerAt,
}) => {
  const { requestId } = await world.arrivedMission();
  const customer = await customerAt(`/demandes/${requestId}`);
  await row(customer).click();
  // Le message arrive à l'API, mais la page n'en reçoit pas la réponse
  let lost = false;
  let received = () => undefined as void;
  const delivered = new Promise<void>((resolve) => (received = resolve));
  await customer.route(`**/demandes/${requestId}*`, async (route) => {
    if (lost || !isSending(route.request())) return route.fallback();
    lost = true;
    await route.fetch();
    received();
  });
  await field(customer).fill("Coupure de réseau");
  await submit(customer);
  await delivered;

  // Le navigateur demande de confirmer
  const warning = customer.waitForEvent("dialog").then(async (dialog) => {
    expect(dialog.type()).toBe("beforeunload");
    await dialog.accept();
  });
  await Promise.all([warning, customer.reload()]);
  await expect(row(customer)).toContainText("1 message non envoyé");
  await row(customer).click();
  const list = customer.getByRole("log");
  await expect(list.getByText("Non envoyé : envoi interrompu.")).toBeVisible();
  await customer.screenshot({ path: test.info().outputPath("interrompu.png") });
  await list.getByRole("button", { name: "Réessayer" }).click();
  await expect(list.getByText(/^Non envoyé/)).toHaveCount(0);
  await expect(list.getByText("Coupure de réseau")).toHaveCount(1);
});
