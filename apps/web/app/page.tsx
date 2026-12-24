import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Faq, type FaqItem } from "@/components/site/faq";
import { InterventionTicket } from "@/components/site/intervention-ticket";
import { KitchenLine, LINE_RATIO } from "@/components/site/kitchen-line";
import { SiteFooter, SiteHeader } from "@/components/site/site-chrome";
import { buttonVariants } from "@/components/ui/button-variants";
import { EquipmentDrawing } from "@/components/ui/equipment-icon";
import { cn } from "@/lib/utils";

// P01 : page d'accueil publique (docs/web/pages-communes.md).
// Tout ce qui est affirmé ici correspond à une règle des fiches F09 à F15 ; rien n'est inventé.

export const metadata: Metadata = {
  title: { absolute: "Kitchn : maintenance des équipements de cuisine professionnelle" },
};

// Ce que le restaurateur sait, en fil de conversation : chaque réponse reprend une règle des fiches F09 à F15.
const guarantees: FaqItem[] = [
  {
    id: "frais",
    question: "Combien coûte le déplacement ?",
    answer: "Les frais s'affichent avant l'envoi de la demande. Vous décidez de l'envoyer en les connaissant.",
  },
  {
    id: "technicien",
    question: "Qui intervient ?",
    answer:
      "Un technicien dont le dossier et les justificatifs ont été vérifiés, compétent pour votre type d'équipement et proche de votre établissement.",
  },
  {
    id: "suivi",
    question: "Comment savoir où il en est ?",
    answer:
      "Vous suivez la demande à chaque étape. L'arrivée n'est confirmée que lorsque le technicien est réellement sur place.",
  },
  {
    id: "diagnostic",
    question: "Saurai-je ce qui ne va pas ?",
    answer: "Oui : le technicien envoie un diagnostic après son arrivée, même s'il ne propose pas de réparation.",
  },
  {
    id: "devis",
    question: "Combien coûte la réparation ?",
    answer:
      "Le devis détaille pièces, main-d'œuvre et TVA, ligne par ligne, avec les créneaux proposés. Vous choisissez de réparer tout de suite, de planifier ou de refuser.",
  },
  {
    id: "historique",
    question: "Et l'historique de mes appareils ?",
    answer: "Chaque équipement a sa fiche : documents, pannes et réparations restent rattachés à l'appareil.",
  },
];

// Équipements pris en charge, du chaud au froid : le dessin se déduit du nom.
const EQUIPMENT = [
  "Fours",
  "Pianos et plaques",
  "Friteuses",
  "Planchas et grills",
  "Marmites et sauteuses",
  "Lave-vaisselle",
  "Machines à café",
  "Armoires réfrigérées",
  "Tables réfrigérées",
  "Vitrines réfrigérées",
  "Congélateurs coffres",
  "Chambres froides",
  "Cellules de refroidissement",
  "Machines à glaçons",
  "Groupes frigorifiques",
];

const technicianPoints: string[] = [
  "Vous déclarez vos compétences, votre zone d'intervention et vos horaires.",
  "Quand vous êtes en ligne, les demandes compatibles vous sont proposées. Vous acceptez celles qui vous conviennent.",
  "Sur place, vous envoyez le diagnostic puis, si vous le souhaitez, un devis avec vos créneaux.",
  "Votre dossier et vos justificatifs sont vérifiés avant votre première mission.",
];

export default function HomePage() {
  return (
    <>
      <SiteHeader />

      <main id="contenu" className="flex-1">
        {/* Ouverture : la promesse en clair, puis le bon d'intervention qui la montre. */}
        <section className="mx-auto grid w-full max-w-6xl gap-12 px-4 pt-10 pb-16 sm:px-8 sm:pt-16 lg:grid-cols-12 lg:gap-8 lg:pt-24 lg:pb-28">
          <div className="lg:col-span-7">
            <h1 className="text-display font-bold">
              Signalez la panne. Un technicien qualifié, à proximité, prend la demande.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted-foreground">
              Kitchn relie les cafés, hôtels et restaurants aux techniciens qui entretiennent et réparent
              leurs équipements de cuisine, du chaud comme du froid.
            </p>
            {/* Une seule action : « Se connecter » est déjà dans l'en-tête. */}
            <Link
              href="/inscription"
              className={cn(buttonVariants({ size: "touch" }), "mt-8 w-full sm:w-auto")}
            >
              Créer un compte
              <ArrowRight aria-hidden="true" data-icon="inline-end" />
            </Link>
          </div>

          <div className="lg:col-span-5 lg:mt-24">
            <InterventionTicket />
          </div>
        </section>

        {/* Équipements couverts : la ligne de cuisine dessinée, puis la liste (demande du propriétaire, 2026-12-24). */}
        <section aria-labelledby="equipements" className="overflow-hidden">
          <KitchenLine className={cn(LINE_RATIO, "border-b border-border")} />
          <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-8 lg:py-24">
            <h2 id="equipements" className="text-2xl font-semibold sm:text-3xl">
              Du four à la chambre froide
            </h2>
            <ul className="mt-8 grid grid-cols-2 gap-x-4 border-t border-border sm:gap-x-8 md:grid-cols-4">
              {EQUIPMENT.map((name) => (
                <li key={name} className="flex min-h-16 items-center gap-3 border-b border-border py-3 leading-tight font-medium">
                  <EquipmentDrawing name={name} />
                  <span className="min-w-0">{name}</span>
                </li>
              ))}
              <li className="flex min-h-16 items-center border-b border-border py-3 text-sm text-muted-foreground">
                Un autre appareil ? Vous le décrivez vous-même.
              </li>
            </ul>
          </div>
        </section>

        {/* Restaurateurs : questions et réponses en fil de conversation, une réponse ouverte à la fois. */}
        <section aria-labelledby="restaurateurs" className="border-t border-border">
          <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-16 sm:px-8 lg:grid-cols-12 lg:gap-8 lg:py-24">
            <div className="lg:col-span-4">
              <h2 id="restaurateurs" className="text-2xl font-semibold sm:text-3xl">
                Ce que vous savez avant et pendant chaque intervention
              </h2>
            </div>
            <Faq items={guarantees} defaultValue="frais" className="lg:col-span-8" />
          </div>
        </section>

        {/* Techniciens : bande sombre, seul changement de fond de la page. */}
        <section aria-labelledby="techniciens" className="dark bg-background text-foreground">
          <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-16 sm:px-8 lg:grid-cols-12 lg:gap-8 lg:py-24">
            <div className="lg:col-span-6">
              <h2 id="techniciens" className="text-2xl font-semibold sm:text-3xl">
                Techniciens : des demandes dans votre zone et vos compétences
              </h2>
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

        {/* Contact : une question avant de créer un compte. */}
        <section aria-labelledby="contact">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-12 sm:flex-row sm:items-center sm:justify-between sm:px-8 sm:py-16">
            <div className="flex flex-col gap-2">
              <h2 id="contact" className="text-2xl font-semibold">
                Une question avant de commencer ?
              </h2>
              <p className="max-w-prose text-muted-foreground">
                Écrivez à l&apos;équipe Kitchn, sans créer de compte. Nous vous répondons par e-mail.
              </p>
            </div>
            <Link
              href="/contact"
              className={cn(buttonVariants({ variant: "outline", size: "touch" }), "w-full shrink-0 sm:w-auto")}
            >
              Nous contacter
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
