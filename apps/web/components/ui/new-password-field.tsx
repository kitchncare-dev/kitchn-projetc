"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import {
  Input as InputPrimitive,
  TextField as TextFieldPrimitive,
  type TextFieldProps as TextFieldPrimitiveProps,
} from "react-aria-components";

import { FieldDescription, FieldError, Label } from "@/components/ui/field";
import { PASSWORD_HINT, PASSWORD_MIN_LENGTH, isPasswordValid } from "@/lib/auth/password";
import { cn } from "@/lib/utils";

// Champ « mot de passe » d'une création de compte (inscriptions restaurateur et technicien).
// Les points se changent en caractères quand on affiche le mot de passe, l'œil s'ouvre et se ferme,
// et une jauge indique la robustesse pendant la saisie. Le vrai <input> reste dessous (transparent) :
// libellé, saisie, gestionnaires de mots de passe et lecteurs d'écran fonctionnent comme d'habitude ;
// seul son rendu est redessiné au-dessus. Police à chasse fixe dans ce seul champ, pour que chaque
// caractère occupe exactement 1ch (exception écrite dans docs/web/direction-artistique.md).
// La jauge ne fait que guider : l'API reste seule juge (8 à 128 caractères, dont un chiffre, une majuscule et un
// caractère spécial, F02). Tant que la règle n'est pas respectée, elle affiche « Trop faible » ; ensuite, la longueur.

const LEVELS = ["Trop faible", "Correct", "Bon", "Solide"] as const;

/** Niveau de 1 à 4 (0 : champ vide) : 1 tant que la règle de l'API n'est pas respectée, puis selon la longueur. */
export function passwordStrength(value: string): number {
  const length = Array.from(value).length;
  if (length === 0) return 0;
  if (!isPasswordValid(value)) return 1;
  if (length < PASSWORD_MIN_LENGTH + 4) return 2;
  if (length < PASSWORD_MIN_LENGTH + 8) return 3;
  return 4;
}

const LID_OPEN = { top: 5.5, bottom: 18.5 };
const LID_CLOSED = { top: 17, bottom: 17 };
const LASHES = ["M4.4 14.6 3 16.4", "M9 16.6 8.5 19", "M15 16.6l.5 2.4", "M19.6 14.6l1.4 1.8"];

const INSTANT: Transition = { duration: 0 };
const SPRING: Transition = { type: "spring", stiffness: 520, damping: 32 };
const LID_SPRING: Transition = { type: "spring", stiffness: 500, damping: 34 };
const SWAP: Transition = { duration: 0.12, ease: "easeOut" };
const BLINK: Transition = { duration: 1.1, times: [0, 0.5, 0.5, 1], repeat: Infinity, ease: "linear" };

const corner = (y: number) => 12 + (y - 12) * 0.64;
const eyePath = ({ top, bottom }: { top: number; bottom: number }) =>
  `M2 12C4 ${corner(top)} 7.5 ${top} 12 ${top}C16.5 ${top} 20 ${corner(top)} 22 12C20 ${corner(bottom)} 16.5 ${bottom} 12 ${bottom}C7.5 ${bottom} 4 ${corner(bottom)} 2 12Z`;

function Glyph({ char, visible, reduceMotion }: { char: string; visible: boolean; reduceMotion: boolean }) {
  const transition = reduceMotion ? INSTANT : SWAP;
  return (
    <span className="relative grid h-full w-[1ch] shrink-0 place-items-center">
      <motion.span
        initial={false}
        animate={{ opacity: visible ? 0 : 1 }}
        transition={transition}
        className="absolute size-[0.4em] rounded-full bg-current"
      />
      <motion.span initial={false} animate={{ opacity: visible ? 1 : 0 }} transition={transition} className="whitespace-pre">
        {char}
      </motion.span>
    </span>
  );
}

