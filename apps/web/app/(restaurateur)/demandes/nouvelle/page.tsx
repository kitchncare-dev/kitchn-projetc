import type { Metadata } from "next";

import { ComingSoon } from "@/components/customer/coming-soon";

// R02 : page en préparation (docs/web/pages-restaurateur.md).

export const metadata: Metadata = { title: "Nouvelle demande" };

export default function Page() {
  return (
    <ComingSoon
      title="Nouvelle demande"
      text="Vous pourrez y décrire la panne d'un équipement et voir les frais de déplacement avant l'envoi."
    />
  );
}
