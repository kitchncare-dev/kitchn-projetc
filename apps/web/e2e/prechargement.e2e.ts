import type { Page } from "@playwright/test";

import { expect, test } from "./support";

// Préchargement par le temps réel (ADR 0027) : à l'annonce d'un changement, le contenu est lu d'avance. Vérifié en
// coupant toutes les lectures juste avant le clic : ce qui s'affiche était déjà là.

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

const live = (page: Page) =>
  page.waitForResponse((response) => response.url().endsWith("/bff/evenements") && response.status() === 200);

/** Toutes les lectures échouent désormais (le flux déjà ouvert reste). */
const cutReads = (page: Page) =>
  page.route("**/*", (route) => (route.request().method() === "GET" ? route.abort() : route.continue()));

test("messages : une requête par message, déjà là à l'ouverture, au niveau du repère « Nouveau »", async ({
  world,
  customerAt,
}) => {
  const { requestId, assignmentId } = await world.arrivedMission();
  for (let i = 1; i <= 12; i += 1) await world.technicianWrites(assignmentId, `Ancien message ${i}`);
  const customer = await customerAt(`/demandes/${requestId}`);
  const opened = live(customer);
  await customer.reload();
  await opened;

  // Tout est lu une première fois
  const row = customer.getByRole("button", { name: /^Messages/ });
  const read = customer.waitForResponse((response) => response.url().endsWith("/messages/read") && response.ok());
  await row.click();
  await expect(customer.getByText("Ancien message 1", { exact: true })).toBeInViewport();
  await read;
  await customer.getByRole("button", { name: "Fermer" }).click();
  await expect(row).toHaveAccessibleName(/^Messages(?!.*non lu)/);
  await customer.waitForTimeout(1_500);

  const reads: string[] = [];
  customer.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/bff/demandes/")) reads.push(pathname);
  });
  await world.technicianWrites(assignmentId, "Nouveau message 1");
  await expect(row).toHaveAccessibleName(/1 message non lu/);
  expect(reads).toEqual([`/bff/demandes/${requestId}/messages`]);

  // Le stockage local n'a pas d'adresse https : l'image est servie ici, déjà périmée pour le cache du navigateur
  const PHOTO = /\/messages\/[0-9a-f-]{36}$/;
  await customer.route(PHOTO, (route) =>
    route.fulfill({ body: PNG, contentType: "image/png", headers: { "cache-control": "private, max-age=0" } }),
  );
  const photo = customer.waitForResponse((response) => PHOTO.test(response.url()));
  await world.technicianWrites(assignmentId, new Blob([PNG], { type: "image/png" }));
  await photo;
  for (let i = 2; i <= 12; i += 1) await world.technicianWrites(assignmentId, `Nouveau message ${i}`);
  await expect(row).toHaveAccessibleName(/13 messages non lus/);

  await cutReads(customer);
  await row.click();
  const marker = customer.getByText("Nouveau", { exact: true });
  await expect(marker).toBeInViewport();
  await expect(customer.getByText("Nouveau message 1", { exact: true })).toBeInViewport();
  await expect(customer.getByText("Nouveau message 12")).toBeAttached();
  await expect(customer.getByText("Nouveau message 12")).not.toBeInViewport();
  const image = customer.getByRole("img", { name: /^Photo envoyée par/ });
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
  const list = (await customer.getByRole("log").boundingBox())!;
  const line = (await marker.boundingBox())!;
  expect(Math.abs(line.y + line.height / 2 - (list.y + list.height / 2))).toBeLessThan(30);
  await customer.screenshot({ path: test.info().outputPath("nouveau.png") });

  // Arrivé pendant qu'on lit plus haut : la liste ne bouge pas, un bouton y mène
  await customer.unroute("**/*");
  await world.technicianWrites(assignmentId, "Tout dernier message");
  const jump = customer.getByRole("button", { name: "Nouveau message" });
  await expect(jump).toBeVisible();
  await expect(marker).toBeInViewport();
  await jump.click();
  await expect(customer.getByText("Tout dernier message")).toBeInViewport();
  await expect(jump).toHaveCount(0);

  // Rouverte : tout est lu, plus de repère, on arrive en bas
  await customer.getByRole("button", { name: "Fermer" }).click();
  await expect(row).toHaveAccessibleName(/^Messages(?!.*non lu)/);
  await row.click();
  await expect(customer.getByText("Tout dernier message")).toBeInViewport();
  await expect(marker).toHaveCount(0);
  // La zone de saisie s'agrandit (bouton « Vidéo » arrivé après l'ouverture, clavier) : le dernier message reste visible
  const log = customer.getByRole("log");
  const before = (await log.boundingBox())!.height;
  await log.evaluate((element) => {
    (element.nextElementSibling as HTMLElement).style.paddingTop = "120px";
  });
  await expect.poll(async () => (await log.boundingBox())!.height).toBeLessThan(before - 60);
  await expect(customer.getByText("Tout dernier message")).toBeInViewport();
});

test("sans temps réel : les relevés prennent le relais", async ({ world, customerAt, technicianAt }) => {
  const { requestId, assignmentId } = await world.arrivedMission();
  const pages = await Promise.all([
    customerAt(`/demandes/${requestId}`),
    technicianAt(`/technicien/affectations/${assignmentId}`),
  ]);
  for (const page of pages) {
    await page.route("**/bff/evenements", (route) => route.abort());
    await page.reload();
  }
  const [customer, technician] = pages;
  await world.technicianWrites(assignmentId, "Sans flux");
  const row = customer.getByRole("button", { name: /^Messages/ });
  await expect(row).toHaveAccessibleName(/1 message non lu/, { timeout: 15_000 });
  await row.click();
  await expect(customer.getByText("Sans flux")).toBeVisible();
  await customer.getByRole("textbox").fill("Bien reçu");
  await customer.getByRole("button", { name: /Envoyer/ }).click();
  await expect(technician.getByRole("button", { name: /^Messages/ })).toHaveAccessibleName(/1 message non lu/, {
    timeout: 35_000,
  });
});

for (const side of ["restaurateur", "technicien"] as const) {
  test(`suivi préchargé depuis l'accueil : ${side}`, async ({ world, customerAt, technicianAt }) => {
    const { requestId, assignmentId } = await world.arrivedMission();
    const path = side === "restaurateur" ? `/demandes/${requestId}` : `/technicien/affectations/${assignmentId}`;
    const page = await (side === "restaurateur" ? customerAt("/accueil") : technicianAt("/technicien"));

    const versions: string[] = [];
    page.on("response", (response) => {
      const url = new URL(response.url());
      const version = url.searchParams.get("maj");
      if (url.pathname === path && version) versions.push(version);
    });
    await page.reload();
    await expect.poll(() => versions.length).toBeGreaterThan(0);
    const first = versions.at(-1);
    await page.waitForTimeout(6_000);
    expect(versions.at(-1)).toBe(first); // rien ne se passe : rien n'est relu

    await world.technicianWrites(assignmentId, "Je suis devant la porte");
    await expect.poll(() => versions.at(-1)).not.toBe(first);
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(1_500);
    expect(versions.filter((version) => version !== first)).toHaveLength(1); // un événement, une requête

    await cutReads(page);
    await page.locator(`a[href^="${path}"]`).first().click();
    await expect(page.getByRole("button", { name: /^Messages/ })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await page.getByRole("button", { name: /^Messages/ }).click();
    await expect(page.getByText("Je suis devant la porte")).toBeVisible();
  });
}
