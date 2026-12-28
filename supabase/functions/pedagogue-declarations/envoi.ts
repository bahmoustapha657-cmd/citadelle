// ── Leçons déclarées dans Pédagogue (Guinée Éducation) ─────────────────────
// Règles PURES (testées par tests/pedagogue-declarations.test.js) de la
// fonction pedagogue-declarations. L'envoi est signé par la fonction
// declarations-edugest de Pédagogue avec le secret du pont : tout changement
// de format se fait des deux côtés, et les deux suites de tests partagent le
// même exemple signé.
import { seancesDuCompte, type CompteEnseignant, type LigneEmploi } from "../pedagogue-ticket/perimetre.ts";
import { refusTicket, type CompteTicket, type EcoleTicket } from "../pedagogue-ticket/ticket.ts";

export type Etat = "faite" | "pas_faite" | "rattrapee" | "retiree";
export type SeanceDeclaree = {
  date: string;
  heure: string;
  classe: string;
  titre: string;
  etat: Etat;
  rattrapeeLe?: string;
  le: string;
};
export type Envoi = { compte: string; seances: SeanceDeclaree[] };
export type SeanceRefusee = { rang: number; raison: "hors_emploi" | "date" };

// Ligne de la table declarations_lecons : enseignant, classe, matière et heures
// viennent de l'emploi du temps de l'école, jamais de l'envoi.
export type LigneDeclaration = {
  enseignant: string;
  classe: string;
  matiere: string;
  date: string;
  heure_debut: string;
  heure_fin: string;
  // L'heure telle qu'elle est écrite dans l'emploi du temps : la paie y retrouve la durée du cours.
  heure_emploi: string;
  titre: string;
  etat: Etat;
  rattrapee_le: string | null;
  declare_le: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HEURE = /^\d{2}:\d{2}$/;
const ETATS = ["faite", "pas_faite", "rattrapee", "retiree"];
const SEANCES_MAX = 100;
const TITRE_MAX = 300;
// Pédagogue signe pour 2 minutes ; deux serveurs n'ont pas la même heure.
const DUREE_MAX_S = 300;
const ECART_HORLOGE_S = 30;
// Une année scolaire : au-delà, ce n'est plus une réponse, c'est une erreur.
const ANCIENNETE_MAX_JOURS = 366;
// Même délai que la base (ecole_blocage_ecriture).
const DELAI_EXPIRATION_MS = 3 * 86_400_000;

const octets = (texte: string) => new TextEncoder().encode(texte);
const depuisBase64url = (texte: string) =>
  Uint8Array.from(atob(texte.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

function lireSeance(brut: unknown): SeanceDeclaree | null {
  const s = brut as Partial<SeanceDeclaree> | null;
  if (typeof s?.classe !== "string" || !s.classe.trim()) return null;
  if (!DATE.test(String(s.date)) || !HEURE.test(String(s.heure)) || !ETATS.includes(String(s.etat))) return null;
  if (typeof s.le !== "string" || Number.isNaN(Date.parse(s.le))) return null;
  return {
    date: s.date!, heure: s.heure!, classe: s.classe,
    titre: typeof s.titre === "string" ? s.titre.trim().slice(0, TITRE_MAX) : "",
    etat: s.etat!, le: s.le,
    ...(DATE.test(String(s.rattrapeeLe)) && { rattrapeeLe: s.rattrapeeLe }),
  };
}

// null : message refusé. La signature est vérifiée avant de lire le contenu.
export async function lireEnvoi(message: unknown, secret: string, maintenant: number): Promise<Envoi | null> {
  if (typeof message !== "string") return null;
  const [corps, signature, ...reste] = message.split(".");
  if (!corps || !signature || reste.length) return null;
  try {
    const cle = await crypto.subtle.importKey("raw", octets(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    if (!(await crypto.subtle.verify("HMAC", cle, depuisBase64url(signature), octets(corps)))) return null;
    const { v, iss, aud, sub, iat, exp, seances } = JSON.parse(new TextDecoder().decode(depuisBase64url(corps)));
    // Le même secret signe les tickets d'ouverture : iss et aud séparent les deux sens.
    if (v !== 1 || iss !== "pedagogue" || aud !== "edugest" || typeof sub !== "string" || !UUID.test(sub)) return null;
    if (typeof iat !== "number" || typeof exp !== "number") return null;
    if (exp <= maintenant || iat > maintenant + ECART_HORLOGE_S || exp - iat > DUREE_MAX_S) return null;
    if (!Array.isArray(seances) || !seances.length || seances.length > SEANCES_MAX) return null;
    const lues = seances.map(lireSeance);
    return lues.every((s) => s !== null) ? { compte: sub, seances: lues as SeanceDeclaree[] } : null;
  } catch {
    return null;
  }
}

export type EcoleDeclarations = EcoleTicket & { plan?: string | null; plan_expiry?: number | string | null };

// Un enseignant en poste, dans une école qui peut encore écrire. La base
// n'arrête pas la clé de service : l'abonnement se contrôle donc ici.
export function refusDeclaration(compte: CompteTicket | null, ecole: EcoleDeclarations | null, maintenant: number): string | null {
  const refus = refusTicket(compte, ecole);
  if (refus) return refus.error;
  if (compte!.role !== "enseignant") return "Seul un enseignant déclare ses leçons.";
  if ((ecole!.plan ?? "gratuit") !== "gratuit" && ecole!.plan_expiry != null
    && maintenant * 1000 > Number(ecole!.plan_expiry) + DELAI_EXPIRATION_MS) {
    return "L'établissement est en lecture seule.";
  }
  return null;
}

// Chaque séance doit être dans l'emploi du temps de CET enseignant, à cette
// date et à cette heure ; sinon elle est refusée, sans arrêter les autres.
export function rapprocher({ compte, emplois, seances, maintenant }: {
  compte: CompteEnseignant;
  emplois: LigneEmploi[];
  seances: SeanceDeclaree[];
  maintenant: number;
}): { lignes: LigneDeclaration[]; refusees: SeanceRefusee[] } {
  const miennes = seancesDuCompte(compte, emplois);
  const jourMs = 86_400_000;
  // La Guinée est à l'heure universelle.
  const aujourdhui = Math.floor((maintenant * 1000) / jourMs);
  const parSeance = new Map<string, LigneDeclaration>();
  const refusees: SeanceRefusee[] = [];

  seances.forEach((s, rang) => {
    const jour = Date.parse(`${s.date}T00:00:00Z`) / jourMs;
    if (!Number.isInteger(jour) || jour > aujourdhui || jour < aujourdhui - ANCIENNETE_MAX_JOURS) {
      refusees.push({ rang, raison: "date" });
      return;
    }
    const semaine = new Date(jour * jourMs).getUTCDay();
    const prevue = miennes.find((m) => m.jour === semaine && m.debut === s.heure && m.estLaClasse(s.classe));
    if (!prevue) {
      refusees.push({ rang, raison: "hors_emploi" });
      return;
    }
    const cle = `${s.date}|${prevue.classe}|${prevue.debut}`;
    const deja = parSeance.get(cle);
    // Deux fois la même séance dans un envoi : la dernière réponse compte.
    if (deja && Date.parse(deja.declare_le) >= Date.parse(s.le)) return;
    parSeance.set(cle, {
      enseignant: prevue.enseignant, classe: prevue.classe, matiere: prevue.matiere, date: s.date,
      heure_debut: prevue.debut, heure_fin: prevue.fin, heure_emploi: prevue.heureEcrite,
      titre: s.titre, etat: s.etat,
      rattrapee_le: s.etat === "rattrapee" ? s.rattrapeeLe ?? null : null,
      declare_le: s.le,
    });
  });
  return { lignes: [...parSeance.values()], refusees };
}
