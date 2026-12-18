// Mise en forme d'affichage d'un numéro français, par paires (« 06 12 34 56 78 », « +33 6 12 34 56 78 ») :
// seuls des espaces sont ajoutés, que l'API accepte (PHONE_PATTERN). Tout autre format est rendu tel quel.

export function formatPhone(value: string): string {
  const compact = value.replace(/[\s.-]/g, "");
  if (/^0\d{9}$/.test(compact)) return compact.replace(/(\d{2})(?=\d)/g, "$1 ");
  const international = /^\+33(\d{9})$/.exec(compact);
  if (international) return `+33 ${international[1][0]} ${international[1].slice(1).replace(/(\d{2})(?=\d)/g, "$1 ")}`;
  return value;
}
