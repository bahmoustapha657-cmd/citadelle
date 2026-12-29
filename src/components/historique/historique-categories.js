// Historique des actions rangé par catégories (logique pure, testable sans
// React). Le journal mêle connexions, encaissements, suppressions, refus du
// serveur… : des milliers de lignes dans une école active. L'écran n'en
// montrait que les 100 dernières, toutes catégories confondues, et le reste
// était inaccessible (« +N entrées supplémentaires… ») : une suppression ou un
// encaissement d'il y a deux semaines ne se retrouvait plus.

// Libellés traduits : historiqueActions.categories.<id>
export const CATEGORIES = [
  { id: "encaissements", icone: "💰" },
  { id: "annulations", icone: "↩️" },
  { id: "dispenses", icone: "🎓" },
  { id: "suppressions", icone: "🗑" },
  { id: "eleves", icone: "👨‍🎓" },
  { id: "notes", icone: "⚖️" },
  { id: "discipline", icone: "🟣" },
  { id: "salaires", icone: "📋" },
  { id: "comptes", icone: "👤" },
  { id: "connexions", icone: "🔑" },
  { id: "refus", icone: "⛔" },
  { id: "autres", icone: "📝" },
];

export const ICONES = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.icone]));

export const normaliser = (v) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Les libellés du journal sont écrits en français par l'application (logAction,
// trace des suppressions, refus du serveur, paiement en ligne) : on les range
// d'après leurs mots, sans accents ni casse. L'ORDRE compte :
// « Encaissement refusé par le serveur » est un refus, pas un encaissement ;
// « Demande de dispense refusée » est une dispense, pas un refus du serveur ;
// « Élève rattaché compte parent » relève des comptes, pas des élèves.
// « refus » = toute ligne qui porte un `refus` (refus-ecriture.js) : saisies
// refusées par le serveur ET issue des notes/absences renvoyées.
const REGLES = [
  ["refus", (a, h) => (!!h.refus && typeof h.refus === "object") || /refusee? par le serveur/.test(a)],
  ["suppressions", (a, h) => !!h.suppression || /^suppression\b/.test(a) || /retire par l'enseignant/.test(a)],
  ["dispenses", (a) => /dispense/.test(a)],
  ["annulations", (a) => /rembourse|erreur de saisie|frais annexe retire/.test(a)],
  ["encaissements", (a) => /encaiss|paiement en ligne|mensualite/.test(a)],
  ["salaires", (a) => /salaire|semaine|enseignant (cree|modifie) \(compta\)/.test(a)],
  ["connexions", (a) => a.trim() === "connexion"],
  ["comptes", (a) => /compte|mot de passe|espace enseignant/.test(a)],
  // Renvois et absences annoncées par les parents (écrits par la base).
  ["discipline", (a) => /^renvoi temporaire|absence annoncee/.test(a)],
  // Notes d'une classe ajustées, élèves repêchés, ajustement annulé (écrits par la base).
  ["notes", (a) => /^notes d'une classe ajustees|^eleves repeches|^ajustement de notes/.test(a)],
  ["eleves", (a) => /eleve|inscri|depart|reintegration|passage|promotion|clotur|archive|dgecs|doublon|photo/.test(a)],
];

export function categorieDe(h = {}) {
  const a = normaliser(h.action);
  for (const [id, regle] of REGLES) if (regle(a, h)) return id;
  return "autres";
}

// Date de l'action en millisecondes. Normalement Date.now() à la saisie ; les
// lignes plus anciennes peuvent porter une chaîne (nombre ou date ISO).
export function horodatage(h = {}) {
  const d = h.date;
  if (typeof d === "number" && Number.isFinite(d)) return d;
  if (typeof d === "string" && d.trim()) {
    const n = Number(d);
    if (Number.isFinite(n)) return n;
    const p = Date.parse(d);
    if (Number.isFinite(p)) return p;
  }
  if (d && typeof d === "object" && Number.isFinite(d.seconds)) return d.seconds * 1000;
  return 0;
}

const deuxChiffres = (n) => String(n).padStart(2, "0");
// Jour LOCAL « AAAA-MM-JJ » : le même format que <input type="date">.
export function jourLocal(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  return `${d.getFullYear()}-${deuxChiffres(d.getMonth() + 1)}-${deuxChiffres(d.getDate())}`;
}

// Une fois pour toutes (et non à chaque frappe dans la recherche) : catégorie,
// date et texte cherchable de chaque ligne, les plus récentes d'abord.
export function preparerHistorique(entrees = []) {
  return entrees
    .map((h) => {
      const ts = horodatage(h);
      return {
        h, ts,
        categorie: categorieDe(h),
        jour: jourLocal(ts),
        auteur: String(h.auteur || "").trim(),
        texte: normaliser([h.action, h.details, h.auteur].join(" | ")),
      };
    })
    .sort((a, b) => b.ts - a.ts);
}

// Recherche sans accents ni casse, et sans espaces pour un montant ou un
// numéro tapé « 150 000 » ou « 150000 ».
function correspond(ligne, q) {
  if (!q) return true;
  return ligne.texte.includes(q) || ligne.texte.replace(/\s+/g, "").includes(q.replace(/\s+/g, ""));
}

// `du` / `au` : jours « AAAA-MM-JJ » inclus (vides = sans borne). Une ligne
// sans date ne passe qu'en l'absence de période.
export function filtrerHistorique(lignes = [], { categorie = "tout", recherche = "", auteur = "", du = "", au = "" } = {}) {
  const q = normaliser(recherche).trim();
  return lignes.filter((l) => (categorie === "tout" || l.categorie === categorie)
    && (!auteur || l.auteur === auteur)
    && (!du || (l.jour && l.jour >= du))
    && (!au || (l.jour && l.jour <= au))
    && correspond(l, q));
}

export function compterParCategorie(lignes = []) {
  const n = { tout: lignes.length };
  for (const c of CATEGORIES) n[c.id] = 0;
  for (const l of lignes) n[l.categorie] += 1;
  return n;
}

// Personnes qui ont agi, les plus actives d'abord.
export function auteursDe(lignes = []) {
  const n = new Map();
  for (const l of lignes) if (l.auteur) n.set(l.auteur, (n.get(l.auteur) || 0) + 1);
  return [...n].map(([nom, total]) => ({ nom, total }))
    .sort((a, b) => b.total - a.total || a.nom.localeCompare(b.nom, "fr"));
}

// Valeur d'un champ du détail (document supprimé, donnée refusée), lisible à
// l'écran comme sur papier : objets imbriqués → JSON court.
export function valeurLisible(valeur) {
  if (valeur === null || valeur === undefined || valeur === "") return "—";
  if (typeof valeur === "object") {
    const json = JSON.stringify(valeur);
    return json.length > 220 ? json.slice(0, 220) + "…" : json;
  }
  return String(valeur);
}

// Ce qu'une ligne a à déplier : le document supprimé, ou la donnée refusée
// et son motif. null pour une ligne sans détail — dont les lignes de renvoi
// (« Note renvoyée et enregistrée », a-renvoyer.js), qui portent un `refus`
// sans motif ni donnée : tout est déjà dans leurs détails.
export function detailDe(h = {}) {
  if (h.suppression) {
    return {
      genre: "suppression", collection: h.suppression.collection || "?", id: h.suppression.docId || "?",
      donnees: h.suppression.donnees || {},
    };
  }
  if (h.refus && typeof h.refus === "object" && (h.refus.motif || h.refus.donnees)) {
    return { genre: "refus", table: h.refus.table || "?", motif: h.refus.motif || "", donnees: h.refus.donnees || {} };
  }
  return null;
}

// Les lignes à imprimer parmi toutes : celles cochées (`ids`), dans l'ordre
// du journal (les plus récentes d'abord), quels que soient les filtres
// affichés au moment de l'impression.
export function lignesCochees(lignes = [], ids = new Set()) {
  return lignes.filter((l) => ids.has(l.h._id));
}

// Lignes déjà triées → blocs par jour, dans le même ordre.
export function grouperParJour(lignes = []) {
  const blocs = [];
  for (const l of lignes) {
    const dernier = blocs[blocs.length - 1];
    if (dernier && dernier.jour === l.jour) dernier.lignes.push(l);
    else blocs.push({ jour: l.jour, lignes: [l] });
  }
  return blocs;
}
