// ════════════════════════════════════════════════════════════════════════
//  surveillance-synchro — ce qui ne va pas, et quand prévenir
// ════════════════════════════════════════════════════════════════════════
// Module SANS dépendance : index.ts lui passe la base, le réseau et l'envoi ;
// les tests Node (tests/surveillance-synchro.test.js) le chargent tel quel.

export type Slot = { nom: string; actif: boolean; statut: string; retard_mo: number };
export type Etat = {
  problemes: string[]; depuis: string | null; alertes: string[]; alerte_le: string | null; erreur_envoi: string | null;
};
export type Courriel = { sujet: string; texte: string };

// Alerte bien avant les 512 Mo où la base abandonne le slot (même seuil que
// .github/workflows/surveillance-synchro.yml).
export const SEUIL_MO = 100;
export const RAPPEL_MS = 12 * 3600_000;
const DOC = "https://github.com/bahmoustapha657-cmd/citadelle/blob/master/docs/surveillance-synchro.md";

const PROBLEMES: Record<string, { constat: string; faire: string }> = {
  service: {
    constat: "PowerSync ne répond plus aux appareils.",
    faire: "Forfait gratuit dépassé, service éteint ou panne : ouvrir le tableau de bord PowerSync (Plan Usage et état de l'instance). Les écoles continuent en synchronisation de secours.",
  },
  aucun_slot: {
    constat: "La base n'a plus de slot PowerSync : les appareils ne reçoivent plus les nouveautés.",
    faire: "Vérifier la connexion à la base dans PowerSync, puis redéployer les Sync Streams (règles inchangées).",
  },
  deconnecte: {
    constat: "PowerSync est déconnecté de la base : les appareils ne reçoivent plus les nouveautés.",
    faire: "À réparer vite, la base finit par abandonner PowerSync (en un peu plus d'une heure le 8 octobre) : tableau de bord PowerSync, Issues, puis Source Database Connection.",
  },
  slot_perdu: {
    constat: "La base est en train d'abandonner PowerSync, ou l'a déjà fait.",
    faire: "Réparer la connexion dans PowerSync, PUIS redéployer les Sync Streams (règles inchangées).",
  },
  retard: {
    constat: `PowerSync prend du retard sur la base (plus de ${SEUIL_MO} Mo).`,
    faire: "Tableau de bord PowerSync, Issues et Logs. À 512 Mo, la base abandonne PowerSync.",
  },
};

// Codes des problèmes en cours. `slots` : celui en service d'abord.
export function diagnostiquer({ repond, slots }: { repond: boolean; slots: Slot[] }): string[] {
  const codes = repond ? [] : ["service"];
  const slot = slots[0];
  if (!slot) codes.push("aucun_slot");
  else if (slot.statut === "lost" || slot.statut === "unreserved") codes.push("slot_perdu");
  else if (!slot.actif) codes.push("deconnecte");
  else if (Number(slot.retard_mo) > SEUIL_MO) codes.push("retard");
  return codes;
}

// Faut-il écrire ? Il faut DEUX contrôles de suite d'accord, pour une panne
// comme pour un retour : un redéploiement ou une micro-coupure n'alerte pas.
export function annonce(etat: Etat, vus: string[], maintenant: number): "alerte" | "rappel" | "retabli" | null {
  const confirmes = vus.filter((c) => etat.problemes.includes(c));
  if (confirmes.some((c) => !etat.alertes.includes(c))) return "alerte";
  if (!etat.alertes.length) return null;
  if (!vus.length) return etat.problemes.length ? null : "retabli";
  return confirmes.length && maintenant - Date.parse(etat.alerte_le || "") >= RAPPEL_MS ? "rappel" : null;
}

// Conakry est à l'heure UTC toute l'année.
const deux = (n: number) => String(n).padStart(2, "0");
export function heure(iso: string): string {
  const d = new Date(iso);
  return `${deux(d.getUTCDate())}/${deux(d.getUTCMonth() + 1)} à ${d.getUTCHours()} h ${deux(d.getUTCMinutes())}`;
}

export function courriel(type: "alerte" | "rappel" | "retabli", vus: string[], depuis: string | null): Courriel {
  if (type === "retabli") {
    return {
      sujet: "EduGest — synchro hors ligne rétablie",
      texte: "PowerSync répond et lit de nouveau la base. Rien à faire.",
    };
  }
  return {
    sujet: type === "alerte" ? "EduGest — synchro hors ligne en panne" : "EduGest — synchro hors ligne toujours en panne",
    texte: [
      ...vus.flatMap((c) => [PROBLEMES[c].constat, `Que faire : ${PROBLEMES[c].faire}`, ""]),
      ...(depuis ? [`Constaté depuis le ${heure(depuis)} (heure de Conakry).`] : []),
      "Tableau de bord : https://dashboard.powersync.com",
      `Marche à suivre : ${DOC}`,
    ].join("\n"),
  };
}

export const COURRIEL_ESSAI: Courriel = {
  sujet: "EduGest — essai de l'alerte synchro",
  texte: "Ceci est un essai : les alertes de la synchro hors ligne arrivent bien à cette adresse. Rien à faire.",
};

// Relu par le workflow GitHub, dont les journaux sont PUBLICS : pas d'adresse.
export const messageErreur = (e: unknown) =>
  String((e as Error)?.message || e).replace(/[^\s<>"']+@[^\s<>"']+/g, "[adresse]").slice(0, 200);

// Un contrôle complet. Un envoi raté n'est pas noté comme fait : le contrôle
// suivant recommence, et erreur_envoi le signale au second filet (GitHub).
export async function controler({ etat, repond, slots, envoyer, maintenant = Date.now() }: {
  etat: Etat; repond: boolean; slots: Slot[]; envoyer: (c: Courriel) => Promise<void>; maintenant?: number;
}): Promise<Etat & { dernier_controle: string }> {
  const iso = new Date(maintenant).toISOString();
  const vus = diagnostiquer({ repond, slots });
  const suite = {
    dernier_controle: iso,
    problemes: vus,
    depuis: vus.length ? etat.depuis || iso : null,
    alertes: etat.alertes,
    alerte_le: etat.alerte_le,
    erreur_envoi: null as string | null,
  };
  const type = annonce(etat, vus, maintenant);
  if (!type) return { ...suite, erreur_envoi: vus.length ? etat.erreur_envoi : null };
  try {
    await envoyer(courriel(type, vus, suite.depuis));
  } catch (e) {
    return { ...suite, erreur_envoi: messageErreur(e) };
  }
  return type === "retabli"
    ? { ...suite, alertes: [], alerte_le: null }
    : { ...suite, alertes: [...new Set([...etat.alertes, ...vus])], alerte_le: iso };
}

// Demande de synchro SANS jeton : un service en marche la refuse (401).
// Toute autre réponse, trois fois de suite : il ne sert plus personne.
export async function sonder(adresse: string, {
  appeler = fetch, attendre = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms)), essais = 3,
}: { appeler?: typeof fetch; attendre?: (ms: number) => Promise<void>; essais?: number } = {}): Promise<boolean> {
  for (let i = 1; i <= essais; i += 1) {
    try {
      const r = await appeler(`${adresse.replace(/\/+$/, "")}/sync/stream`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(15_000),
      });
      await r.body?.cancel();
      if (r.status === 401) return true;
    } catch { /* injoignable : nouvel essai */ }
    if (i < essais) await attendre(10_000);
  }
  return false;
}
