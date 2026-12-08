import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Faq, type FaqItem } from "@/components/site/faq";
import { SiteFooter, SiteHeader } from "@/components/site/site-chrome";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

// P01 : page d'accueil publique (docs/web/pages-communes.md).
// Tout ce qui est affirmé ici correspond à une règle des fiches F09 à F15 ; rien n'est inventé.

export const metadata: Metadata = {
  title: { absolute: "Kitchn : maintenance des équipements de cuisine professionnelle" },
};

type TicketStep = {
  time: string;
  title: string;
  detail: string;
};

// Exemple fictif, signalé comme tel sous le bon : les délais réels dépendent des techniciens disponibles.
const ticketSteps: TicketStep[] = [
  {
    time: "13 h 58",
    title: "Demande envoyée",
    detail: "Frais de déplacement affichés avant l'envoi.",
  },
  {
    time: "14 h 03",
    title: "Technicien trouvé",
    detail: "Le premier technicien compatible et proche qui accepte prend la demande.",
  },
  {
    time: "14 h 31",
    title: "Arrivée confirmée sur place",
    detail: "Sa position est vérifiée à l'adresse de l'établissement.",
  },
  {
    time: "14 h 37",
    title: "Diagnostic envoyé",
    detail: "Joint de porte usé, la sonde de température fonctionne.",
  },
];

const guarantees: { term: string; description: string }[] = [
  {
    term: "Les frais de déplacement",
    description:
      "Ils s'affichent avant l'envoi de la demande. Vous décidez de l'envoyer en les connaissant.",
  },
  {
    term: "Qui intervient",
    description:
      "Un technicien dont le dossier et les justificatifs ont été vérifiés, compétent pour votre type d'équipement et proche de votre établissement.",
  },
  {
    term: "Où il en est",
    description:
      "Vous suivez la demande à chaque étape. L'arrivée n'est confirmée que lorsque le technicien est réellement sur place.",
  },
  {
    term: "Ce qui ne va pas",
    description:
      "Le technicien envoie un diagnostic après son arrivée, même s'il ne propose pas de réparation.",
  },
  {
    term: "Ce que coûte la réparation",
    description:
      "Le devis détaille pièces, main-d'œuvre et TVA, ligne par ligne, avec les créneaux proposés. Vous choisissez de réparer tout de suite, de planifier ou de refuser.",
  },
  {
    term: "L'histoire de chaque appareil",
    description:
      "Chaque équipement a sa fiche : documents, pannes et réparations restent rattachés à l'appareil.",
  },
];

const technicianPoints: string[] = [
  "Vous déclarez vos compétences, votre zone d'intervention et vos horaires.",
  "Quand vous êtes en ligne, les demandes compatibles vous sont proposées. Vous acceptez celles qui vous conviennent.",
  "Sur place, vous envoyez le diagnostic puis, si vous le souhaitez, un devis avec vos créneaux.",
  "Votre dossier et vos justificatifs sont vérifiés avant votre première mission.",
];

// Questions fréquentes : chaque réponse reprend une règle des fiches F13 à F15 (zones, frais, annulation, devis).
const faqItems: FaqItem[] = [
  {
    id: "zone",
    question: "Où intervenez-vous ?",
    answer:
      "À Paris et en Île-de-France : départements 75, 77, 78, 91, 92, 93, 94 et 95. Ailleurs, une demande ne peut pas encore être envoyée.",
  },
  {
    id: "frais",
    question: "Comment sont calculés les frais de déplacement ?",
    answer:
      "Selon la zone de votre établissement et l'urgence choisie. Le montant s'affiche avant l'envoi et ne change plus une fois la demande envoyée.",
  },
  {
    id: "technicien",
    question: "Qui vient chez moi ?",
    answer:
      "Un technicien dont le dossier et les justificatifs ont été vérifiés, compétent pour votre type d'équipement et proche de votre établissement. Le premier qui accepte prend la demande.",
  },
  {
    id: "annuler",
    question: "Puis-je annuler une demande ?",
    answer: "Oui, tant qu'aucun technicien ne l'a prise.",
  },
  {
    id: "devis",
    question: "Que faire quand je reçois le devis ?",
    answer:
      "Choisir de réparer tout de suite, de planifier la réparation sur l'un des créneaux proposés, ou de refuser. Le devis indique jusqu'à quand choisir.",
  },
  {
    id: "pro",
    question: "Je suis technicien : comment recevoir des demandes ?",
    answer:
      "Créez votre compte, déclarez vos compétences, votre zone et vos horaires, puis envoyez vos justificatifs. Une fois votre dossier vérifié, les demandes compatibles vous sont proposées quand vous êtes en ligne.",
  },
];

