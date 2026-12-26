// ── Emploi du temps proposé par le titulaire (logique pure) ────────────────
// Maternelle et primaire : le titulaire prépare l'emploi du temps de sa classe
// dans son portail et l'envoie ; le directeur valide, corrige ou renvoie avec
// un motif (table emplois_propositions, migration 20261226134916). Avant la
// validation, l'emploi du temps officiel ne change pour personne. Le collège
// et le lycée en sont exclus : la paie y dépend de l'emploi du temps.
//
// Les heures des INTERVENANTS (anglais, EPS, arabe…) sont placées par le
// directeur : le titulaire les voit bloquées et remplit le reste.
import { JOURS_SEMAINE } from "./constants.js";
import { enHeure, enMinutes, niveauRank } from "./components/ecole/edt/edt-utils.js";
import {
  ficheDuTitulaire, memeEnseignant, nomEnseignant, sectionATitulaire, titulaireDeClasse,
} from "./components/ecole/edt/edt-titulaire.js";
import { matieresEnseignees } from "./matiere-nature.js";

const cle = (v) => String(v || "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");
const hm = (v) => String(v || "").slice(0, 5);

// Ligne de la table → objet de l'application.
export const propositionDeLigne = (r = {}) => ({
  _id: r.id, section: r.section, classe: r.classe || "", annee: r.annee || "",
  compteId: r.compte_id || "", auteurNom: r.auteur_nom || "",
  creneaux: Array.isArray(r.creneaux) ? r.creneaux : [],
  message: r.message || "", version: Number(r.version) || 1, statut: r.statut || "envoyee",
  corrigee: Boolean(r.corrigee), motif: r.motif || "", decidePar: r.decide_par || "",
  decideLe: r.decide_le || "", envoyeLe: r.updated_at || r.created_at || "", creeLe: r.created_at || "",
});

// ── Qui tient la classe ────────────────────────────────────────────────────
// Le compte connecté est-il le titulaire de `classe` ? Même règle que
// edt_comptes_titulaires en base, qui a le dernier mot : la fiche désignée sur
// la classe ; sinon toute fiche dont c'est la « Classe titulaire » ; sinon
// l'« Enseignant principal » saisi en texte. Un compte sans fiche se
// reconnaît à son nom.
export function tientLaClasse(compte = {}, classe = "", ens = [], classes = []) {
  const cible = cle(classe);
  if (!cible) return false;
  const noms = [compte.enseignantNom, compte.nom].filter(Boolean);
  const saFiche = compte.enseignantId ? ens.find((e) => e._id === compte.enseignantId) : null;
  const estLui = (fiche) => (saFiche ? fiche._id === saFiche._id : noms.some((n) => memeEnseignant(n, nomEnseignant(fiche))));
  const ligne = classes.find((c) => cle(c.nom) === cible);
  if (ligne?.enseignantId && ens.some((e) => e._id === ligne.enseignantId)) {
    return estLui(ficheDuTitulaire(classe, ens, classes));
  }
  const fiches = ens.filter((e) => cle(e.classeTitle) === cible);
  if (fiches.length) return fiches.some(estLui);
  return !!ligne?.enseignant && noms.some((n) => memeEnseignant(n, ligne.enseignant));
}

// ── Créneaux ───────────────────────────────────────────────────────────────
// Un créneau tel qu'il s'enregistre dans une proposition : ni identifiant, ni
// enseignant, heures sur 5 caractères.
export const creneauSimple = (c = {}) => ({
  jour: c.jour || "", heureDebut: hm(c.heureDebut), heureFin: hm(c.heureFin),
  type: c.type || "cours", matiere: String(c.matiere || "").trim(), salle: String(c.salle || "").trim(),
});

const rangJour = (j) => JOURS_SEMAINE.indexOf(j);
export const trierCreneaux = (creneaux = []) => [...creneaux].sort((a, b) =>
  rangJour(a.jour) - rangJour(b.jour) || hm(a.heureDebut).localeCompare(hm(b.heureDebut)));

// Au-delà de trois matières dans la classe, ce n'est pas un intervenant mais
// un ancien titulaire dont le nom est resté sur les créneaux.
export const MATIERES_MAX_INTERVENANT = 3;

