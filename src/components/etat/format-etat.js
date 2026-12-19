import { localeCourante } from "../../i18n";

// Nombres du tableau de bord. « — » : aucune base de calcul.
const VIDE = "—";
export const nombre = (n) => Number(n || 0).toLocaleString(localeCourante());
export const decimale = (n) => (n == null ? VIDE : n.toLocaleString(localeCourante(), { maximumFractionDigits: 1 }));
export const pourcent = (n) => (n == null ? VIDE : `${decimale(n)} %`);
export const dateHeure = (iso) => (iso ? new Date(iso).toLocaleString(localeCourante(), { dateStyle: "medium", timeStyle: "short" }) : VIDE);
