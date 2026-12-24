"use client"

import type * as React from "react"
import { type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { LoaderCircle } from "lucide-react"
import {
  Button as ButtonPrimitive,
  Link as LinkPrimitive,
  type ButtonProps as ButtonPrimitiveProps,
  type LinkProps as LinkPrimitiveProps,
} from "react-aria-components"

import { buttonVariants } from "./button-variants"

/**
 * Bouton du thème. `isPending` : action en cours (envoi d'un formulaire, ajout d'une pièce jointe…) ;
 * une roue tourne devant le libellé, le bouton ne réagit plus et l'annonce aux lecteurs d'écran (react-aria).
 */
function Button({
  className,
  variant = "default",
  size = "default",
  isPending,
  children,
  ...props
}: Omit<ButtonPrimitiveProps, "className"> &
  React.RefAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    className?: string
  }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant}
      data-size={size}
      isPending={isPending}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    >
      {(renderProps) => (
        <>
          {isPending ? (
            <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" data-icon="inline-start" />
          ) : null}
          {typeof children === "function" ? children(renderProps) : children}
        </>
      )}
    </ButtonPrimitive>
  )
}

function LinkButton({
  className,
  variant = "default",
  size = "default",
  ...props
}: Omit<LinkPrimitiveProps, "className"> &
  VariantProps<typeof buttonVariants> & {
    className?: string
  }) {
  return (
    <LinkPrimitive
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, LinkButton, buttonVariants }
