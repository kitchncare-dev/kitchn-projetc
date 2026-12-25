// Charge de lecture : des écrans ouverts qui relisent l'API comme le front aujourd'hui (intervalles relevés dans
// apps/web), plus, en option, des écritures (un brouillon de demande modifié en boucle, supprimé à la fin).
//
//   k6 run apps/api/load/polling.js                                  (API locale)
//   K6_API_URL=https://… K6_CONFIRM=dev k6 run apps/api/load/polling.js   (dev, voir docs/architecture/tests-de-charge.md)
//
// Variables : K6_CUSTOMER_EMAIL / K6_CUSTOMER_PASSWORD (restaurateur), K6_TECH_EMAIL / K6_TECH_PASSWORD
// (technicien, facultatif), K6_REQUEST_ID (facultatif : sinon la demande en cours la plus récente),
// K6_USERS (restaurateurs simultanés au palier, 20 par défaut), K6_TECHS (techniciens, 10 par défaut),
// K6_WRITE=1 avec K6_ESTABLISHMENT_ID et K6_EQUIPMENT_ID (écritures ; équipement SANS demande en cours, une seule
// demande ouverte par équipement), K6_WRITE_PER_MIN (12 par défaut),
// K6_LEGACY=1 (relevés d'avant le 2026-12-25, pour comparer avant et après sur la même base),
// K6_RAMP et K6_PLATEAU (durées « 30s », « 2m » : montée 1m et palier 6m par défaut ; essai court : 10s et 30s).

import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { Counter } from 'k6/metrics';

import {
  BASE_URL,
  MAX_TEST_MINUTES,
  assertTarget,
  get,
  jsonHeaders,
  login,
  minutesOf,
  required,
  uuid,
} from './lib/config.js';

const USERS = Number(__ENV.K6_USERS || 20);
const TECHS = __ENV.K6_TECH_EMAIL ? Number(__ENV.K6_TECHS || 10) : 0;
const WRITE = __ENV.K6_WRITE === '1';
/** Relevés d'avant l'allègement (ADR 0027, option 1) : fiche entière, devis et conversation complète à chaque fois. */
const LEGACY = __ENV.K6_LEGACY === '1';
const WRITE_PER_MIN = Number(__ENV.K6_WRITE_PER_MIN || 12);

// Montée 1 min, palier 6 min, descente 1 min : 8 min, sous la durée de vie des jetons
const RAMP = __ENV.K6_RAMP || '1m';
const PLATEAU = __ENV.K6_PLATEAU || '6m';
const stages = (target) => [
  { duration: RAMP, target },
  { duration: PLATEAU, target },
  { duration: RAMP, target: 0 },
];
if (minutesOf(stages(1)) > MAX_TEST_MINUTES) fail('Profil plus long que la durée de vie des jetons.');

const scenarios = {
  restaurateurs: { executor: 'ramping-vus', exec: 'customerScreen', startVUs: 0, stages: stages(USERS), gracefulRampDown: '30s' },
};
if (TECHS > 0) {
  scenarios.techniciens = { executor: 'ramping-vus', exec: 'technicianScreen', startVUs: 0, stages: stages(TECHS), gracefulRampDown: '30s' };
}
if (WRITE) {
  scenarios.ecritures = {
    executor: 'constant-arrival-rate',
    exec: 'draftWrite',
    rate: WRITE_PER_MIN,
    timeUnit: '1m',
    duration: PLATEAU,
    startTime: RAMP,
    preAllocatedVUs: 2,
    maxVUs: 10,
  };
}

