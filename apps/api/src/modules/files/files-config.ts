import { Logger } from '@nestjs/common';

/**
 * Bucket des fichiers (variable FILES_BUCKET, posée par Terraform sur Cloud Run, ADR 0008).
 * Obligatoire sur Cloud Run (ENV = dev ou prod) ; en local, en test et en CI, null = stockage en mémoire.
 */
export function resolveFilesBucket(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const bucket = env.FILES_BUCKET?.trim();
  if (bucket) return bucket;
  if (env.ENV === 'dev' || env.ENV === 'prod') {
    throw new Error(
      'FILES_BUCKET est obligatoire sur Cloud Run (bucket privé créé par Terraform, ADR 0008).',
    );
  }
  new Logger('FilesConfig').warn(
    'FILES_BUCKET absente : fichiers gardés en mémoire (local, test ou CI uniquement).',
  );
  return null;
}
