"use client";

import { Fragment, useId, useState } from "react";
import type { ComponentProps, KeyboardEvent, ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";

import { cn } from "@/lib/utils";

// Questions fréquentes en fil de conversation : la question à gauche, la réponse de Kitchn à droite.
// Couleurs, rayons et tailles viennent du thème (kitchn-design) ; mouvement coupé si l'utilisateur le demande.

const SEND: Transition = { type: "spring", visualDuration: 0.42, bounce: 0.28 };
const SHIFT: Transition = { type: "spring", visualDuration: 0.4, bounce: 0.1 };
const LEAVE: Transition = { duration: 0.16, ease: [0.4, 0, 1, 1] };
const INSTANT: Transition = { duration: 0 };

const QUESTION = '[data-slot="faq-question"]';
const KEY_STEPS: Record<string, (index: number, last: number) => number> = {
  ArrowDown: (index) => index + 1,
  ArrowUp: (index) => index - 1,
  Home: () => 0,
  End: (_, last) => last,
};

export type FaqItem = {
  id: string;
  question: string;
  answer: ReactNode;
};

/** Pastille de Kitchn à côté de chaque réponse. */
function KitchnMark() {
  return <span className="font-heading text-sm font-semibold">K</span>;
}

type BubbleProps = {
  item: FaqItem;
  ids: { question: string; answer: string };
  open: boolean;
  openId: string | null;
  reduced: boolean;
};

function Question({ item, ids, open, openId, reduced, onToggle }: BubbleProps & { onToggle: () => void }) {
  return (
    <motion.button
      id={ids.question}
      type="button"
      data-slot="faq-question"
      aria-expanded={open}
      aria-controls={open ? ids.answer : undefined}
      onClick={onToggle}
      // Chaque bulle se remesure quand une réponse s'ouvre : celles du dessous glissent.
      layout="position"
      layoutDependency={openId}
      transition={reduced ? INSTANT : SHIFT}
      whileTap={reduced ? undefined : { scale: 0.97 }}
      className={cn(
        "mr-8 min-h-11 cursor-pointer self-start sm:mr-16 rounded-2xl rounded-bl-sm px-4 py-2.5 text-left transition-colors duration-200 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        open ? "border border-border bg-card shadow-sm" : "border border-transparent bg-muted hover:bg-accent",
      )}
    >
      {item.question}
    </motion.button>
  );
}

function Answer({ item, ids, open, openId, reduced, avatar }: BubbleProps & { avatar: ReactNode }) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      {open && (
        <motion.div
          key="answer"
          data-slot="faq-answer"
          layout="position"
          layoutDependency={openId}
          initial={{ opacity: 0, scale: 0.6, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, transition: reduced ? INSTANT : LEAVE }}
          transition={reduced ? INSTANT : SEND}
          style={{ originX: 1, originY: 1 }}
          className="ml-8 flex items-end justify-end gap-2 sm:ml-16"
        >
          <div
            id={ids.answer}
            role="region"
            aria-labelledby={ids.question}
            className="rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-primary-foreground"
          >
            {item.answer}
          </div>
          {avatar != null && (
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-card text-primary"
            >
              {avatar}
            </span>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export type FaqProps = Omit<ComponentProps<"div">, "defaultValue"> & {
  items: FaqItem[];
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (value: string | null) => void;
  avatar?: ReactNode;
};

export function Faq({
  items,
  value,
  defaultValue = null,
  onValueChange,
  avatar = <KitchnMark />,
  className,
  ...props
}: FaqProps) {
  const reduced = useReducedMotion() ?? false;
  const uid = useId();
  const [own, setOwn] = useState(defaultValue);
  const openId = value === undefined ? own : value;

  const toggle = (id: string) => {
    const next = openId === id ? null : id;
    if (value === undefined) setOwn(next);
    onValueChange?.(next);
  };

  // Flèches haut / bas, Début et Fin passent d'une question à l'autre.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = KEY_STEPS[event.key];
    const target = event.target as HTMLElement;
    if (!step || !target.matches(QUESTION)) return;
    const questions = [...event.currentTarget.querySelectorAll<HTMLElement>(QUESTION)];
    const next = step(questions.indexOf(target), questions.length - 1);
    event.preventDefault();
    questions[(next + questions.length) % questions.length]?.focus();
  };

  return (
    <div data-slot="faq" onKeyDown={onKeyDown} className={cn("relative flex w-full max-w-xl flex-col gap-3", className)} {...props}>
      {items.map((item) => {
        const bubble = {
          item,
          ids: { question: `${uid}-${item.id}-question`, answer: `${uid}-${item.id}-answer` },
          open: openId === item.id,
          openId,
          reduced,
        };
        return (
          <Fragment key={item.id}>
            <Question {...bubble} onToggle={() => toggle(item.id)} />
            <Answer {...bubble} avatar={avatar} />
          </Fragment>
        );
      })}
    </div>
  );
}

export default Faq;
