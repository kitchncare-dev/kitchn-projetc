// Vidéos (ADR 0026) : N vidéos envoyées en même temps, pour mesurer l'attente dans la file de conversion
// (3 conversions au plus en parallèle) et la durée d'une conversion. Coûte du stockage et des minutes de job :
// à lancer seulement quand c'est la question posée. Dev seulement (l'API locale garde les vidéos en mémoire).
//
//   K6_API_URL=https://… K6_CONFIRM=dev K6_VIDEO_FILE=/chemin/video.mp4 \
//   K6_CUSTOMER_EMAIL=… K6_CUSTOMER_PASSWORD=… K6_ESTABLISHMENT_ID=… K6_EQUIPMENT_IDS=id1,id2 \
//   k6 run apps/api/load/videos.js
//
// K6_VIDEOS : nombre de vidéos simultanées (6 par défaut, 10 au plus). Un brouillon porte 3 vidéos au plus et
// un équipement n'a qu'une demande ouverte : il faut un équipement sans demande en cours par tranche de 3 vidéos
// (K6_EQUIPMENT_IDS, séparés par des virgules). Les brouillons sont créés au début et supprimés à la fin.
// La vidéo source doit respecter les limites (45 s, 500 Mo, MP4 ou MOV).

import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

import { BASE_URL, assertTarget, get, jsonHeaders, login, required, uuid } from './lib/config.js';

const VIDEOS = Math.min(Number(__ENV.K6_VIDEOS || 6), 10);
const PER_DRAFT = 3;
const FILE_PATH = __ENV.K6_VIDEO_FILE || '';
// open() n'est permis qu'à l'initialisation : le fichier est lu une fois, partagé par les utilisateurs virtuels
const VIDEO = FILE_PATH ? open(FILE_PATH, 'b') : null;
const CONTENT_TYPE = FILE_PATH.toLowerCase().endsWith('.mov') ? 'video/quicktime' : 'video/mp4';
const WAIT_LIMIT_S = 15 * 60;

const uploadSeconds = new Trend('video_upload_seconds');
const readySeconds = new Trend('video_ready_seconds');
const videosReady = new Counter('videos_ready');

export const options = {
  scenarios: {
    videos: { executor: 'per-vu-iterations', vus: VIDEOS, iterations: 1, maxDuration: '20m' },
  },
  // Rouge tant que toutes les vidéos ne sont pas prêtes (un seuil sans mesure passerait au vert)
  thresholds: { videos_ready: [`count>=${VIDEOS}`] },
};

function createDraft(token, equipmentId) {
  const res = http.post(
    `${BASE_URL}/v1/establishments/${__ENV.K6_ESTABLISHMENT_ID}/service-requests`,
    JSON.stringify({ equipment_id: equipmentId, urgency: 'NORMAL', description: 'Test de charge vidéo (brouillon supprimé à la fin).' }),
    { headers: jsonHeaders(token, { 'idempotency-key': uuid() }), tags: { name: 'POST /v1/establishments/{id}/service-requests' } },
  );
  return res.status === 201 || res.status === 200 ? res.json('id') : null;
}

function deleteDrafts(token, drafts) {
  for (const id of drafts) {
    const res = http.del(`${BASE_URL}/v1/service-requests/${id}`, null, {
      headers: jsonHeaders(token),
      tags: { name: 'DELETE /v1/service-requests/{id}' },
    });
    if (res.status >= 300) console.warn(`Brouillon ${id} non supprimé (HTTP ${res.status}) : le supprimer à la main.`);
  }
}

