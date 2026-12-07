import { redirect } from "next/navigation";

import { getCoverage, getTechnicianContext } from "@/lib/technician/context";

// Accueil de l'espace : les propositions (T10) une fois le dossier accepté, sinon le profil, où le
// technicien voit ce qu'il lui reste à faire.
export default async function TechnicianHome() {
  const context = await getTechnicianContext();
  const coverage = context ? await getCoverage(context.session.accessToken) : null;
  redirect(coverage?.readiness.can_operate ? "/technicien/propositions" : "/technicien/profil");
}
