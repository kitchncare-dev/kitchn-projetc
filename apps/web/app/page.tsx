import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Faq, type FaqItem } from "@/components/site/faq";
import { KitchenLine, LINE_RATIO } from "@/components/site/kitchen-line";
import { RequestExample } from "@/components/site/request-example";
import { SiteFooter, SiteHeader } from "@/components/site/site-chrome";
import { buttonVariants } from "@/components/ui/button-variants";
import { EquipmentDrawing } from "@/components/ui/equipment-icon";
import { pageWidth } from "@/components/ui/fronton";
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

// Familles d'appareils du catalogue (F08), du chaud au froid : « mon équipement est-il couvert ? » se lit d'un coup d'œil.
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

const TECHNICIAN_POINTS = [
  { term: "Votre périmètre", text: "Vous déclarez vos compétences, votre zone d'intervention et vos horaires." },
  {
    term: "Vos missions",
    text: "Quand vous êtes en ligne, les demandes compatibles vous sont proposées. Vous acceptez celles qui vous conviennent.",
  },
  { term: "Votre devis", text: "Sur place, vous envoyez le diagnostic puis, si vous le souhaitez, un devis avec vos créneaux." },
  { term: "Votre dossier", text: "Vos justificatifs sont vérifiés avant votre première mission." },
];

export default function HomePage() {
  return (
    <>
      <SiteHeader />

      <main id="contenu" className="flex-1">
        {/* Le fronton de l'accueil : la promesse, la touche, et la ligne de cuisine posée sur le bord. */}
        <section className="on-enamel overflow-hidden">
          <div className={cn(pageWidth, "pt-10 pb-10 sm:pt-16 sm:pb-12 lg:pt-20")}>
            <h1 className="max-w-5xl text-display font-extrabold text-balance">
              <span className="block">Signalez la panne.</span> Un technicien qualifié, à{"\u00a0"}proximité, prend la demande.
            </h1>
            <div className="mt-6 flex flex-col gap-7 lg:mt-8 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
              <p className="max-w-xl text-lg text-muted-foreground">
                Kitchn relie les cafés, hôtels et restaurants aux techniciens qui entretiennent et réparent leurs
                équipements de cuisine, du chaud comme du froid.
              </p>
              {/* Une seule action : « Se connecter » est déjà dans l'en-tête. */}
              <Link href="/inscription" className={cn(buttonVariants({ size: "touch" }), "w-full sm:w-auto sm:self-start lg:self-end")}>
                Créer un compte
                <ArrowRight aria-hidden="true" />
              </Link>
            </div>
          </div>
          <KitchenLine className={LINE_RATIO} />
        </section>

        {/* Ce qu'on suit : la demande telle qu'elle s'affiche dans l'application. */}
        <section aria-labelledby="suivi" className={cn(pageWidth, "grid gap-8 py-14 sm:py-20 lg:grid-cols-12 lg:items-center lg:gap-14")}>
          <div className="flex flex-col gap-3 lg:col-span-5">
            <h2 id="suivi" className="text-3xl font-bold text-balance sm:text-4xl">
              La demande se suit étape par étape
            </h2>
            <p className="max-w-prose text-lg text-muted-foreground">
              L&apos;arrivée n&apos;est confirmée que lorsque le technicien est réellement sur place. Le diagnostic et le devis
              arrivent dans la même page, et c&apos;est vous qui décidez de la suite.
            </p>
          </div>
          <RequestExample className="lg:col-span-6 lg:col-start-7" />
        </section>

        {/* Ce qui est couvert : la légende du plan. */}
        <section aria-labelledby="equipements" className="bg-muted">
          <div className={cn(pageWidth, "flex flex-col gap-6 py-14 sm:gap-8 sm:py-20")}>
            <h2 id="equipements" className="text-3xl font-bold text-balance sm:text-4xl">
              Du four à la chambre froide
            </h2>
            <ul className="grid grid-cols-2 gap-x-5 border-t-[1.5px] border-foreground sm:gap-x-8 md:grid-cols-4">
              {EQUIPMENT.map((name) => (
                <li key={name} className="flex min-h-16 items-center gap-3 border-b border-border py-3 leading-tight font-medium">
                  <EquipmentDrawing name={name} />
                  <span className="min-w-0">{name}</span>
                </li>
              ))}
              <li className="flex min-h-16 items-center border-b border-border py-3 text-sm leading-snug text-muted-foreground">
                Un autre appareil&nbsp;? Vous le décrivez vous-même.
              </li>
            </ul>
          </div>
        </section>

        {/* Restaurateurs : questions et réponses en fil de conversation, une réponse ouverte à la fois. */}
        <section aria-labelledby="restaurateurs" className={cn(pageWidth, "grid gap-8 py-14 sm:py-20 lg:grid-cols-12 lg:gap-14")}>
          <h2 id="restaurateurs" className="text-3xl font-bold text-balance sm:text-4xl lg:col-span-5">
            Ce que vous savez avant et pendant chaque intervention
          </h2>
          <Faq items={guarantees} defaultValue="frais" className="lg:col-span-6 lg:col-start-7" />
        </section>

        {/* Techniciens : l'autre public, sur l'émail. */}
        <section aria-labelledby="techniciens" className="on-enamel">
          <div className={cn(pageWidth, "grid gap-10 py-14 sm:py-20 lg:grid-cols-12 lg:gap-14")}>
            <div className="flex flex-col items-start gap-7 lg:col-span-5">
              <h2 id="techniciens" className="text-3xl font-bold text-balance sm:text-4xl">
                Techniciens : des demandes dans votre zone et vos compétences
              </h2>
              <Link href="/inscription/technicien" className={cn(buttonVariants({ size: "touch" }), "w-full sm:w-auto")}>
                Proposer mes services
                <ArrowRight aria-hidden="true" />
              </Link>
            </div>
            <dl className="divide-y divide-border border-y border-border lg:col-span-6 lg:col-start-7">
              {TECHNICIAN_POINTS.map((point) => (
                <div key={point.term} className="grid gap-1 py-4 sm:grid-cols-[10rem_1fr] sm:gap-6">
                  <dt className="font-heading text-lg font-bold">{point.term}</dt>
                  <dd className="max-w-prose text-muted-foreground">{point.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Contact : une question avant de créer un compte. */}
        <section aria-labelledby="contact" className={cn(pageWidth, "flex flex-col gap-5 py-12 sm:flex-row sm:items-center sm:justify-between sm:py-14")}>
          <div className="flex flex-col gap-1">
            <h2 id="contact" className="text-2xl font-bold">
              Une question avant de commencer ?
            </h2>
            <p className="max-w-prose text-muted-foreground">
              Écrivez à l&apos;équipe Kitchn, sans créer de compte. Nous vous répondons par e-mail.
            </p>
          </div>
          <Link href="/contact" className={cn(buttonVariants({ variant: "outline", size: "touch" }), "w-full shrink-0 sm:w-auto")}>
            Nous contacter
          </Link>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
