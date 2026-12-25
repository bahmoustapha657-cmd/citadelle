// ══════════════════════════════════════════════════════════════
//  Bulletin de paie annuel REMPLI — données
// ══════════════════════════════════════════════════════════════
// Le même feuillet que le registre à la main (bulletins-paie-annuels.js), mais
// rempli par les salaires de l'année. Seuls les mois marqués « Payé » le sont :
// le bulletin atteste de l'argent remis, pas de l'état de salaire. L'intéressé
// a signé chaque acte de paiement ; son n° remplace la signature du mois.
//
// Rien n'est stocké en plus : le feuillet se recalcule à chaque impression, et
// une correction (paiement annulé puis refait) s'y retrouve d'elle-même.
import { TOUS_MOIS_LONGS } from "../constants.js";
import {
  complementsDe, ecartPaiement, estPayee, fichesDuPaiement, isForfaitSalary, normalizeSalaryName,
  numeroActeSalaire, preparerPaiement,
} from "../salary-utils.js";

const nombre = (v) => Number(v) || 0;
const typeDe = (s) => (s.section === "Personnel" ? "personnel" : isForfaitSalary(s) ? "forfait" : "heures");
const cleDe = (s) => `${typeDe(s)}|${normalizeSalaryName(s.nom || "")}`;

const SOMMES = ["prevues", "cinquieme", "nonFaites", "faites", "brut", "bon", "retenue", "revision", "net", "ecart"];
const ligneVide = () => ({ ...Object.fromEntries(SOMMES.map((c) => [c, 0])), dates: [], actes: [], complements: 0, partage: false });

// Un mois payé. `fiches` : celles de la personne pour CE feuillet (une seule,
// sauf ancien doublon). `ecart` : remis − net ; une paie à deux fonctions se
// règle en une fois, son écart vaut pour l'ensemble (`partage`).
function ligneDuMois(fiches, salaires) {
  const vus = new Set();
  return fiches.reduce((l, fiche) => {
    const salaire = preparerPaiement(fichesDuPaiement(fiche, salaires));
    const part = salaire.parts.find((p) => p.fiche === fiche);
    l.prevues += nombre(part.heures?.prevues);
    l.cinquieme += nombre(part.heures?.cinquieme);
    l.nonFaites += nombre(part.heures?.nonFaites);
    l.faites += nombre(part.heures?.faites);
    l.brut += part.brut;
    l.bon += nombre(fiche.bon);
    l.retenue += part.retenue;
    l.revision += part.revision;
    l.net += part.net;
    const p = salaire.paiement;
    if (vus.has(p.id)) return l;
    vus.add(p.id);
    l.dates.push(p.date, ...complementsDe(p).map((c) => c.date));
    l.actes.push(numeroActeSalaire(salaire));
    l.complements += complementsDe(p).length;
    l.ecart += ecartPaiement(salaire.attendu, p.montantRemis);
    l.partage ||= salaire.parts.some((x) => cleDe(x.fiche) !== cleDe(fiche));
    return l;
  }, ligneVide());
}

// Total de l'année : la somme des colonnes imprimées.
export const totalAnnuel = (paies = {}) => Object.values(paies).reduce((t, l) => {
  SOMMES.forEach((c) => { t[c] += l[c]; });
  t.partage ||= l.partage && l.ecart !== 0;
  return t;
}, ligneVide());

// Personne payée dans l'année dont la fiche n'existe plus (enseignant parti et
// supprimé, nom corrigé) : feuillet fait de ce que porte sa dernière paie.
function feuilletSansFiche(cle, s) {
  const type = typeDe(s);
  return {
    id: `paie-${cle}`,
    cle: normalizeSalaryName(s.nom || ""),
    type,
    nom: String(s.nom || "").trim(),
    sections: [type === "personnel" ? "personnel" : type === "forfait" ? "primaire" : "college"],
    matiere: s.matiere || "", grade: "", statut: "", telephone: "",
    classes: [], vhHebdo: nombre(s.vhHebdo), vhMois: 0,
    taux: s.primesVariables ? 0 : nombre(s.primeHoraire), tauxParClasse: [], tauxMoyen: 0, montantMois: 0,
    classe: type === "forfait" ? s.niveau || "" : "",
    poste: s.poste || "", categorie: s.categorie || "",
    salaireMois: nombre(s.montantForfait),
  };
}

const RANG = { heures: 0, primaire: 1, prescolaire: 2, personnel: 3 };
const rang = (f) => (f.type === "forfait" ? RANG[f.sections[0]] ?? RANG.primaire : RANG[f.type]);

// `feuillets` : fichesBulletinsPaie({ …, avecPartis: true }). Rend un feuillet par personne ayant au moins UN mois payé, partis
// compris, avec `paies` { mois: ligne } et `enAttente` [mois] (fiche de paie
// existante, pas encore payée).
export function fichesBulletinsRemplis(feuillets = [], salaires = []) {
  const suivi = new Map();
  for (const s of salaires) {
    const mois = String(s.mois || "").trim();
    if (!mois || !normalizeSalaryName(s.nom || "")) continue;
    const cle = cleDe(s);
    if (!suivi.has(cle)) suivi.set(cle, { payees: new Map(), enAttente: new Set(), derniere: s });
    const p = suivi.get(cle);
    if (!estPayee(s)) { p.enAttente.add(mois); continue; }
    p.payees.set(mois, [...(p.payees.get(mois) || []), s]);
    if (TOUS_MOIS_LONGS.indexOf(mois) >= TOUS_MOIS_LONGS.indexOf(p.derniere.mois) || !estPayee(p.derniere)) p.derniere = s;
  }
  const connus = new Set(feuillets.map((f) => `${f.type}|${f.cle}`));
  const sansFiche = [...suivi].filter(([cle]) => !connus.has(cle)).map(([cle, p]) => feuilletSansFiche(cle, p.derniere));

  return [...feuillets, ...sansFiche]
    .flatMap((f) => {
      const p = suivi.get(`${f.type}|${f.cle}`);
      if (!p?.payees.size) return [];
      return [{
        ...f,
        paies: Object.fromEntries([...p.payees].map(([mois, fiches]) => [mois, ligneDuMois(fiches, salaires)])),
        enAttente: [...p.enAttente].filter((m) => !p.payees.has(m)),
      }];
    })
    .sort((a, b) => rang(a) - rang(b) || a.nom.localeCompare(b.nom, "fr", { sensitivity: "base" }))
    .map((f, i) => ({ ...f, numero: i + 1 }));
}

// Mois à imprimer : ceux de l'année de l'école, plus tout mois payé en dehors
// (calendrier modifié depuis) — un salaire payé ne disparaît jamais du total.
export function moisDuBulletin(mois = [], fiches = []) {
  const payes = new Set(fiches.flatMap((f) => Object.keys(f.paies || {})));
  const enPlus = [...payes].filter((m) => !mois.includes(m));
  if (!enPlus.length) return mois;
  return [...mois, ...enPlus].sort((a, b) => TOUS_MOIS_LONGS.indexOf(a) - TOUS_MOIS_LONGS.indexOf(b));
}