// Créneaux officiels de la classe : `bloques` (heures d'un intervenant, que la
// proposition ne touche pas) et `remplacables` (le titulaire, un créneau sans
// enseignant, une récréation, un ancien titulaire).
export function separerCreneaux(emploisClasse = [], titulaire = "", ens = []) {
  const parNom = new Map();
  for (const c of emploisClasse) {
    if (c.type === "recreation" || !c.enseignant || memeEnseignant(c.enseignant, titulaire)) continue;
    const k = cle(c.enseignant);
    if (!parNom.has(k)) parNom.set(k, new Set());
    parNom.get(k).add(cle(c.matiere));
  }
  // Sans liste d'enseignants (pas encore chargée), personne n'est « parti ».
  const encoreLa = (nom) => !ens.length || ens.some((e) => memeEnseignant(nomEnseignant(e), nom));
  const bloque = (c) => {
    const matieres = c.type === "recreation" ? null : parNom.get(cle(c.enseignant));
    return !!matieres && matieres.size <= MATIERES_MAX_INTERVENANT && encoreLa(c.enseignant);
  };
  return { bloques: trierCreneaux(emploisClasse.filter(bloque)), remplacables: emploisClasse.filter((c) => !bloque(c)) };
}

const seCroisent = (a, b) => a.jour === b.jour && hm(a.heureDebut) < hm(b.heureFin) && hm(b.heureDebut) < hm(a.heureFin);

// Premier créneau de la liste qui croise `creneau` (l'indice `sauf` exclu).
export const croise = (creneau, liste = [], sauf = -1) => liste.find((c, i) => i !== sauf && seCroisent(creneau, c)) || null;

// Erreur de saisie d'un créneau (clé edtProposition.erreurs.<cle>), ou null.
export function erreurCreneau(creneau, { creneaux = [], bloques = [], indice = -1 } = {}) {
  const debut = enMinutes(creneau.heureDebut);
  const fin = enMinutes(creneau.heureFin);
  if (debut == null || fin == null || fin <= debut) return { cle: "horaire" };
  if (!String(creneau.matiere || "").trim()) return { cle: "matiere" };
  const intervenant = croise(creneau, bloques);
  if (intervenant) return { cle: "intervenant", avec: intervenant };
  const autre = croise(creneau, creneaux, indice);
  return autre ? { cle: "croise", avec: autre } : null;
}

// Créneaux de la proposition qui ne passent pas (chevauchement entre eux ou
// avec une heure bloquée, placée depuis par le directeur).
export const creneauxEnConflit = (creneaux = [], bloques = []) =>
  creneaux.filter((c, i) => erreurCreneau(c, { creneaux, bloques, indice: i }));

// Reprise d'un emploi du temps existant (le sien, ou celui d'une autre
// classe) : sans les heures d'intervenants, et sans ce qui tomberait sur une
// heure déjà bloquée dans la classe.
export function repriseCreneaux(remplacables = [], bloques = []) {
  const repris = [];
  for (const c of trierCreneaux(remplacables.map(creneauSimple))) {
    if (!rangJourValide(c.jour) || erreurCreneau(c, { creneaux: repris, bloques })) continue;
    repris.push(c);
  }
  return repris;
}
const rangJourValide = (j) => rangJour(j) >= 0;

// Première heure libre d'un jour : on suit la journée depuis `debutJournee`
// et l'on s'arrête au premier trou. La durée proposée s'arrête au créneau
// suivant.
export function prochainCreneau(creneaux = [], bloques = [], jour = "", { debutJournee = "08:00", duree = 60 } = {}) {
  const duJour = trierCreneaux([...creneaux, ...bloques].filter((c) => c.jour === jour));
  let debut = enMinutes(debutJournee) ?? 480;
  let limite = null;
  for (const c of duJour) {
    const d = enMinutes(c.heureDebut);
    const f = enMinutes(c.heureFin);
    if (d == null || f == null || f <= debut) continue;
    if (d > debut) { limite = d; break; }
    debut = f;
  }
  const fin = Math.min(debut + duree, limite ?? Infinity, 23 * 60 + 59);
  return { heureDebut: enHeure(debut), heureFin: enHeure(fin) };
}

// Heure de début de journée de la section : la plus tôt tenue par un titulaire.
// Les heures des intervenants, souvent placées avant tout le reste, ne
// retardent pas la journée ; elles peuvent seulement l'avancer.
export function debutDeJournee(emplois = [], ens = [], classes = [], defaut = "08:00") {
  const premiere = (liste) => liste.map((c) => hm(c.heureDebut)).filter((h) => /^\d{2}:\d{2}$/.test(h)).sort()[0];
  const parClasse = new Map();
  for (const c of emplois) parClasse.set(cle(c.classe), [...(parClasse.get(cle(c.classe)) || []), c]);
  const desTitulaires = [...parClasse.values()]
    .flatMap((liste) => separerCreneaux(liste, titulaireDeClasse(liste[0].classe, ens, classes), ens).remplacables);
  const debut = premiere(desTitulaires) || defaut;
  const toutes = premiere(emplois) || debut;
  return toutes < debut ? toutes : debut;
}

