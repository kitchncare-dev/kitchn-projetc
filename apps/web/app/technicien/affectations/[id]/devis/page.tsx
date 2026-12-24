import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BackLink, Fronton, PageBody } from "@/components/ui/fronton";
import { getTechnicianContext } from "@/lib/technician/context";
import { equipmentName } from "@/lib/technician/offers";
import { fetchAssignment, fetchMissionHistoryItem, fetchQuote } from "@/lib/technician/offers-server";

import { QuoteDocument, type QuoteClient } from "./quote-document";

// Devis accepté d'une mission (en cours ou terminée) en document à télécharger (T13 bis, F15).

export const metadata: Metadata = { title: "Devis" };

async function Document({ id }: { id: string }) {
  const context = await getTechnicianContext();
  if (!context) return null;
  const token = context.session.accessToken;
  const [quote, assignment] = await Promise.all([fetchQuote(token, id), fetchAssignment(token, id)]);
  if (quote === null || assignment === null) return null;
  if (!quote || (quote.status !== "ACCEPTED" && quote.status !== "SCHEDULED")) notFound();

  let client: QuoteClient;
  let equipment: string;
  if (assignment) {
    const { place } = assignment.service_request;
    client = place;
    equipment = equipmentName(assignment.service_request.equipment);
  } else {
    const summary = await fetchMissionHistoryItem(token, id);
    if (summary === null) return null;
    if (!summary) notFound();
    client = summary.place;
    equipment = summary.equipment_name;
  }
  const { organization } = context;
  return (
    <QuoteDocument
      quote={quote}
      from={{
        company: organization.trade_name ?? organization.legal_name,
        technician: `${quote.technician.first_name} ${quote.technician.last_name}`,
      }}
      client={client}
      equipment={equipment}
    />
  );
}

export default async function QuoteDocumentPage({ params }: PageProps<"/technicien/affectations/[id]/devis">) {
  const { id } = await params;
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Fronton
        back={<BackLink href={`/technicien/affectations/${encodeURIComponent(id)}`}>Mission</BackLink>}
        title="Devis accepté"
      />
      <PageBody>
        <Suspense fallback={<div aria-hidden="true" className="h-96 max-w-3xl animate-pulse rounded-xl bg-muted" />}>
          <Document id={id} />
        </Suspense>
      </PageBody>
    </main>
  );
}
