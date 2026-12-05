import type { Metadata } from "next";

import { ComingSoon } from "@/components/customer/coming-soon";

// P12 : page en préparation (docs/web/pages-communes.md).

export const metadata: Metadata = { title: "Mon compte" };

export default function Page() {
  return (
    <ComingSoon
      title="Mon compte"
      text="Vous pourrez y modifier vos informations et votre mot de passe."
    />
  );
}
