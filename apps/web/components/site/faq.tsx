"use client";

import { useId, useState } from "react";
import type { ComponentProps, KeyboardEvent, ReactNode } from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

// Questions fréquentes en lignes dépliables séparées par des filets, sans carte ni bulle (kitchn-design, section 2).
// Une réponse ouverte à la fois ; flèches haut / bas, Début et Fin passent d'une question à l'autre.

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

export type FaqProps = Omit<ComponentProps<"div">, "defaultValue"> & {
  items: FaqItem[];
  value?: string | null;
  defaultValue?: string | null;
  onValueChange?: (value: string | null) => void;
};

export function Faq({ items, value, defaultValue = null, onValueChange, className, ...props }: FaqProps) {
  const uid = useId();
  const [own, setOwn] = useState(defaultValue);
  const openId = value === undefined ? own : value;

  const toggle = (id: string) => {
    const next = openId === id ? null : id;
    if (value === undefined) setOwn(next);
    onValueChange?.(next);
  };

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
    <div
      data-slot="faq"
      onKeyDown={onKeyDown}
      className={cn("w-full divide-y divide-border border-y border-border", className)}
      {...props}
    >
      {items.map((item) => {
        const open = openId === item.id;
        const questionId = `${uid}-${item.id}-question`;
        const answerId = `${uid}-${item.id}-answer`;
        return (
          <div key={item.id}>
            <h3 className="font-sans text-base">
              <button
                id={questionId}
                type="button"
                data-slot="faq-question"
                aria-expanded={open}
                aria-controls={answerId}
                onClick={() => toggle(item.id)}
                className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-4 py-4 text-left font-medium transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {item.question}
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    "size-5 shrink-0 text-muted-foreground transition-transform duration-200",
                    open && "rotate-180",
                  )}
                />
              </button>
            </h3>
            <div
              id={answerId}
              role="region"
              aria-labelledby={questionId}
              hidden={!open}
              className="max-w-prose pb-5 text-muted-foreground"
            >
              {item.answer}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default Faq;
