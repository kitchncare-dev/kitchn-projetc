"use client"

import type * as React from "react"
import { cn } from "cn"
import {
  FieldError as FieldErrorPrimitive,
  Input as InputPrimitive,
  Label as LabelPrimitive,
  Text,
  TextArea as TextAreaPrimitive,
  TextField as TextFieldPrimitive,
  type FieldErrorProps,
  type InputProps,
  type LabelProps,
  type TextAreaProps,
  type TextFieldProps as TextFieldPrimitiveProps,
} from "react-aria-components"

// Champs de formulaire dans le style shadcn/ui (variante « aria »), construits sur react-aria-components :
// libellé associé, aide, message d'erreur relié au champ (aria-describedby, aria-invalid).
// L'erreur est fournie par le formulaire (`errorMessage`) : il décide quand l'afficher et l'efface
// dès que la saisie redevient correcte. Couleurs et rayons : uniquement les variables du thème.
// Forme (choix du propriétaire, 2026-12-08) : champs d'une ligne en pilule, zones de texte en rayon net (rounded-xl).

function Label({ className, ...props }: LabelProps) {
  return (
    <LabelPrimitive
      data-slot="label"
      className={cn("text-sm font-medium text-foreground", className)}
      {...props}
    />
  )
}

function Input({ className, ...props }: InputProps) {
  return (
    <InputPrimitive
      data-slot="input"
      className={cn(
        "block h-12 w-full min-w-0 rounded-full border border-input bg-card px-5 text-base text-foreground outline-none transition-[border-color,box-shadow,background-color] duration-200",
        "placeholder:text-muted-foreground data-hovered:border-foreground/60",
        "data-focused:border-ring data-focused:ring-4 data-focused:ring-ring/20",
        "data-invalid:border-destructive data-invalid:data-focused:ring-destructive/20",
        "data-disabled:cursor-not-allowed data-disabled:opacity-50 read-only:bg-muted",
        className
      )}
      {...props}
    />
  )
}

function TextArea({ className, ...props }: TextAreaProps) {
  return (
    <TextAreaPrimitive
      data-slot="textarea"
      className={cn(
        "block min-h-32 w-full min-w-0 rounded-xl border border-input bg-card px-4 py-3 text-base text-foreground outline-none transition-[border-color,box-shadow,background-color] duration-200",
        "placeholder:text-muted-foreground data-hovered:border-foreground/60",
        "data-focused:border-ring data-focused:ring-4 data-focused:ring-ring/20",
        "data-invalid:border-destructive data-invalid:data-focused:ring-destructive/20",
        "data-disabled:cursor-not-allowed data-disabled:opacity-50 read-only:bg-muted",
        className
      )}
      {...props}
    />
  )
}

function FieldDescription({ className, ...props }: React.ComponentProps<typeof Text>) {
  return (
    <Text
      slot="description"
      data-slot="field-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

function FieldError({ className, ...props }: FieldErrorProps) {
  return (
    <FieldErrorPrimitive
      data-slot="field-error"
      className={cn("text-sm text-destructive motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1", className)}
      {...props}
    />
  )
}

type TextFieldProps = Omit<TextFieldPrimitiveProps, "className" | "children" | "isInvalid" | "validate"> & {
  label: string
  description?: React.ReactNode
  /** Mention ajoutée au libellé d'un champ non obligatoire. */
  optional?: boolean
  placeholder?: string
  className?: string
  inputClassName?: string
  /** Contenu placé dans la zone du champ, à droite (bouton d'affichage du mot de passe…). */
  addon?: React.ReactNode
  /** Message d'erreur à afficher ; le champ est alors marqué invalide. */
  errorMessage?: string
  /** Zone de texte sur plusieurs lignes (présentation, note…). */
  multiline?: boolean
}

/** Champ texte complet : libellé, saisie, aide, erreur. */
function TextField({
  label,
  description,
  optional,
  placeholder,
  className,
  inputClassName,
  addon,
  errorMessage,
  multiline,
  ...props
}: TextFieldProps) {
  return (
    <TextFieldPrimitive
      data-slot="field"
      validationBehavior="aria"
      isInvalid={Boolean(errorMessage)}
      className={cn("flex flex-col gap-2", className)}
      {...props}
    >
      <Label>
        {label}
        {optional ? <span className="font-normal text-muted-foreground"> (facultatif)</span> : null}
      </Label>
      <div className="relative">
        {multiline ? (
          <TextArea placeholder={placeholder} className={inputClassName} />
        ) : (
          <Input placeholder={placeholder} className={cn(addon ? "pr-14" : undefined, inputClassName)} />
        )}
        {addon}
      </div>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      <FieldError>{errorMessage}</FieldError>
    </TextFieldPrimitive>
  )
}

/** Groupe de champs d'une étape ou d'un bloc, avec son titre. */
function FieldSet({ className, ...props }: React.ComponentProps<"fieldset">) {
  return (
    <fieldset
      data-slot="field-set"
      className={cn("flex min-w-0 flex-col gap-6", className)}
      {...props}
    />
  )
}

function FieldLegend({ className, ...props }: React.ComponentProps<"legend">) {
  return (
    <legend
      data-slot="field-legend"
      className={cn("mb-6 font-heading text-xl font-semibold", className)}
      {...props}
    />
  )
}

export { FieldDescription, FieldError, FieldLegend, FieldSet, Input, Label, TextArea, TextField }
export type { TextFieldProps }
