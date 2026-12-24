import { TabLinks } from "@/components/ui/tab-links";

const TABS = [
  { key: "types", label: "Types de produits", href: "/admin/catalogue" },
  { key: "marques", label: "Marques", href: "/admin/catalogue/marques" },
  { key: "caracteristiques", label: "Caractéristiques", href: "/admin/catalogue/caracteristiques" },
] as const;

/** Les trois pages du catalogue, en onglets sous le même fronton. */
export function CatalogTabs({ current }: { current: (typeof TABS)[number]["key"] }) {
  return <TabLinks label="Pages du catalogue" items={TABS.map((tab) => ({ ...tab, current: tab.key === current }))} />;
}
