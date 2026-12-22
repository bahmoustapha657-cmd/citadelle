// ════════════════════════════════════════════════════════════════════════
//  etat — règles pures : agents de l'État, lecture des fiches d'une école
// ════════════════════════════════════════════════════════════════════════
// Module SANS accès réseau : index.ts l'importe, les tests Node
// (tests/etat-regles.test.js) le chargent tel quel.
import { CHAMPS_PAIEMENT, elevePaiementsDepuisLigne } from "../_shared/app/src/ecartes-non-reinscrits.js";
import { infoEcole } from "../rappel-reinscriptions/cibles.ts";

// Domaine technique des comptes de l'État : séparé de celui des écoles
// (login.code@edugest.app) et du superadmin. Repris dans src/backend.js.
export const DOMAINE_ETAT = "etat.edugest.app";
export const emailAgent = (login: string) => `${login}@${DOMAINE_ETAT}`;

// Niveau de l'agent → type de son territoire (null : tout le pays). Même
// règle que le déclencheur etat_agent_verifier, qui fait foi.
export const TERRITOIRE_DU_NIVEAU: Record<string, string | null> = {
  ministere: null, ire: "region", dpe: "prefecture", dce: "commune", dsee: "secteur",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const estUuid = (valeur: unknown): valeur is string => typeof valeur === "string" && UUID.test(valeur);
const texte = (valeur: unknown) => String(valeur ?? "").replace(/\s+/g, " ").trim();

export type FicheAgent = { nom: string; fonction: string; niveau: string; territoire_id: string | null };

export function validerFiche(corps: Record<string, unknown>): { error: string } | { fiche: FicheAgent } {
  const nom = texte(corps.nom);
  const fonction = texte(corps.fonction);
  const niveau = texte(corps.niveau);
  if (nom.length < 2 || nom.length > 120) return { error: "Le nom de l'agent est requis." };
  if (fonction.length > 120) return { error: "Fonction trop longue (120 caractères au plus)." };
  if (!Object.hasOwn(TERRITOIRE_DU_NIVEAU, niveau)) return { error: "Niveau inconnu." };
  // Un agent sans territoire verrait tout le pays : jamais par oubli.
  if (niveau === "ministere") return { fiche: { nom, fonction, niveau, territoire_id: null } };
  if (!estUuid(corps.territoireId)) return { error: "Choisissez le territoire de cet agent." };
  return { fiche: { nom, fonction, niveau, territoire_id: corps.territoireId } };
}

export function validerLogin(valeur: unknown): { error: string } | { login: string } {
  const login = texte(valeur).toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(login)) {
    return { error: "Identifiant invalide (3 à 40 caractères : lettres sans accent, chiffres, . _ -)." };
  }
  return { login };
}

// Mot de passe temporaire, montré UNE fois au superadmin et remplacé à la
// première connexion. Sans caractères qui se confondent (0/O, 1/l/I) : il est
// souvent dicté au téléphone. 58 symboles ^ 12 ≈ 2^70.
const ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function motDePasseTemporaire(octets: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  // Tirage par rejet : un reste de division favoriserait les premières lettres.
  const limite = 256 - (256 % ALPHABET.length);
  let mdp = "";
  while (mdp.length < 12) {
    for (const o of octets(24)) if (o < limite && mdp.length < 12) mdp += ALPHABET[o % ALPHABET.length];
  }
  return mdp;
}

// Colonnes lues pour les effectifs : ni nom, ni matricule, ni contact — ce
// qui n'est pas lu ne peut pas fuir. Les champs de paiement disent seulement
// si l'élève s'est réinscrit (ecartes-non-reinscrits.js).
export const SELECT_ELEVE = ["id", "section", "classe", "sexe", "statut",
  ...["dateDepart", "redoublantAnnee", ...CHAMPS_PAIEMENT].map((c) => `${c}:extra->${c}`)].join(",");

export const eleveDepuisLigne = (ligne: Record<string, unknown>) => ({
  ...elevePaiementsDepuisLigne(ligne),
  section: ligne.section, sexe: ligne.sexe,
  dateDepart: ligne.dateDepart ?? null, redoublantAnnee: ligne.redoublantAnnee ?? null,
});

// Fiche école telle que l'application la lit (réglages de `extra`), avec ses
// replis : rentrée en octobre, année du jour si l'école n'a pas réglé la sienne.
export function schoolInfoEtat(extra: Record<string, unknown> | null | undefined, maintenant: Date) {
  return { ...(extra || {}), ...infoEcole(extra, maintenant) };
}
