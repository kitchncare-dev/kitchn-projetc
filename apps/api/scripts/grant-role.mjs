// Attribue un rôle plateforme à un compte existant, avec l'utilisateur propriétaire de la base.
// Sert à créer le PREMIER super-administrateur (les suivants passent par POST /v1/admin/users/{id}/roles).
//
// Sur Cloud Run (la base n'est joignable que depuis le réseau privé), avec la même image que l'API :
//   gcloud run jobs execute my-api-migrate --region europe-west9 --wait \
//     --args=scripts/grant-role.mjs,prenom.nom@example.com,SUPER_ADMIN
// En local : DATABASE_URL=... node scripts/grant-role.mjs <email> <CODE_DU_RÔLE>
import { ownerClient } from './owner-connection.mjs';

const [email, roleCode = 'SUPER_ADMIN'] = process.argv.slice(2);
if (!email) {
  console.error('Usage : node scripts/grant-role.mjs <email> [CODE_DU_RÔLE]');
  process.exit(1);
}

const client = ownerClient();
await client.connect();
try {
  const user = await client.query('SELECT id FROM app.users WHERE email = $1', [
    email,
  ]);
  if (user.rowCount !== 1)
    throw new Error(`Aucun compte avec l'adresse indiquée.`);
  const role = await client.query(
    'SELECT id, scope FROM app.roles WHERE code = $1',
    [roleCode],
  );
  if (role.rowCount !== 1) throw new Error(`Rôle inconnu : ${roleCode}`);
  if (role.rows[0].scope !== 'PLATFORM')
    throw new Error(`Le rôle ${roleCode} n'est pas un rôle plateforme.`);
  await client.query(
    `INSERT INTO app.user_roles (user_id, role_id) VALUES ($1, $2)
     ON CONFLICT (user_id, role_id) DO UPDATE
       SET revoked_at = NULL, revoked_by = NULL, granted_at = now(), granted_by = NULL, updated_at = now()`,
    [user.rows[0].id, role.rows[0].id],
  );
  console.log(`Rôle ${roleCode} attribué au compte ${user.rows[0].id}.`);
} finally {
  await client.end();
}