// Recopie un jour sur d'autres : leurs créneaux du titulaire sont remplacés ;
// ce qui tomberait sur une heure d'intervenant n'est pas recopié.
export function copierJour(creneaux = [], bloques = [], source = "", cibles = []) {
  const vers = cibles.filter((j) => j !== source);
  const gardes = creneaux.filter((c) => !vers.includes(c.jour));
  const modele = creneaux.filter((c) => c.jour === source);
  const copies = vers.flatMap((jour) => modele.map((c) => ({ ...c, jour })).filter((c) => !croise(c, bloques)));
  return trierCreneaux([...gardes, ...copies]);
}

// Heures par matière de la semaine, titulaire et intervenants réunis, la plus
// présente d'abord ; `absentes` : matières enseignées dans la classe sans
// aucune heure. Le maître et le directeur voient d'un coup d'œil un oubli.
export function bilanSemaine(creneaux = [], bloques = [], matieres = []) {
  const minutes = new Map();
  for (const c of [...creneaux, ...bloques]) {
    if (c.type === "recreation") continue;
    const duree = (enMinutes(c.heureFin) ?? 0) - (enMinutes(c.heureDebut) ?? 0);
    const nom = String(c.matiere || "").trim();
    if (!nom || !(duree > 0)) continue;
    const k = cle(nom);
    minutes.set(k, { nom: minutes.get(k)?.nom || nom, minutes: (minutes.get(k)?.minutes || 0) + duree });
  }
  const parMatiere = [...minutes.values()].sort((a, b) => b.minutes - a.minutes || a.nom.localeCompare(b.nom));
  return {
    parMatiere,
    total: parMatiere.reduce((s, m) => s + m.minutes, 0),
    absentes: matieres.filter((m) => !minutes.has(cle(m))),
  };
}

export const dureeLisible = (minutes = 0) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
};

// Matières à placer dans une classe : ce qu'on ENSEIGNE (rubriques comprises,
// épreuves exclues).
export const matieresDeLaClasse = (matieres = [], classe = "") => [...new Set(matieresEnseignees(matieres)
  .filter((m) => !m.classes?.length || m.classes.some((c) => cle(c) === cle(classe)))
  .map((m) => String(m.nom || "").trim()).filter(Boolean))];

// Classes que le compte tient, avec de quoi préparer leur emploi du temps.
// Vide au collège et au lycée.
export function classesAPreparer({ compte = {}, section = "", classes = [], ens = [], emplois = [], matieres = [] } = {}) {
  if (!sectionATitulaire(section)) return [];
  const officiels = (nom) => emplois.filter((e) => cle(e.classe) === cle(nom));
  const debutJournee = debutDeJournee(emplois, ens, classes);
  return classes.filter((c) => tientLaClasse(compte, c.nom, ens, classes)).map(({ nom }) => {
    const titulaire = titulaireDeClasse(nom, ens, classes) || compte.enseignantNom || compte.nom || "";
    const { bloques, remplacables } = separerCreneaux(officiels(nom), titulaire, ens);
    // Emplois du temps à recopier : ceux des autres classes, le même niveau
    // d'abord, puis les plus proches.
    const rang = niveauRank(nom);
    const modeles = classes.filter((c) => cle(c.nom) !== cle(nom)).map((c) => ({
      classe: c.nom,
      creneaux: separerCreneaux(officiels(c.nom), titulaireDeClasse(c.nom, ens, classes), ens).remplacables.map(creneauSimple),
    })).filter((m) => m.creneaux.filter((c) => c.type !== "recreation").length >= 3)
      .sort((a, b) => Math.abs(niveauRank(a.classe) - rang) - Math.abs(niveauRank(b.classe) - rang) || a.classe.localeCompare(b.classe));
    return {
      classe: nom, titulaire, bloques, actuels: remplacables.map(creneauSimple), modeles,
      matieres: matieresDeLaClasse(matieres, nom), debutJournee,
    };
  });
}

// ── États ──────────────────────────────────────────────────────────────────
// Dernière proposition d'une classe qui compte encore : celle en attente,
// sinon la plus récente décidée. Une proposition reprise par son auteur ne
// compte pas, ni celle d'une autre année.
export function propositionCourante(propositions = [], classe = "", annee = "") {
  const siennes = propositions.filter((p) => cle(p.classe) === cle(classe) && p.statut !== "retiree"
    && (p.statut === "envoyee" || !annee || !p.annee || p.annee === annee));
  return siennes.find((p) => p.statut === "envoyee")
    || [...siennes].sort((a, b) => String(b.creeLe).localeCompare(String(a.creeLe)))[0] || null;
}

