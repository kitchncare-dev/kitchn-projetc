// Vidéos (ADR 0026) : N vidéos envoyées en même temps, pour mesurer l'attente dans la file de conversion
// (3 conversions au plus en parallèle) et la durée d'une conversion. Coûte du stockage et des minutes de job :
// à lancer seulement quand c'est la question posée.
//
//   K6_API_URL=https://… K6_CONFIRM=dev K6_VIDEO_FILE=/chemin/video.mp4 \
//   K6_CUSTOMER_EMAIL=… K6_CUSTOMER_PASSWORD=… K6_ESTABLISHMENT_ID=… K6_EQUIPMENT_ID=… \
//   k6 run apps/api/load/videos.js
//
// K6_VIDEOS : nombre de vidéos simultanées (6 par défaut, 10 au plus). Chaque vidéo a son brouillon, supprimé
// à la fin. La vidéo source doit respecter les limites (45 s, 500 Mo, MP4 ou MOV).

import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { Trend } from 'k6/metrics';

import { BASE_URL, assertTarget, get, jsonHeaders, login, required, uuid } from './lib/config.js';

const VIDEOS = Math.min(Number(__ENV.K6_VIDEOS || 6), 10);
const FILE_PATH = __ENV.K6_VIDEO_FILE || '';
// open() n'est permis qu'à l'initialisation : le fichier est lu une fois, partagé par les utilisateurs virtuels
const VIDEO = FILE_PATH ? open(FILE_PATH, 'b') : null;
const CONTENT_TYPE = FILE_PATH.toLowerCase().endsWith('.mov') ? 'video/quicktime' : 'video/mp4';
const WAIT_LIMIT_S = 15 * 60;

const uploadSeconds = new Trend('video_upload_seconds');
const readySeconds = new Trend('video_ready_seconds');

export const options = {
  scenarios: {
    videos: { executor: 'per-vu-iterations', vus: VIDEOS, iterations: 1, maxDuration: '20m' },
  },
  thresholds: {
    'checks{etape:conversion}': ['rate==1'],
  },
};

export function setup() {
  assertTarget();
  if (!VIDEO) fail('K6_VIDEO_FILE manquant.');
  required('K6_ESTABLISHMENT_ID');
  required('K6_EQUIPMENT_ID');
  // Un jeton dure 10 min : ce test peut dépasser, d'où une connexion par vidéo (10 au plus, sous la limite de
  // 10 connexions par minute). Ici on vérifie seulement que le compte se connecte.
  login('K6_CUSTOMER_EMAIL', 'K6_CUSTOMER_PASSWORD');
  sleep(1);
}

export default function () {
  sleep(__VU * 6.5); // étale les connexions : la limite est de 10 par minute
  let token = login('K6_CUSTOMER_EMAIL', 'K6_CUSTOMER_PASSWORD');
  const created = http.post(
    `${BASE_URL}/v1/establishments/${__ENV.K6_ESTABLISHMENT_ID}/service-requests`,
    JSON.stringify({ equipment_id: __ENV.K6_EQUIPMENT_ID, urgency: 'NORMAL', description: 'Test de charge vidéo (brouillon supprimé à la fin).' }),
    { headers: jsonHeaders(token, { 'idempotency-key': uuid() }), tags: { name: 'POST /v1/establishments/{id}/service-requests' } },
  );
  if (created.status !== 201 && created.status !== 200) fail(`Brouillon refusé (HTTP ${created.status}).`);
  const requestId = created.json('id');
  try {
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
    let current = token;
    let tokenAt = Date.now();
    while (Date.now() - queued < WAIT_LIMIT_S * 1000 && (status === 'PENDING' || status === 'PROCESSING')) {
      sleep(10);
      if (Date.now() - tokenAt > 8 * 60_000) {
        current = login('K6_CUSTOMER_EMAIL', 'K6_CUSTOMER_PASSWORD');
        tokenAt = Date.now();
      }
      const detail = get(current, `/v1/service-requests/${requestId}`, '/v1/service-requests/{id}');
      const attachment = (detail.json('attachments') || []).find((a) => a.id === fileId);
      if (attachment) status = attachment.status;
    }
    readySeconds.add((Date.now() - queued) / 1000);
    check(status, { 'vidéo convertie': (s) => s === 'READY' }, { etape: 'conversion' });
    token = current;
  } finally {
    http.del(`${BASE_URL}/v1/service-requests/${requestId}`, null, { headers: jsonHeaders(token), tags: { name: 'DELETE /v1/service-requests/{id}' } });
  }
}
