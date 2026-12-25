import { expect, test } from "./support";

// Temps réel (ADR 0027) : le flux s'ouvre, une page laissée ouverte ne relit plus rien, et un changement fait par
// l'autre côté s'affiche seul. Sans flux, le suivi relit toutes les 4 à 10 s : 25 s suffisent à le voir.

const QUIET_MS = 25_000;

test("flux ouvert : plus aucun relevé, et le devis s'affiche de lui-même", async ({
  world,
  customerAt,
  technicianAt,
}) => {
  const { requestId, assignmentId } = await world.arrivedMission();
  const technician = await technicianAt(`/technicien/affectations/${assignmentId}`);
  const customer = await customerAt(`/demandes/${requestId}`);

  const opening = customer.waitForResponse((response) => response.url().endsWith("/bff/evenements"));
  await customer.reload();
  expect((await opening).status()).toBe(200);
  await customer.waitForTimeout(3_000); // relecture unique à l'ouverture du flux

  const requests: string[] = [];
  customer.on("request", (request) => {
    if (/\/bff\/|_rsc=/.test(request.url())) requests.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  await customer.waitForTimeout(QUIET_MS);
  expect(requests).toEqual([]);

  await technician.getByText("Oui, cause identifiée").click();
  await technician.getByLabel("Constat").fill("Résistance hors service");
  await technician.getByRole("button", { name: "Envoyer le rapport" }).click();
  await technician.getByLabel(/Prix unitaire/).fill("150");
  await technician.getByRole("button", { name: "Envoyer le devis" }).click();
  await expect(customer.getByRole("button", { name: /^Devis/ })).toBeEnabled({ timeout: 5_000 });
  expect(requests.length).toBeGreaterThan(0);
});
