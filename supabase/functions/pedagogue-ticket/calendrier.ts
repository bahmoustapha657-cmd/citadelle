// ── Le calendrier de l'école, pour Guinée Éducation ────────────────────────
// Règles PURES (testées par tests/pedagogue-ticket.test.js). Rentrée, fin des
// cours, congés et compositions y placent les leçons : ils partent toujours.
// Le reste (réunion, fête…) ne part que s'il s'adresse à ce compte, avec le
// même tri que le bandeau d'EduGest (evenements_me_concernant).
import { SECTIONS_ECOLE, anneeScolaireDeDate, getSectionLabel } from "../_shared/app/src/constants.js";
import { champsEvenement, periodeEvenement } from "../_shared/app/src/evenements-calendrier.js";
import type { CompteEnseignant } from "./perimetre.ts";

export type EvenementPedagogue = {
  type: string;
  titre: string;
  debut: string;
  // Dernier jour, s'il y en a plusieurs.
  fin?: string;
  // Absent : toute l'école.
  sections?: string[];
  // Jours d'annonce avant le début ; absent : ne s'annonce pas à ce compte.
  annonce?: number;
  consigne?: string;
};

export type LigneEvenement = { extra?: Record<string, unknown> | null };

const TYPES_DATES = ["rentree", "fin", "conge", "exam"];
const TYPES = [...TYPES_DATES, "reunion", "evenement", "autre"];
const TITRE_MAX = 150;
const CONSIGNE_MAX = 300;
const EVENEMENTS_MAX = 120;

// Sections du compte ; toutes si rien ne lui est attribué. Un chef de section
// reçoit les deux siennes, l'Administrateur toutes.
export function sectionsDuCalendrier(compte: CompteEnseignant & { role: string }): string[] {
  if (compte.role === "primaire") return ["prescolaire", "primaire"];
  if (compte.role === "college") return ["college", "lycee"];
  const siennes = compte.role === "enseignant" ? [compte.section, ...(compte.sections ?? [])] : [];
  const connues = SECTIONS_ECOLE.filter((s: string) => siennes.includes(s));
  return connues.length ? connues : SECTIONS_ECOLE;
}

export function calendrierDuCompte({ compte, evenements, annee, jour }: {
  compte: CompteEnseignant & { role: string };
  evenements: LigneEvenement[];
  annee: string;
  // Aujourd'hui, AAAA-MM-JJ : une réunion passée ne sert plus.
  jour: string;
}): EvenementPedagogue[] {
  const siennes = sectionsDuCalendrier(compte);
  const destinataire = compte.role === "enseignant" ? "enseignants" : "personnel";
  // Même date pour le collège et le lycée : deux événements ici, un seul là-bas.
  const recus = new Map<string, EvenementPedagogue>();
  for (const { extra } of evenements) {
    const champs = champsEvenement(extra ?? {});
    const { debut, fin } = periodeEvenement(champs);
    if (!champs.titre || !debut || anneeScolaireDeDate(debut) !== annee) continue;
    const section = SECTIONS_ECOLE.find((s: string) => getSectionLabel(s) === champs.niveau);
    if (section && !siennes.includes(section)) continue;
    const annonce = champs.destinataires.includes(destinataire);
    if (!TYPES_DATES.includes(champs.type) && !(annonce && fin >= jour)) continue;
    const consigne = annonce ? champs.description.slice(0, CONSIGNE_MAX) : "";
    const ev: EvenementPedagogue = {
      type: TYPES.includes(champs.type) ? champs.type : "autre",
      titre: champs.titre.slice(0, TITRE_MAX),
      debut,
      ...(fin > debut && { fin }),
      ...(section && { sections: [section] }),
      ...(annonce && { annonce: champs.joursAvant }),
      ...(consigne && { consigne }),
    };
    const cle = JSON.stringify({ ...ev, sections: !!section });
    const deja = recus.get(cle);
    if (deja?.sections && section) deja.sections = SECTIONS_ECOLE.filter((s: string) => s === section || deja.sections!.includes(s));
    else recus.set(cle, ev);
  }
  return [...recus.values()].sort((a, b) => a.debut.localeCompare(b.debut)).slice(0, EVENEMENTS_MAX);
}