export default function HomePage() {
  return (
    <>
      <SiteHeader />

      <main id="contenu" className="flex-1">
        {/* Ouverture : la promesse en clair, puis le bon d'intervention qui la montre. */}
        <section className="mx-auto grid w-full max-w-6xl gap-12 px-4 pt-10 pb-16 sm:px-6 sm:pt-16 lg:grid-cols-12 lg:gap-8 lg:px-8 lg:pt-24 lg:pb-28">
          <div className="lg:col-span-7">
            <h1 className="text-display font-semibold">
              Signalez la panne. Un technicien qualifié, à proximité, prend la demande.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted-foreground">
              Kitchn relie les cafés, hôtels et restaurants aux techniciens qui entretiennent et réparent
              leurs équipements de cuisine, du chaud comme du froid.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/inscription" className={buttonVariants({ size: "touch" })}>
                Créer un compte
                <ArrowRight aria-hidden="true" data-icon="inline-end" />
              </Link>
              <Link href="/connexion" className={buttonVariants({ size: "touch", variant: "outline" })}>
                Se connecter
              </Link>
            </div>
          </div>

          <figure className="lg:col-span-5 lg:mt-24">
            <InterventionTicket />
            <figcaption className="mt-3 text-sm text-muted-foreground">
              Exemple fictif. Les délais réels dépendent des techniciens disponibles près de chez vous.
            </figcaption>
          </figure>
        </section>

        {/* Restaurateurs : une liste de définitions en lignes, pas une grille de cartes. */}
        <section aria-labelledby="restaurateurs" className="border-t border-border">
          <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:gap-8 lg:px-8 lg:py-24">
            <div className="lg:col-span-4">
              <h2 id="restaurateurs" className="text-2xl font-semibold sm:text-3xl">
                Ce que vous savez avant et pendant chaque intervention
              </h2>
              <p className="mt-4 max-w-md text-muted-foreground">
                Pour les gérants et les équipes de cuisine des cafés, hôtels et restaurants.
              </p>
            </div>
            <dl className="divide-y divide-border border-y border-border lg:col-span-8">
              {guarantees.map((item) => (
                <div key={item.term} className="grid gap-1 py-5 sm:grid-cols-5 sm:gap-6">
                  <dt className="font-heading text-lg font-medium sm:col-span-2">{item.term}</dt>
                  <dd className="max-w-prose text-muted-foreground sm:col-span-3">{item.description}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Techniciens : bande sombre, seul changement de fond de la page. */}
        <section aria-labelledby="techniciens" className="dark bg-background text-foreground">
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:gap-8 lg:px-8 lg:py-24">
            <div className="lg:col-span-6">
              <h2 id="techniciens" className="text-2xl font-semibold sm:text-3xl">
                Techniciens : des demandes dans votre zone et vos compétences
              </h2>
              <p className="mt-4 max-w-md text-muted-foreground">
                Pour les indépendants de la maintenance en cuisine professionnelle.
              </p>
              <Link
                href="/inscription/technicien"
                className={cn(buttonVariants({ size: "touch" }), "mt-8 w-full sm:w-auto")}
              >
                Proposer mes services
                <ArrowRight aria-hidden="true" data-icon="inline-end" />
              </Link>
            </div>
            <ol className="divide-y divide-border border-y border-border lg:col-span-6">
              {technicianPoints.map((point) => (
                <li key={point} className="max-w-prose py-5">
                  {point}
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Questions fréquentes : un fil de conversation, une réponse ouverte à la fois. */}
        <section aria-labelledby="questions" className="border-t border-border">
          <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:gap-8 lg:px-8 lg:py-24">
            <div className="lg:col-span-4">
              <h2 id="questions" className="text-2xl font-semibold sm:text-3xl">
                Questions fréquentes
              </h2>
              <p className="mt-4 max-w-md text-muted-foreground">Touchez une question pour lire la réponse.</p>
            </div>
            <Faq items={faqItems} defaultValue="frais" className="lg:col-span-8" />
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}

function InterventionTicket() {
  return (
    <div className="rounded-md border border-border bg-card shadow-sm">
      <div className="flex items-baseline justify-between gap-4 border-b border-dashed border-input px-5 py-4">
        <p className="font-heading text-sm font-medium tracking-wide uppercase">Bon d&apos;intervention</p>
        <p className="text-sm text-muted-foreground">Exemple</p>
      </div>

      <div className="border-b border-border px-5 py-4">
        <p className="font-medium">Four mixte, 10 niveaux</p>
        <p className="text-sm text-muted-foreground">Cuisine principale · ne chauffe plus</p>
      </div>

      <ol className="relative px-5 py-5">
        {ticketSteps.map((step, index) => (
          <li key={step.title} className="relative grid grid-cols-[auto_1fr] gap-x-4 pb-5">
            <span
              aria-hidden="true"
              className="animate-trace-rail absolute top-4 bottom-0 left-1 w-px bg-input"
              style={{ animationDelay: `${300 + index * 350}ms` }}
            />
            <span aria-hidden="true" className="relative mt-1.5 size-2 bg-foreground ring-4 ring-card" />
            <div>
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-medium">{step.title}</span>
                <time className="text-sm text-muted-foreground">{step.time}</time>
              </p>
              <p className="mt-0.5 text-sm text-muted-foreground">{step.detail}</p>
            </div>
          </li>
        ))}
        <li className="relative grid grid-cols-[auto_1fr] gap-x-4">
          <span aria-hidden="true" className="relative mt-1.5 size-2 bg-primary ring-4 ring-card" />
          <div>
            <p className="flex flex-wrap items-baseline gap-x-3">
              <span className="font-medium">Devis reçu</span>
              <time className="text-sm text-muted-foreground">14 h 37</time>
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Joint de porte, pose comprise. Réparer maintenant, planifier ou refuser.
            </p>
            <p className="mt-3 font-heading text-lg font-medium text-primary">À choisir avant 14 h 52</p>
          </div>
        </li>
      </ol>
    </div>
  );
}
