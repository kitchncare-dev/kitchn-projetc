import type { Prisma } from '../../generated/prisma/client.js';

/** Client Prisma d'une transaction en cours : les services l'acceptent pour participer à une opération atomique. */
export type Tx = Prisma.TransactionClient;
