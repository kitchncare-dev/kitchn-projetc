import type { Page } from "@playwright/test";

import { expect, test } from "./support";

// Numéro de téléphone découpé en plusieurs messages (F22) : le premier bloc part, les suivants attendent, vus de leur
// auteur seul, et ne partent jamais si le numéro se complète.

test("numéro découpé : la suite attend, puis n'est jamais envoyée", async ({ world, customerAt, technicianAt }) => {
  const { requestId, assignmentId } = await world.arrivedMission();
  const [customer, technician] = await Promise.all([
    customerAt(`/demandes/${requestId}`),
    technicianAt(`/technicien/affectations/${assignmentId}`),
  ]);
  const list = technician.getByRole("log");
  const received = customer.getByRole("log");
  const openMessages = (page: Page) => page.getByRole("button", { name: /^Messages/ }).click();
  const write = async (text: string) => {
    await technician.getByRole("textbox", { name: "Votre message" }).fill(text);
    await technician.getByRole("button", { name: "Envoyer", exact: true }).click();
  };

  await Promise.all([openMessages(customer), openMessages(technician)]);
  await write("06 12");
  await expect(received.getByText("06 12")).toBeVisible();
  await write("34 56");
  await expect(list.getByText("En attente", { exact: true })).toBeVisible();
  await expect(list.getByText("34 56")).toBeInViewport();
  await technician.screenshot({ path: test.info().outputPath("en-attente.png") });

  // Toujours là en rouvrant la page
  await technician.reload();
  await openMessages(technician);
  await expect(list.getByText("34 56")).toBeVisible();

  await write("78 90");
  await expect(list.getByText(/Non envoyé : .*numéro de téléphone/)).toBeVisible();
  await expect(list.getByText("34 56")).toHaveCount(0);
  await technician.screenshot({ path: test.info().outputPath("refuse.png") });

  // L'autre côté n'a vu que le premier bloc : lu, il reste
  await customer.reload();
  await openMessages(customer);
  await expect(received.getByText("06 12")).toBeVisible();
  await expect(received.getByText(/34 56|78 90/)).toHaveCount(0);
});

test("numéro découpé : ce qui n'est pas encore lu est retiré", async ({ world, customerAt, technicianAt }) => {
  const { requestId, assignmentId } = await world.arrivedMission();
  const [customer, technician] = await Promise.all([
    customerAt(`/demandes/${requestId}`),
    technicianAt(`/technicien/affectations/${assignmentId}`),
  ]);
  const row = customer.getByRole("button", { name: /^Messages/ });
  await world.technicianWrites(assignmentId, "Bonjour");
  await world.technicianWrites(assignmentId, "06 12");
  await expect(row).toHaveAccessibleName(/2 messages non lus/);

  await technician.getByRole("button", { name: /^Messages/ }).click();
  await technician.getByRole("textbox", { name: "Votre message" }).fill("34 56 78 90");
  await technician.getByRole("button", { name: "Envoyer", exact: true }).click();
  await expect(technician.getByRole("log").getByText(/pas encore lus ont été retirés/)).toBeVisible();
  await expect(technician.getByRole("log").getByText("06 12")).toHaveCount(0);

  // Page du client restée ouverte, message déjà préchargé : il disparaît sans recharger
  await expect(row).toHaveAccessibleName(/1 message non lu/);
  await row.click();
  await expect(customer.getByRole("log").getByText("Bonjour")).toBeVisible();
  await expect(customer.getByRole("log").getByText("06 12")).toHaveCount(0);
});
