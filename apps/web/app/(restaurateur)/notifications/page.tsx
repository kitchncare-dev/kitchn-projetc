import type { Metadata } from "next";

import { ComingSoon } from "@/components/customer/coming-soon";

// P13 : page en préparation (docs/web/pages-communes.md).

export const metadata: Metadata = { title: "Notifications" };

export default function Page() {
  return (
    <ComingSoon
      title="Notifications"
      text="Vous y retrouverez les nouvelles de vos demandes : technicien trouvé, devis, intervention."
    />
  );
}
