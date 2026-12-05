import { redirect } from "next/navigation";

// shortcut: accueil de l'espace = dossier (T02) ; deviendra les propositions (T10) quand elles existeront.
export default function TechnicianHome() {
  redirect("/technicien/dossier");
}
