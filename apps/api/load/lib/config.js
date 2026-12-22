// Configuration commune des tests de charge k6 (docs/architecture/tests-de-charge.md).
// Lancés à la main par un humain, jamais par la CI ni par un agent. Identifiants seulement par variables
// d'environnement (`-e` ou `K6_*`), jamais écrits dans ces fichiers ni dans les journaux.

import http from 'k6/http';
import { fail } from 'k6';

export const BASE_URL = (__ENV.K6_API_URL || 'http://localhost:3000').replace(/\/+$/, '');

// Cibles permises : l'API locale et l'API de DEV. Jamais la prod. Le numéro est celui du projet dev
// (URL par défaut de Cloud Run : my-api-<numéro du projet>.<région>.run.app). À CONFIRMER dans la console Cloud
// Run du projet dev avant le premier essai distant (docs/architecture/tests-de-charge.md, « Avant le test »).
const ALLOWED_HOSTS = ['localhost', '127.0.0.1', 'my-api-300788231817.europe-west9.run.app'];
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

// Les jetons d'accès durent 10 min (ACCESS_TOKEN_TTL_SECONDS) et la connexion est limitée à 10 par minute :
// chaque compte se connecte une fois dans setup() et le test tient en 9 min au plus.
export const MAX_TEST_MINUTES = 9;

export function host() {
  const match = /^https?:\/\/([^/:]+)/.exec(BASE_URL);
  return match ? match[1] : '';
}

/** Refuse toute cible hors liste ; une cible distante exige en plus K6_CONFIRM=dev. */
export function assertTarget() {
  const h = host();
  if (!ALLOWED_HOSTS.includes(h)) fail(`Cible refusée : ${h || BASE_URL}. Seules l'API locale et l'API de dev sont permises.`);
  if (!LOCAL_HOSTS.includes(h) && __ENV.K6_CONFIRM !== 'dev') {
    fail('Cible distante : relancer avec K6_CONFIRM=dev après avoir lu la procédure (agent SRE, fenêtre de test).');
  }
}

export function required(name) {
  const value = __ENV[name];
  if (!value) fail(`Variable ${name} manquante (voir apps/api/load/README.md).`);
  return value;
}

/** Durée totale d'un profil (« 30s », « 2m »…), en minutes. */
export function minutesOf(stages) {
  let seconds = 0;
  for (const stage of stages) {
    const m = /^(\d+)(s|m)$/.exec(stage.duration);
    if (!m) fail(`Durée illisible : ${stage.duration}`);
    seconds += Number(m[1]) * (m[2] === 'm' ? 60 : 1);
  }
  return seconds / 60;
}

export function jsonHeaders(token, extra) {
  const headers = { 'content-type': 'application/json', 'user-agent': 'kitchn-load-test' };
  if (token) headers.authorization = `Bearer ${token}`;
  return Object.assign(headers, extra || {});
}

/** Connexion d'un compte de test (une fois par test, dans setup()). Le mot de passe n'est jamais journalisé. */
export function login(emailVar, passwordVar) {
  const res = http.post(
    `${BASE_URL}/v1/auth/login`,
    JSON.stringify({ email: required(emailVar), password: required(passwordVar) }),
    { headers: jsonHeaders(), tags: { name: 'POST /v1/auth/login' } },
  );
  if (res.status !== 200) fail(`Connexion refusée pour ${emailVar} (HTTP ${res.status}).`);
  return res.json('access_token');
}

/** GET authentifié, nommé par son gabarit de route (les identifiants n'éclatent pas les métriques). */
export function get(token, path, name) {
  return http.get(`${BASE_URL}${path}`, { headers: jsonHeaders(token), tags: { name: `GET ${name}` } });
}

export function uuid() {
  // Identifiant aléatoire pour Idempotency-Key (pas de crypto.randomUUID garanti selon la version de k6)
  const hex = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 32; i += 1) out += hex[Math.floor(Math.random() * 16)];
  return `${out.slice(0, 8)}-${out.slice(8, 12)}-4${out.slice(13, 16)}-a${out.slice(17, 20)}-${out.slice(20)}`;
}