export const options = {
  scenarios,
  // Seuils indicatifs (dev : db-f1-micro, 3 instances au plus, 5 connexions par instance) : un dépassement est
  // une information à analyser, pas une panne. Le test continue.
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{scenario:restaurateurs}': ['p(95)<800'],
    'http_req_duration{scenario:techniciens}': ['p(95)<800'],
    'http_req_duration{scenario:ecritures}': ['p(95)<1500'],
    throttled: ['count==0'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

const throttled = new Counter('throttled');

export function setup() {
  assertTarget();
  const customer = login('K6_CUSTOMER_EMAIL', 'K6_CUSTOMER_PASSWORD');
  const orgs = get(customer, '/v1/me/organizations?limit=100', '/v1/me/organizations');
  if (orgs.status !== 200) fail(`Organisations illisibles (HTTP ${orgs.status}).`);
  const org = (orgs.json('items') || []).find((o) => (o.permissions || []).includes('request.read'));
  if (!org) fail("Le compte restaurateur n'a aucune organisation avec la permission request.read.");
  let requestId = __ENV.K6_REQUEST_ID || null;
  if (!requestId) {
    const list = get(customer, `/v1/organizations/${org.id}/service-requests?phase=ACTIVE&limit=1`, '/v1/organizations/{id}/service-requests');
    const first = (list.json('items') || [])[0];
    requestId = first ? first.id : null;
  }
  if (!requestId) fail('Aucune demande en cours : en créer une (ou donner K6_REQUEST_ID) avant le test.');
  // La messagerie n'existe qu'avec un technicien affecté (sinon 409) : comme le front, on ne la relit qu'alors
  const detail = get(customer, `/v1/service-requests/${requestId}`, '/v1/service-requests/{id}');
  if (detail.status !== 200) fail(`Demande ${requestId} illisible (HTTP ${detail.status}).`);
  // Cadence du front selon la phase (search-radar.tsx) : 4 s pendant la recherche, 10 s ensuite ; avant
  // l'allègement, le devis était relu en plus une fois le technicien arrivé
  const assignment = detail.json('assignment');
  const withMessages = Boolean(assignment);
  const withQuote = Boolean(assignment && assignment.arrived_at);
  if (!withMessages) console.warn('Demande en recherche (sans technicien) : état toutes les 4 s, sans messagerie.');
  const messages = withMessages ? get(customer, `/v1/service-requests/${requestId}/messages`, '/v1/service-requests/{id}/messages') : null;
  const lastMessage = messages && messages.status === 200 ? (messages.json('items') || []).slice(-1)[0] : null;
  const technician = TECHS > 0 ? login('K6_TECH_EMAIL', 'K6_TECH_PASSWORD') : null;
  let draftId = null;
  if (WRITE) {
    // Un équipement n'a qu'une demande ouverte (brouillon compris) : un seul brouillon, modifié en boucle
    const created = http.post(
      `${BASE_URL}/v1/establishments/${required('K6_ESTABLISHMENT_ID')}/service-requests`,
      JSON.stringify({ equipment_id: required('K6_EQUIPMENT_ID'), urgency: 'NORMAL', description: 'Test de charge (brouillon).' }),
      { headers: jsonHeaders(customer, { 'idempotency-key': uuid() }), tags: { name: 'POST /v1/establishments/{id}/service-requests' } },
    );
    if (created.status !== 201 && created.status !== 200) {
      fail(`Brouillon refusé (HTTP ${created.status}) : choisir un équipement sans demande en cours.`);
    }
    draftId = created.json('id');
  }
  return { customer, technician, orgId: org.id, requestId, withMessages, withQuote, lastMessageId: lastMessage ? lastMessage.id : null, draftId, startedAt: Date.now() };
}

function guard(data) {
  if (Date.now() - data.startedAt > MAX_TEST_MINUTES * 60_000) fail('Jetons bientôt expirés : test arrêté.');
}

const reported = {};

function record(res) {
  if (res.status === 429) throttled.add(1);
  const ok = check(res, { 'réponse 2xx': (r) => r.status >= 200 && r.status < 300 });
  // Première erreur de chaque route et code, par utilisateur virtuel : gabarit et code seulement (pas de corps)
  const key = `${res.request.method} ${res.status} ${res.url.replace(/[0-9a-f-]{36}/g, '{id}')}`;
  if (!ok && !reported[key]) {
    reported[key] = true;
    console.warn(`Erreur ${key.replace(BASE_URL, '')}`);
  }
}

/**
 * Une minute d'un restaurateur sur le suivi d'une demande (R03), messagerie ouverte, comme le front :
 * - suivi léger (empreinte et non-lus) toutes les 4 s pendant la recherche, 10 s avec un technicien ;
 * - nouveaux messages seuls : toutes les 5 s pendant un échange ; au calme, l'écart monte jusqu'à 15 s (10 s ici) ;
 * - cloche toutes les 60 s.
 * Les rendus complets de la page (`router.refresh()` quand l'état change) ne sont pas simulés.
 */
export function customerScreen(data) {
  if (LEGACY) return legacyCustomerScreen(data);
  guard(data);
  const t = data.customer;
  const id = data.requestId;
  const every = data.withMessages ? 10 : 4;
  const offset = Math.floor(Math.random() * 15); // désynchronise les écrans
  for (let s = 0; s < 60; s += 1) {
    const tick = s + offset;
    if (tick % every === 0) record(get(t, `/v1/service-requests/${id}/tracking`, '/v1/service-requests/{id}/tracking'));
    if (data.withMessages && tick % 10 === 5) {
      const after = data.lastMessageId ? `?after=${data.lastMessageId}` : '';
      record(get(t, `/v1/service-requests/${id}/messages${after}`, '/v1/service-requests/{id}/messages (suite)'));
    }
    if (s === 0) record(get(t, '/v1/me/notifications/unread-count', '/v1/me/notifications/unread-count'));
    sleep(1);
  }
}

/**
 * Avant l'allègement (K6_LEGACY=1) :
 * - demande en recherche : état toutes les 4 s ;
 * - technicien affecté : état toutes les 10 s (plus le devis une fois le technicien arrivé), messagerie ouverte
 *   toutes les 5 s, pastille des non-lus toutes les 15 s (toute la conversation dans les deux cas) ;
 * - cloche toutes les 60 s.
 * Les rendus complets de la page (`router.refresh()` quand l'état change) ne sont pas simulés.
 */
function legacyCustomerScreen(data) {
  guard(data);
  const t = data.customer;
  const id = data.requestId;
  const every = data.withMessages ? 10 : 4;
  const offset = Math.floor(Math.random() * 15); // désynchronise les écrans
  for (let s = 0; s < 60; s += 1) {
    const tick = s + offset;
    if (tick % every === 0) {
      record(get(t, `/v1/service-requests/${id}`, '/v1/service-requests/{id}'));
      if (data.withQuote) record(get(t, `/v1/service-requests/${id}/quote`, '/v1/service-requests/{id}/quote'));
    }
    if (data.withMessages && tick % 5 === 0) record(get(t, `/v1/service-requests/${id}/messages`, '/v1/service-requests/{id}/messages'));
    if (data.withMessages && tick % 15 === 0) {
      record(get(t, `/v1/service-requests/${id}/messages`, '/v1/service-requests/{id}/messages (pastille)'));
    }
    if (s === 0) record(get(t, '/v1/me/notifications/unread-count', '/v1/me/notifications/unread-count'));
    sleep(1);
  }
}

/** Une minute d'un technicien sur l'accueil : propositions toutes les 30 s, carte et cloche toutes les 60 s. */
export function technicianScreen(data) {
  guard(data);
  const t = data.technician;
  const offset = Math.floor(Math.random() * 30);
  for (let s = 0; s < 60; s += 1) {
    const tick = s + offset;
    if (tick % 30 === 0) record(get(t, '/v1/me/offers?limit=20', '/v1/me/offers'));
    if (tick % 60 === 0) {
      record(get(t, '/v1/me/mission-map', '/v1/me/mission-map'));
      record(get(t, '/v1/me/notifications/unread-count', '/v1/me/notifications/unread-count'));
    }
    sleep(1);
  }
}

/** Écriture (K6_WRITE=1) : modification du brouillon (description), puis relecture, comme l'écran d'édition. */
export function draftWrite(data) {
  guard(data);
  const t = data.customer;
  const id = data.draftId;
  record(
    http.patch(
      `${BASE_URL}/v1/service-requests/${id}`,
      JSON.stringify({ description: `Test de charge (brouillon), passage ${__ITER}.` }),
      { headers: jsonHeaders(t), tags: { name: 'PATCH /v1/service-requests/{id}' } },
    ),
  );
  record(get(t, `/v1/service-requests/${id}`, '/v1/service-requests/{id}'));
}

/** Fin : le brouillon est supprimé (suppression logique, la ligne reste en base de dev). */
export function teardown(data) {
  if (!data.draftId) return;
  const res = http.del(`${BASE_URL}/v1/service-requests/${data.draftId}`, null, {
    headers: jsonHeaders(data.customer),
    tags: { name: 'DELETE /v1/service-requests/{id}' },
  });
  if (res.status >= 300) console.warn(`Brouillon ${data.draftId} non supprimé (HTTP ${res.status}) : le supprimer à la main.`);
}
