import { TabLinks } from "@/components/ui/tab-links";

// Deux parties de « Pièces » pour le service technique d'un CHR (demande du propriétaire, 2026-12-23) : trouver une pièce,
// ou gérer les siennes. Les autres techniciens ne proposent pas de pièces : ils n'ont que la recherche.

const TABS = [
  { key: "find", href: "/technicien/pieces", label: "Trouver une pièce" },
  { key: "manage", href: "/technicien/pieces/gerer", label: "Gérer mes pièces" },
] as const;

export function PartsTabs({ current }: { current: (typeof TABS)[number]["key"] }) {
  return <TabLinks label="Pièces détachées" items={TABS.map((tab) => ({ ...tab, current: tab.key === current }))} />;
}
