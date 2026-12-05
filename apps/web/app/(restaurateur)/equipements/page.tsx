import type { Metadata } from "next";

import { ComingSoon } from "@/components/customer/coming-soon";

// R10 : page en préparation (docs/web/pages-restaurateur.md).

export const metadata: Metadata = { title: "Équipements" };

export default function Page() {
  return (
    <ComingSoon
      title="Équipements"
      text="Vous y retrouverez le parc d'équipements de vos établissements."
    />
  );
}
