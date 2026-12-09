-- F16 : statuts de clôture (demande et affectation). Seuls dans cette migration : une valeur d'énumération ajoutée
-- ne peut pas servir dans la même transaction (index, politiques de la migration suivante).
-- Généré par « prisma migrate dev --create-only ».

-- AlterEnum
ALTER TYPE "assignment_status" ADD VALUE 'COMPLETED';

-- AlterEnum
ALTER TYPE "service_request_status" ADD VALUE 'COMPLETED';
