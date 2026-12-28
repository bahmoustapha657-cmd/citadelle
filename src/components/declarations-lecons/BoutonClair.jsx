import { Btn } from "../ui";

// Bouton discret, lisible aussi en mode sombre : le texte du bouton « ghost »
// garde la couleur de l'école, souvent trop foncée sur un fond sombre.
export function BoutonClair({ children, ...p }) {
  return <Btn sm v="ghost" {...p}><span style={{ color: "var(--lc-text-brand)" }}>{children}</span></Btn>;
}
