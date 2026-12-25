import { execFileSync } from "node:child_process";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";

import { expect, test as base, type Browser, type Page } from "@playwright/test";

// Mise en place par l'API (comptes, technicien validé, mission sur place) ; les tests, eux, passent par les écrans.

const API_DIR = resolve(__dirname, "../../api");
const PASSWORD = "Mot de passe 1!";

type Account = { email: string; token: string };
type Item = { id: string };

async function send<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch(process.env.E2E_API_URL + path, {
    method,
    headers: {
      ...(form ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} : ${response.status} ${text}`);
  return (text ? JSON.parse(text) : null) as T;
}

/** Code à usage unique (TOTP) de la double authentification de l'administrateur. */
function totp(secret: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.replace(/[\s=]/g, "")].map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  const offset = hash[19] & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** SIRET fictif, à clé de Luhn valide. */
function siret(): string {
  const start = String(randomInt(1e12, 9e12));
  for (let key = 0; key < 10; key++) {
    const sum = [...(start + key)].reverse().reduce((total, char, index) => {
      const digit = Number(char) * (index % 2 ? 2 : 1);
      return total + (digit > 9 ? digit - 9 : digit);
    }, 0);
    if (sum % 10 === 0) return start + key;
  }
  throw new Error("SIRET introuvable");
}

async function register(kind: string): Promise<Account> {
  const legal = await send<Item[]>("GET", "/v1/legal-documents/current");
  const email = `${kind}.${randomUUID()}@example.com`;
  const { access_token } = await send<{ access_token: string }>("POST", "/v1/auth/register", undefined, {
    email,
    password: PASSWORD,
    first_name: "Camille",
    last_name: "Durand",
    accepted_legal_document_ids: legal.map((document) => document.id),
  });
  return { email, token: access_token };
}

export type World = {
  customer: Account;
  technician: Account;
  /** Demande acceptée, technicien arrivé sur place : prête pour le rapport rapide. */
  arrivedMission: () => Promise<{ requestId: string; assignmentId: string }>;
  /** Message du technicien, texte ou photo. */
  technicianWrites: (assignmentId: string, content: string | Blob) => Promise<void>;
  quoteStatus: (requestId: string) => Promise<string>;
  requestStatus: (requestId: string) => Promise<string>;
};

async function createWorld(): Promise<World> {
  const [customer, technician, admin] = await Promise.all([register("client"), register("technicien"), register("admin")]);

  const organization = await send<Item>("POST", "/v1/organizations", customer.token, { type: "CUSTOMER", legal_name: "Groupe Essai" });
  const establishment = await send<Item>("POST", `/v1/organizations/${organization.id}/establishments`, customer.token, {
    name: "Bistrot Nord",
    address_line1: "1 rue de la Paroisse",
    postal_code: "78000",
    city: "Versailles",
  });
  const library = await send<Item>("POST", `/v1/establishments/${establishment.id}/libraries`, customer.token, { name: "Cuisine" });

  const profile = await send<Item>("POST", "/v1/me/technician-profile", technician.token, {
    legal_name: "Service Hôtel",
    siret: siret(),
    address_line1: "4 rue des Artisans",
    postal_code: "78150",
    city: "Le Chesnay",
    structure: "CHR",
  });
  execFileSync("node", ["scripts/grant-role.mjs", admin.email, "SUPER_ADMIN"], { cwd: API_DIR });
  const { secret } = await send<{ secret: string }>("POST", "/v1/auth/mfa/setup", admin.token, {});
  await send("POST", "/v1/auth/mfa/verify", admin.token, { code: totp(secret) });
  const nextYear = `${new Date().getFullYear() + 1}-12-31`;
  for (const [type, expires] of [["REGISTRATION"], ["IDENTITY", nextYear], ["INSURANCE", nextYear]]) {
    const form = new FormData();
    form.set("document_type", type);
    if (expires) form.set("expires_on", expires);
    form.set("file", new Blob(["%PDF-1.7\n% justificatif\n"], { type: "application/pdf" }), "justificatif.pdf");
    await send("POST", "/v1/me/technician-profile/documents", technician.token, form);
  }
  await send("POST", "/v1/me/technician-profile/submit", technician.token);
  for (const action of ["start-review", "accept"])
    await send("POST", `/v1/admin/technician-profiles/${profile.id}/${action}`, admin.token, {});

  const types = await send<{ items: (Item & { thermal_class: string })[] }>("GET", "/v1/catalog/equipment-types?limit=100", admin.token);
  // Un type au hasard : les parcours lancés en parallèle ne se disputent pas les mêmes propositions
  const type = types.items[randomInt(types.items.length)];
  await send("PUT", "/v1/me/technician-profile/skills", technician.token, { category_ids: [], equipment_type_ids: [type.id] });
  await send("PUT", "/v1/me/technician-profile/service-area", technician.token, {
    address_line1: "4 rue des Artisans",
    postal_code: "78150",
    city: "Le Chesnay",
    radius_km: 50,
    department_codes: ["78"],
  });
  await send("PUT", "/v1/me/technician-profile/availability", technician.token, { is_available: true, weekly_hours: [] });
  await send("PUT", "/v1/me/technician-profile/online-status", technician.token, { online: true });

  return {
    customer,
    technician,
    async arrivedMission() {
      const equipment = await send<Item>("POST", `/v1/libraries/${library.id}/equipment`, customer.token, {
        equipment_type_id: type.id,
        name: "Four mixte",
        thermal_class: type.thermal_class,
      });
      const request = await send<Item>("POST", `/v1/establishments/${establishment.id}/service-requests`, customer.token, {
        equipment_id: equipment.id,
        urgency: "URGENT",
        description: "Le four ne chauffe plus",
      });
      await send("POST", `/v1/service-requests/${request.id}/submit`, customer.token);
      const offers = await send<{ items: (Item & { service_request_id: string })[] }>("GET", "/v1/me/offers?limit=100", technician.token);
      const offer = offers.items.find((item) => item.service_request_id === request.id);
      if (!offer) throw new Error("Aucune proposition reçue par le technicien");
      await send("POST", `/v1/offers/${offer.id}/accept`, technician.token);
      const assignments = await send<{ items: (Item & { service_request: Item })[] }>("GET", "/v1/me/assignments", technician.token);
      const assignment = assignments.items.find((item) => item.service_request.id === request.id);
      if (!assignment) throw new Error("Aucune mission pour le technicien");
      const { start_code } = await send<{ start_code: { code: string } }>("GET", `/v1/service-requests/${request.id}/start-code`, customer.token);
      await send("POST", `/v1/assignments/${assignment.id}/arrival-code`, technician.token, { code: start_code.code });
      return { requestId: request.id, assignmentId: assignment.id };
    },
    async technicianWrites(assignmentId, content) {
      const form = new FormData();
      if (typeof content !== "string") form.set("file", content, "photo.png");
      await send("POST", `/v1/assignments/${assignmentId}/messages`, technician.token, typeof content === "string" ? { body: content } : form);
    },
    quoteStatus: async (id) => (await send<{ status: string }>("GET", `/v1/service-requests/${id}/quote`, customer.token)).status,
    requestStatus: async (id) => (await send<{ status: string }>("GET", `/v1/service-requests/${id}`, customer.token)).status,
  };
}

/** Fait passer l'heure limite de réponse au devis, sans attendre les 15 minutes. */
export function expireDecision(requestId: string): void {
  execFileSync(
    "node",
    [
      "-e",
      `const u=new URL(process.env.DATABASE_URL);const c=new (require("pg").Client)({host:u.hostname,port:Number(u.port||5432),user:u.username,database:u.pathname.slice(1)});
       c.connect().then(()=>c.query("UPDATE app.quotes SET decision_deadline = now() - interval '1 minute' WHERE service_request_id = $1",[process.argv[1]]))
        .then(r=>{if(r.rowCount!==1)throw new Error("devis introuvable");return c.end()}).catch(e=>{console.error(e);process.exit(1)})`,
      requestId,
    ],
    { cwd: API_DIR, stdio: "inherit" },
  );
}

async function signIn(browser: Browser, account: Account, path: string, errors: string[]): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`/connexion?suite=${encodeURIComponent(path)}`);
  await page.locator("#email").fill(account.email);
  await page.locator("#password").fill(PASSWORD);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL((url) => url.pathname === path);
  return page;
}

type Fixtures = { customerAt: (path: string) => Promise<Page>; technicianAt: (path: string) => Promise<Page> };

export const test = base.extend<Fixtures & { errors: string[] }, { world: World }>({
  world: [async ({}, provide) => provide(await createWorld()), { scope: "worker" }],
  // Une erreur JavaScript dans une page fait échouer le parcours, même si l'écran semble correct
  errors: async ({}, provide) => {
    const errors: string[] = [];
    await provide(errors);
    expect(errors, "erreurs JavaScript dans la page").toEqual([]);
  },
  customerAt: async ({ browser, world, errors }, provide) => provide((path) => signIn(browser, world.customer, path, errors)),
  technicianAt: async ({ browser, world, errors }, provide) => provide((path) => signIn(browser, world.technician, path, errors)),
});

export { expect };