function Eye({ open, reduceMotion }: { open: boolean; reduceMotion: boolean }) {
  const clipId = useId();
  const lid = { d: eyePath(open ? LID_OPEN : LID_CLOSED) };
  const transition = reduceMotion ? INSTANT : LID_SPRING;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5 overflow-visible"
    >
      <clipPath id={clipId}>
        <motion.path initial={false} animate={lid} transition={transition} />
      </clipPath>
      <circle cx={12} cy={12} r={3} clipPath={`url(#${clipId})`} />
      <motion.path initial={false} animate={lid} transition={transition} />
      {LASHES.map((d) => (
        <motion.path
          key={d}
          d={d}
          initial={false}
          animate={{ pathLength: open ? 0 : 1, opacity: open ? 0 : 1 }}
          transition={reduceMotion ? INSTANT : { duration: 0.2, delay: open ? 0 : 0.08 }}
        />
      ))}
    </svg>
  );
}

type NewPasswordFieldProps = Omit<
  TextFieldPrimitiveProps,
  "className" | "children" | "isInvalid" | "validate" | "type" | "value" | "defaultValue" | "onChange"
> & {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  /** Message d'erreur à afficher ; le champ est alors marqué invalide. */
  errorMessage?: string;
  className?: string;
};

/** Nouveau mot de passe : libellé, saisie animée, jauge de robustesse, erreur. */
export function NewPasswordField({
  label = "Mot de passe",
  value,
  onChange,
  errorMessage,
  className,
  autoComplete = "new-password",
  isDisabled,
  isReadOnly,
  ...props
}: NewPasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const [selection, setSelection] = useState({ start: 0, end: 0, scroll: 0 });
  const input = useRef<HTMLInputElement>(null);
  const frame = useRef(0);
  const reduceMotion = useReducedMotion() ?? false;

  const chars = Array.from(value);
  const level = passwordStrength(value);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // Position du curseur et de la sélection, en caractères (les décalages du navigateur comptent en UTF-16).
  const read = () => {
    const el = input.current;
    if (!el) return;
    const start = Array.from(el.value.slice(0, el.selectionStart ?? 0)).length;
    const end = Array.from(el.value.slice(0, el.selectionEnd ?? 0)).length;
    const scroll = el.scrollLeft;
    setSelection((current) =>
      current.start === start && current.end === end && current.scroll === scroll ? current : { start, end, scroll },
    );
  };

  // Lecture immédiate (le curseur suit la frappe), puis une fois le défilement du champ stabilisé.
  const sync = () => {
    read();
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(read);
  };

  const toggle = () => {
    const el = input.current;
    const start = el?.selectionStart ?? null;
    const end = el?.selectionEnd ?? null;
    setVisible((current) => !current);
    // Changer le type du champ perd la sélection dans certains navigateurs : on la remet.
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      if (el && start !== null && end !== null && document.activeElement === el) el.setSelectionRange(start, end);
      read();
    });
  };

  const caret = focused && !isReadOnly && selection.start === selection.end;

  return (
    <TextFieldPrimitive
      data-slot="field"
      validationBehavior="aria"
      isInvalid={Boolean(errorMessage)}
      isDisabled={isDisabled}
      isReadOnly={isReadOnly}
      value={value}
      onChange={(next) => {
        onChange(next);
        sync();
      }}
      onFocus={() => {
        setFocused(true);
        sync();
      }}
      onBlur={() => setFocused(false)}
      className={cn("flex flex-col gap-2", className)}
      {...props}
    >
      <Label>{label}</Label>
      <div className="relative">
        <InputPrimitive
          ref={input}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onSelect={sync}
          onScroll={sync}
          data-slot="input"
          className={cn(
            "peer block h-12 w-full min-w-0 rounded-full border border-input bg-card pr-14 pl-5 font-mono text-base outline-none transition-[border-color,box-shadow,background-color] duration-200",
            // Le texte réel est invisible : son rendu est redessiné au-dessus.
            "text-transparent caret-transparent [-webkit-text-fill-color:transparent] selection:bg-transparent [&::-ms-reveal]:hidden",
            "autofill:shadow-[inset_0_0_0_100px_var(--color-card)]",
            "data-hovered:border-foreground/60 data-focused:border-ring data-focused:ring-4 data-focused:ring-ring/20",
            "data-invalid:border-destructive data-invalid:data-focused:ring-destructive/20",
            "data-disabled:cursor-not-allowed data-disabled:opacity-50 read-only:bg-muted",
          )}
        />

        {/* Rendu de la saisie : même décalage que le texte du champ (bordure + marge intérieure). */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-px overflow-hidden rounded-full">
          <div className="absolute inset-y-0 right-13 left-5 overflow-hidden font-mono text-base text-foreground">
            <div className="relative flex h-full items-center" style={{ transform: `translateX(${-selection.scroll}px)` }}>
              {focused && selection.end > selection.start ? (
                <span
                  className="absolute top-1/2 h-6 -translate-y-1/2 rounded-sm bg-primary/25"
                  style={{ left: `${selection.start}ch`, width: `${selection.end - selection.start}ch` }}
                />
              ) : null}
              {chars.map((char, index) => (
                <Glyph key={index} char={char} visible={visible} reduceMotion={reduceMotion} />
              ))}
              {caret ? (
                <motion.span
                  // Remonté à chaque frappe : le curseur reste plein pendant la saisie, puis clignote.
                  key={`${selection.end}:${chars.length}`}
                  animate={reduceMotion ? { opacity: 1 } : { opacity: [1, 1, 0, 0] }}
                  transition={reduceMotion ? INSTANT : BLINK}
                  style={{ left: `${selection.end}ch` }}
                  className="absolute top-1/2 -ml-px h-5 w-0.5 -translate-y-1/2 rounded-full bg-foreground"
                />
              ) : null}
            </div>
          </div>
        </div>

        <button
          type="button"
          aria-pressed={visible}
          aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          disabled={isDisabled}
          // Garde le focus dans le champ : on continue de taper après avoir affiché le mot de passe.
          onPointerDown={(event) => event.preventDefault()}
          onClick={toggle}
          className="absolute inset-y-1 right-1 flex w-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50"
        >
          <Eye open={visible} reduceMotion={reduceMotion} />
        </button>
      </div>

      {/* Jauge toujours en place (hauteur fixe) : la page ne bouge pas quand la saisie commence. */}
      <div className="flex flex-col gap-2 px-1">
        <div aria-hidden="true" className="flex gap-1.5">
          {LEVELS.map((name, index) => (
            <span key={name} className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
              <motion.span
                initial={false}
                animate={{ scaleX: index < level ? 1 : 0 }}
                transition={reduceMotion ? INSTANT : { ...SPRING, delay: index * 0.04 }}
                className={cn("block h-full origin-left rounded-full", level === 1 ? "bg-destructive" : "bg-foreground")}
              />
            </span>
          ))}
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <FieldDescription>{PASSWORD_HINT}</FieldDescription>
          <span aria-live="polite" className="relative flex h-5 shrink-0 justify-end overflow-hidden text-sm font-medium">
            <AnimatePresence initial={false} mode="popLayout">
              {level > 0 ? (
                <motion.span
                  key={level}
                  initial={reduceMotion ? false : { y: "100%", opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={reduceMotion ? { opacity: 0, transition: INSTANT } : { y: "-100%", opacity: 0 }}
                  transition={reduceMotion ? INSTANT : SPRING}
                  className={level === 1 ? "text-destructive" : "text-foreground"}
                >
                  <span className="sr-only">Robustesse : </span>
                  {LEVELS[level - 1]}
                </motion.span>
              ) : null}
            </AnimatePresence>
          </span>
        </div>
      </div>
      <FieldError>{errorMessage}</FieldError>
    </TextFieldPrimitive>
  );
}
