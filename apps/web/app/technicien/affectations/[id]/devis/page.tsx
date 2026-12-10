import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft } from "lucide-react";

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
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-3xl">
        <Link
          href={`/technicien/affectations/${encodeURIComponent(id)}`}
          className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Mission
        </Link>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">Devis accepté</h1>
        <div className="mt-6">
          <Suspense fallback={<div aria-hidden="true" className="h-96 animate-pulse rounded-xl bg-muted" />}>
            <Document id={id} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
