"use client"

import type * as React from "react"
import { Check } from "lucide-react"
import { cn } from "cn"
import { Checkbox as CheckboxPrimitive, type CheckboxProps as CheckboxPrimitiveProps } from "react-aria-components"

// Case à cocher dans le style shadcn/ui (variante « aria »), construite sur react-aria-components.
// Zone cliquable : toute la ligne (case et libellé), au moins 44 px de haut.

type CheckboxProps = Omit<CheckboxPrimitiveProps, "children" | "className" | "isInvalid" | "validate"> & {
  children: React.ReactNode
  /** Message d'erreur à afficher ; la case est alors marquée invalide. */
  errorMessage?: string
  className?: string
}

function Checkbox({ children, errorMessage, className, ...props }: CheckboxProps) {
  return (
    <CheckboxPrimitive
      isInvalid={Boolean(errorMessage)}
      data-slot="checkbox"
      validationBehavior="aria"
      className={cn("group/checkbox flex min-h-11 cursor-pointer items-start gap-3 text-base", className)}
      {...props}
    >
      {({ isSelected, isInvalid, isFocusVisible }) => (
        <>
          <span
            aria-hidden="true"
            className={cn(
              "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-sm border border-input bg-card transition-colors",
              isSelected && "border-primary bg-primary text-primary-foreground",
              isInvalid && !isSelected && "border-destructive",
              isFocusVisible && "ring-3 ring-ring/30"
            )}
          >
            {isSelected ? <Check className="size-3.5" strokeWidth={3} /> : null}
          </span>
          <span className="flex flex-col gap-1">
            <span>{children}</span>
            {isInvalid && errorMessage ? (
              <span role="alert" className="text-sm text-destructive">{errorMessage}</span>
            ) : null}
          </span>
        </>
      )}
    </CheckboxPrimitive>
  )
}

export { Checkbox }
export type { CheckboxProps }