export function setup() {
  assertTarget();
  if (!VIDEO) fail('K6_VIDEO_FILE manquant.');
  required('K6_ESTABLISHMENT_ID');
  const equipment = required('K6_EQUIPMENT_IDS')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (VIDEOS > PER_DRAFT * equipment.length) {
    fail(`${VIDEOS} vidéos demandent ${Math.ceil(VIDEOS / PER_DRAFT)} équipements sans demande en cours (K6_EQUIPMENT_IDS).`);
  }
  const token = login('K6_CUSTOMER_EMAIL', 'K6_CUSTOMER_PASSWORD');
  const drafts = [];
  for (let i = 0; i < Math.ceil(VIDEOS / PER_DRAFT); i += 1) {
    const id = createDraft(token, equipment[i]);
    if (!id) {
      deleteDrafts(token, drafts);
      fail(`Brouillon refusé pour l'équipement ${equipment[i]} : choisir un équipement sans demande en cours.`);
    }
    drafts.push(id);
  }
  return { drafts };
}

export default function (data) {
  // Connexions étalées : la limite est de 10 par minute, et un jeton dure 10 min (relu pendant l'attente)
  sleep(__VU * 7); // 9 connexions au plus par minute, celle de setup() comprise
  let token = login('K6_CUSTOMER_EMAIL', 'K6_CUSTOMER_PASSWORD');
  let tokenAt = Date.now();
  const requestId = data.drafts[Math.floor((__VU - 1) / PER_DRAFT)];
  const prepared = http.post(
    `${BASE_URL}/v1/service-requests/${requestId}/videos`,
    JSON.stringify({ file_name: `charge-${__VU}.mp4`, content_type: CONTENT_TYPE, size_bytes: VIDEO.byteLength }),
    { headers: jsonHeaders(token, { 'idempotency-key': uuid() }), tags: { name: 'POST /v1/service-requests/{id}/videos' } },
  );
  if (!check(prepared, { 'session de dépôt': (r) => r.status === 201 || r.status === 200 })) return;
  const uploadId = prepared.json('upload_id');
  // L'adresse de dépôt est un secret : jamais journalisée
  const uploadUrl = prepared.json('upload_url');
  // API locale : sources gardées en mémoire du processus, impossibles à déposer de l'extérieur
  if (uploadUrl.startsWith('memory://')) fail('API sans stockage (locale) : le scénario vidéo ne se lance que sur dev.');
  const started = Date.now();
  const put = http.put(uploadUrl, VIDEO, { headers: { 'content-type': CONTENT_TYPE }, tags: { name: 'PUT dépôt Cloud Storage' }, timeout: '10m' });
  if (!check(put, { 'dépôt accepté': (r) => r.status >= 200 && r.status < 300 })) return;
  uploadSeconds.add((Date.now() - started) / 1000);
  const done = http.post(`${BASE_URL}/v1/service-requests/${requestId}/videos/${uploadId}/complete`, '{}', {
    headers: jsonHeaders(token, { 'idempotency-key': uuid() }),
    tags: { name: 'POST /v1/service-requests/{id}/videos/{fileId}/complete' },
  });
  if (!check(done, { 'fin d’envoi': (r) => r.status === 201 || r.status === 200 })) return;
  const fileId = done.json('id');
  const queued = Date.now();
  let status = 'PENDING';
  while (Date.now() - queued < WAIT_LIMIT_S * 1000 && (status === 'PENDING' || status === 'PROCESSING')) {
    sleep(10);
    if (Date.now() - tokenAt > 8 * 60_000) {
      token = login('K6_CUSTOMER_EMAIL', 'K6_CUSTOMER_PASSWORD');
      tokenAt = Date.now();
    }
    const detail = get(token, `/v1/service-requests/${requestId}`, '/v1/service-requests/{id}');
    const attachment = (detail.json('attachments') || []).find((a) => a.id === fileId);
    if (attachment) status = attachment.status;
  }
  readySeconds.add((Date.now() - queued) / 1000);
  if (check(status, { 'vidéo convertie': (s) => s === 'READY' })) videosReady.add(1);
}

/** Fin : les brouillons sont supprimés une fois toutes les vidéos terminées (jeton neuf). */
export function teardown(data) {
  if (!data || !data.drafts || data.drafts.length === 0) return;
  deleteDrafts(login('K6_CUSTOMER_EMAIL', 'K6_CUSTOMER_PASSWORD'), data.drafts);
}