// État de chaque classe pour le directeur, ce qui l'attend en tête :
//  a_valider · renvoye (chez le maître) · vide · en_place (saisi par
//  l'école) · valide. `peutProposer` : le titulaire a un compte (null tant
//  qu'on ne le sait pas).
const ORDRE_ETATS = ["a_valider", "vide", "renvoye", "en_place", "valide"];
export function etatsDesClasses({ classes = [], ens = [], emplois = [], propositions = [], avecCompte = null, annee = "" } = {}) {
  const comptes = avecCompte ? new Set(avecCompte.map(cle)) : null;
  return classes.map(({ nom }) => {
    const p = propositionCourante(propositions, nom, annee);
    const aDesCours = emplois.some((e) => cle(e.classe) === cle(nom) && e.type !== "recreation");
    const etat = p?.statut === "envoyee" ? "a_valider"
      : p?.statut === "renvoyee" ? "renvoye"
        : p?.statut === "validee" && aDesCours ? "valide"
          : aDesCours ? "en_place" : "vide";
    return {
      classe: nom, etat, proposition: p, titulaire: titulaireDeClasse(nom, ens, classes),
      peutProposer: comptes ? comptes.has(cle(nom)) : null,
    };
  }).sort((a, b) => ORDRE_ETATS.indexOf(a.etat) - ORDRE_ETATS.indexOf(b.etat) || niveauRank(a.classe) - niveauRank(b.classe)
    || a.classe.localeCompare(b.classe));
}

export const memesCreneaux = (a = [], b = []) =>
  JSON.stringify(trierCreneaux(a.map(creneauSimple))) === JSON.stringify(trierCreneaux(b.map(creneauSimple)));

// Un intervenant pris au même moment dans une AUTRE classe : le directeur le
// voit avant de valider (il a pu le placer deux fois).
export function intervenantsPrisAilleurs(bloques = [], emplois = [], classe = "") {
  return bloques.flatMap((b) => emplois
    .filter((e) => cle(e.classe) !== cle(classe) && memeEnseignant(e.enseignant, b.enseignant) && seCroisent(b, e))
    .map((e) => ({ enseignant: b.enseignant, jour: b.jour, heureDebut: hm(b.heureDebut), classe: e.classe })));
}

// ── Brouillon, gardé sur l'appareil ────────────────────────────────────────
// Préparé sans réseau, envoyé quand il y en a. Par compte et par classe.
const PREFIXE_BROUILLON = "LC_edtBrouillon_";
const stockageLocal = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export const cleBrouillonEdt = (uid, classe) => `${PREFIXE_BROUILLON}${uid || "?"}_${cle(classe)}`;

export function lireBrouillonEdt(uid, classe, { stockage = stockageLocal() } = {}) {
  try {
    const garde = JSON.parse(stockage?.getItem(cleBrouillonEdt(uid, classe)) || "null");
    return Array.isArray(garde?.creneaux) ? { creneaux: garde.creneaux.map(creneauSimple), message: String(garde.message || "") } : null;
  } catch { return null; }
}

// false : l'appareil n'a pas pu garder (stockage plein ou refusé).
export function garderBrouillonEdt(uid, classe, brouillon, { stockage = stockageLocal() } = {}) {
  try {
    if (!stockage) return false;
    if (brouillon) stockage.setItem(cleBrouillonEdt(uid, classe), JSON.stringify(brouillon));
    else stockage.removeItem(cleBrouillonEdt(uid, classe));
    return true;
  } catch { return false; }
}

// ── Modifier un créneau sans tout refaire ──────────────────────────────────
// Remplace le créneau `indice` ; ceux du titulaire qui suivent et que le
// nouveau recouvre glissent après lui, en sautant les heures d'intervenants.
// Rend { creneaux } ou { erreur } (cf. erreurCreneau).
export function modifierCreneau(creneaux = [], bloques = [], indice = -1, nouveau = {}) {
  const propre = creneauSimple(nouveau);
  const autres = creneaux.filter((_, i) => i !== indice);
  const avant = autres.filter((c) => c.jour !== propre.jour || hm(c.heureDebut) < propre.heureDebut);
  const apres = trierCreneaux(autres.filter((c) => !avant.includes(c)));
  const erreur = erreurCreneau(propre, { creneaux: avant, bloques });
  if (erreur) return { erreur };
  const places = [...avant, propre];
  for (const c of apres) {
    const duree = enMinutes(c.heureFin) - enMinutes(c.heureDebut);
    let debut = enMinutes(c.heureDebut);
    for (;;) {
      const essai = { ...c, heureDebut: enHeure(debut), heureFin: enHeure(debut + duree) };
      const obstacle = croise(essai, places) || croise(essai, bloques);
      if (!obstacle) { places.push(essai); break; }
      debut = enMinutes(obstacle.heureFin);
      if (debut + duree >= 24 * 60) return { erreur: { cle: "journee" } };
    }
  }
  return { creneaux: trierCreneaux(places) };
}
