// Thème clair ou sombre (2026-12-18, demande du propriétaire) : choix de la personne, gardé sur l'appareil
// (localStorage), appliqué à tout le site par la classe `dark` de <html> (variables sombres de globals.css, pour
// chaque palette). « Auto » suit le réglage de l'appareil ; c'est le choix par défaut (demande du propriétaire, 2026-12-23).
// Le script `COLOR_SCHEME_SCRIPT` l'applique avant le premier affichage (pas d'éclair clair en mode sombre).

export type ColorScheme = "light" | "dark" | "system";

export const COLOR_SCHEMES: { value: ColorScheme; label: string }[] = [
  { value: "light", label: "Clair" },
  { value: "dark", label: "Sombre" },
  { value: "system", label: "Automatique (réglage de l’appareil)" },
];

export const COLOR_SCHEME_KEY = "kitchn-theme";
/** Événement émis sur `window` quand le thème appliqué change (choix ou réglage de l'appareil). */
export const COLOR_SCHEME_EVENT = "kitchn-theme-change";

export function parseColorScheme(value: string | null | undefined): ColorScheme {
  return value === "dark" || value === "light" ? value : "system";
}

/**
 * Script inséré dans <head> : lit le choix, pose la classe `dark` et `color-scheme` (barres de défilement,
 * champs natifs), puis suit le réglage de l'appareil en mode automatique. Sans choix ni stockage (navigation privée) : automatique.
 */
export const COLOR_SCHEME_SCRIPT = `(function(){
var k=${JSON.stringify(COLOR_SCHEME_KEY)},e=${JSON.stringify(COLOR_SCHEME_EVENT)},m=window.matchMedia("(prefers-color-scheme: dark)");
function read(){try{return localStorage.getItem(k)}catch(_){return null}}
function apply(){var c=read(),d=c==="dark"||(c!=="light"&&m.matches),r=document.documentElement;
r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light";window.dispatchEvent(new Event(e));}
window.__kitchnApplyTheme=apply;apply();
if(m.addEventListener)m.addEventListener("change",apply);
window.addEventListener("storage",function(ev){if(ev.key===k)apply();});
})();`;

declare global {
  interface Window {
    __kitchnApplyTheme?: () => void;
  }
}

export function readColorScheme(): ColorScheme {
  try {
    return parseColorScheme(window.localStorage.getItem(COLOR_SCHEME_KEY));
  } catch {
    return "system";
  }
}

/** Enregistre le choix sur l'appareil et l'applique tout de suite (toutes les pages ouvertes suivent). */
export function saveColorScheme(scheme: ColorScheme): void {
  try {
    window.localStorage.setItem(COLOR_SCHEME_KEY, scheme);
  } catch {
    // Stockage indisponible : le choix vaut pour cette page seulement
    document.documentElement.classList.toggle(
      "dark",
      scheme === "dark" || (scheme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches),
    );
    window.dispatchEvent(new Event(COLOR_SCHEME_EVENT));
    return;
  }
  window.__kitchnApplyTheme?.();
}

/** Le thème appliqué est-il sombre ? (classe de <html>, posée par le script) */
export function isDarkApplied(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains("dark");
}
