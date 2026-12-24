import type { Metadata } from "next";
import { Suspense } from "react";

import { LockedNotice, ProfileSection } from "@/components/technician/profile-section";
import { apiFetch } from "@/lib/api/server";
import { FormSkeleton } from "@/components/ui/fronton";
import { getCoverage, getTechnicianContext } from "@/lib/technician/context";

import { SkillsForm, type CatalogType, type CategoryNode } from "./skills-form";

// T03 : compétences du technicien (catalogue Chaud / Froid, catégories et types précis).

export const metadata: Metadata = { title: "Compétences" };

async function Skills() {
  const context = await getTechnicianContext();
  if (!context) return null;
  const auth = { accessToken: context.session.accessToken };
  const [coverage, treeResponse, typesResponse] = await Promise.all([
    getCoverage(auth.accessToken),
    apiFetch("/v1/catalog/categories", auth),
    apiFetch("/v1/catalog/equipment-types?limit=100", auth),
  ]);
  if (!coverage || !treeResponse.ok || !typesResponse.ok) throw new Error("Compétences indisponibles");
  const tree = (await treeResponse.json()) as CategoryNode[];
  const types = ((await typesResponse.json()) as { items: CatalogType[] }).items;
  const locked = !coverage.allowed_actions.includes("update");
  return (
    <>
      {locked ? <LockedNotice userId={context.session.me.id} /> : null}
      <SkillsForm
        locked={locked}
        ownerId={context.session.me.id}
        tree={tree}
        types={types}
        initial={{
          category_ids: coverage.skills.categories.map((item) => item.id),
          equipment_type_ids: coverage.skills.equipment_types.map((item) => item.id),
        }}
      />
    </>
  );
}

export default function SkillsPage() {
  return (
    <ProfileSection
      title="Compétences"
      meta="Les demandes vous sont proposées pour les équipements cochés ici."
    >
      <Suspense fallback={<FormSkeleton />}>
        <Skills />
      </Suspense>
    </ProfileSection>
  );
}
