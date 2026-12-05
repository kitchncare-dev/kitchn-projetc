"use client";

import { createContext, useContext } from "react";

/** Erreur de la case des conditions d'utilisation, et moyen de l'effacer quand elle est cochée. */
export const ConsentErrorContext = createContext<{ error?: string; onChange: (accepted: boolean) => void }>({
  onChange: () => {},
});

export const useConsentError = () => useContext(ConsentErrorContext);
