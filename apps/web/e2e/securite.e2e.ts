import { expect, test } from "./support";

// Protections du site : adresse de retour après connexion, en-têtes, écrans qui restent utilisables avec eux.

test("après la connexion, une adresse de retour piégée ne mène jamais vers un autre site", async ({ browser, world, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  for (const suite of ["/.//exemple.invalid/x", "/a/..//exemple.invalid", "/%2e//exemple.invalid", "//exemple.invalid", "/\\exemple.invalid"]) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`/connexion?suite=${encodeURIComponent(suite)}`);
    await page.locator("#email").fill(world.customer.email);
    await page.locator("#password").fill("Mot de passe 1!");
    await page.locator("form button[type=submit]").click();
    await page.waitForURL((url) => url.pathname !== "/connexion");
    expect(new URL(page.url()).origin, suite).toBe(origin);
    await context.close();
  }
});

test("chaque page interdit l'affichage dans un autre site et les scripts étrangers", async ({ request }) => {
  for (const path of ["/", "/connexion", "/api/health"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy"]).toContain("script-src 'self' 'unsafe-inline';");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["strict-transport-security"]).toContain("max-age=");
    expect(headers["x-powered-by"]).toBeUndefined();
  }
});

test("la politique de contenu ne bloque rien dans les écrans courants", async ({ world, customerAt, technicianAt }) => {
  const { requestId, assignmentId } = await world.arrivedMission();
  const [customer, technician] = await Promise.all([customerAt("/accueil"), technicianAt("/technicien")]);
  const refused: string[] = [];
  for (const page of [customer, technician])
    page.on("console", (message) => {
      if (/Content Security Policy/i.test(message.text())) refused.push(message.text());
    });
  for (const path of ["/accueil", `/demandes/${requestId}`, "/equipements", "/pieces", "/finances", "/planning"]) {
    await customer.goto(path);
    await expect(customer.getByRole("heading", { level: 1 }).first()).toBeVisible();
  }
  for (const path of ["/technicien", `/technicien/affectations/${assignmentId}`, "/technicien/pieces"]) {
    await technician.goto(path);
    await expect(technician.getByRole("heading", { level: 1 }).first()).toBeVisible();
  }
  expect(refused).toEqual([]);
});
