// Matières et emplois du temps modèles du primaire (src/programme-primaire.js).
import assert from "node:assert/strict";
import test from "node:test";
import {
  MATIERES_PROGRAMME, NIVEAUX_PRIMAIRE, ORGANISATIONS, comparerAuPlan, completerMatieres, modelePourClasse, niveauPrimaire, nomDansLEcole, semaineModele,
} from "../src/programme-primaire.js";
import { poserModele } from "../src/components/ecole/edt/edt-modele.js";
import { creneauxEnConflit, matieresDeLaClasse } from "../src/propositions-edt.js";

const minutes = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
const duree = (c) => minutes(c.heureFin) - minutes(c.heureDebut);
const somme = (liste) => liste.reduce((s, c) => s + duree(c), 0);
const classes = (...noms) => noms.map((nom) => ({ nom }));
const TOUTES = classes("1ère Année A", "2ème Année A", "3ème Année A", "4ème Année A", "5ème Année A", "6ème Année A");
const TOTAUX = { matin: 1800, matin_soir: 1800, soir: 1080 };

test("niveau d'une classe d'après son nom", () => {
  const attendus = {
    "1ère Année A": "CP1", "2ème Année": "CP2", "3eme B": "CE1", "CE 2 A": "CE2", "CM1-2": "CM1", "6e": "CM2", "Première année": "CP1", CP: "CP1",
    "Les Lions": "", CE: "", "10ème Année": "", "": "",
  };
  for (const [nom, niveau] of Object.entries(attendus)) assert.equal(niveauPrimaire(nom), niveau, nom);
});

for (const { cle, jours } of ORGANISATIONS) {
  for (const niveau of NIVEAUX_PRIMAIRE) {
    test(`${niveau}, ${cle} : total, journées sans trou ni chevauchement, matières du niveau`, () => {
      const semaine = semaineModele(niveau, cle);
      assert.equal(somme(semaine), TOTAUX[cle]);
      assert.deepEqual([...new Set(semaine.map((c) => c.jour))], jours);
      assert.deepEqual(creneauxEnConflit(semaine), []);
      for (const jour of jours) {
        const duJour = semaine.filter((c) => c.jour === jour);
        const trous = duJour.slice(1).filter((c, i) => c.heureDebut !== duJour[i].heureFin).map((c) => c.heureDebut);
        assert.deepEqual(trous, cle === "matin_soir" && jour !== "Samedi" ? ["15:00"] : [], jour);
        assert.equal(duJour.filter((c) => c.type === "recreation").length, 1);
      }
      const connues = new Set(MATIERES_PROGRAMME.filter((m) => m.nature !== "epreuve" && m.niveaux.includes(niveau)).map((m) => m.nom));
      for (const c of semaine) if (c.type !== "recreation") assert.ok(connues.has(c.matiere), `${c.matiere} en ${niveau}`);
    });
  }
}

test("matin, matin et soir : le plan d'études, à 15 minutes près", () => {
  for (const organisation of ["matin", "matin_soir"]) {
    for (const niveau of NIVEAUX_PRIMAIRE) {
      for (const { matiere, officiel, modele } of comparerAuPlan(niveau, organisation)) {
        assert.ok(Math.abs(officiel - modele) <= 15, `${niveau} ${organisation} ${matiere} : ${modele} / ${officiel}`);
      }
    }
  }
});

test("soir : aucune matière ne dépasse le plan, la lecture et le calcul restent", () => {
  for (const niveau of NIVEAUX_PRIMAIRE) {
    const plan = comparerAuPlan(niveau, "soir");
    for (const { matiere, officiel, modele } of plan) assert.ok(modele <= officiel, `${niveau} ${matiere}`);
    for (const nom of ["Lecture", "Mathématiques"]) assert.ok(plan.find((p) => p.matiere === nom).modele >= 90, `${niveau} ${nom}`);
  }
});

test("matin : un seul professeur d'anglais et une seule cour suffisent à l'école", () => {
  for (const nom of ["Anglais", "Éducation physique et sportive"]) {
    const moments = NIVEAUX_PRIMAIRE.flatMap((n) => semaineModele(n, "matin").filter((c) => c.matiere === nom));
    for (const a of moments) {
      for (const b of moments) {
        if (a === b || a.jour !== b.jour) continue;
        assert.ok(a.heureFin <= b.heureDebut || b.heureFin <= a.heureDebut, `${nom} ${a.jour} ${a.heureDebut}`);
      }
    }
  }
});

test("école neuve : toutes les matières, dans les classes de leur niveau", () => {
  const { ajouts, etendre, gardees } = completerMatieres([], TOUTES);
  assert.equal(ajouts.length, MATIERES_PROGRAMME.length);
  assert.deepEqual([etendre, gardees], [[], []]);
  assert.deepEqual(ajouts.find((m) => m.nom === "Langage").classes, ["1ère Année A", "2ème Année A"]);
  assert.deepEqual(ajouts.find((m) => m.nom === "Lecture").classes, []);
  // Une fois créées, chaque modèle ne prend que des matières de l'école.
  for (const { nom } of TOUTES) {
    const siennes = matieresDeLaClasse(ajouts, nom);
    for (const { cle } of ORGANISATIONS) {
      const { creneaux } = modelePourClasse({ classe: nom, organisation: cle, matieres: siennes });
      for (const c of creneaux) if (c.type !== "recreation") assert.ok(siennes.includes(c.matiere), `${c.matiere} en ${nom}`);
    }
  }
  // Sans classe de CE ni de CM, pas d'anglais ; sans classe, rien.
  assert.ok(!completerMatieres([], classes("CP1")).ajouts.some((m) => m.nom === "Anglais"));
  assert.deepEqual(completerMatieres([], []).ajouts, []);
});

test("école existante : rien de doublé ni de renommé, les anciens noms tiennent lieu", () => {
  const anciennes = ["Calcul", "Écriture", "lecture", "Histoire", "Géographie", "Éducation Civique et Morale", "Récitation et Chant", "Langage", "Sciences d'Observation", "Éducation Physique"]
    .map((nom) => ({ nom }));
  const { ajouts, gardees } = completerMatieres(anciennes, TOUTES);
  const noms = ajouts.map((m) => m.nom);
  for (const nom of ["Mathématiques", "Nombres et calculs", "Lecture", "Sciences et technologie", "Récitation", "Chant", "Éducation physique et sportive"]) {
    assert.ok(!noms.includes(nom), nom);
  }
  for (const nom of ["Vocabulaire", "Anglais", "Dictée et questions", "Rédaction", "Entretien du matin"]) assert.ok(noms.includes(nom), nom);
  assert.ok(gardees.find((g) => g.ancien === "Calcul").nouveaux.includes("Nombres et calculs"));
  // Seconde visite : plus rien à ajouter.
  assert.deepEqual(completerMatieres([...anciennes, ...ajouts], TOUTES).ajouts, []);
});

test("une épreuve ne tient pas lieu de matière enseignée, ni l'inverse", () => {
  const avecEpreuve = completerMatieres([{ nom: "Mathématiques", nature: "epreuve" }], TOUTES).ajouts.map((m) => m.nom);
  assert.ok(avecEpreuve.includes("Nombres et calculs") && !avecEpreuve.includes("Mathématiques"));
  const avecRubrique = completerMatieres([{ nom: "Calcul", nature: "rubrique" }], TOUTES).ajouts.map((m) => m.nom);
  assert.ok(avecRubrique.includes("Mathématiques") && !avecRubrique.includes("Nombres et calculs"));
});

test("classe ouverte depuis : les matières de son niveau s'y étendent, sans perdre les autres classes", () => {
  const { ajouts } = completerMatieres([], classes("CP1 A", "CE1 A"));
  const suite = completerMatieres(ajouts, classes("CP1 A", "CE1 A", "CP1 B", "Les Lions"));
  assert.deepEqual(suite.ajouts, []);
  assert.deepEqual(suite.etendre.map((e) => [e.matiere.nom, e.ajoutees, e.classes]), [
    ["Langage", ["CP1 B"], ["CP1 A", "CP1 B"]], ["Écriture", ["CP1 B"], ["CP1 A", "CE1 A", "CP1 B"]],
  ]);
  assert.deepEqual(suite.sansNiveau, ["Les Lions"]);
});

test("modèle posé dans une classe : noms de l'école, début de journée", () => {
  assert.equal(nomDansLEcole("Nombres et calculs", ["Lecture", "CALCUL"]), "CALCUL");
  assert.equal(nomDansLEcole("Dessin", ["Lecture"]), "Dessin");
  const { niveau, creneaux, aReplacer } = modelePourClasse({ classe: "3ème Année A", matieres: ["Calcul"], debutJournee: "07:30" });
  assert.deepEqual([niveau, aReplacer], ["CE1", []]);
  assert.equal(creneaux[0].heureDebut, "07:30");
  assert.ok(creneaux.some((c) => c.matiere === "Calcul") && !creneaux.some((c) => c.matiere === "Nombres et calculs"));
  // L'heure du matin ne décale pas le groupe du soir ; celle du soir, pas le matin.
  assert.equal(modelePourClasse({ classe: "CE1", organisation: "soir", debutJournee: "07:30" }).creneaux[0].heureDebut, "14:00");
  assert.equal(modelePourClasse({ classe: "CE1", debutJournee: "14:00" }).creneaux[0].heureDebut, "08:00");
  assert.equal(modelePourClasse({ classe: "Les Lions" }), null);
});

test("les heures des intervenants ne bougent pas et rien ne les chevauche", () => {
  const bloques = [
    { jour: "Lundi", heureDebut: "10:15", heureFin: "11:00", matiere: "Anglais", enseignant: "Prof Anglais" },
    { jour: "Mardi", heureDebut: "09:00", heureFin: "10:00", matiere: "Arabe", enseignant: "Prof Arabe" },
  ];
  for (const { cle } of ORGANISATIONS) {
    for (const { nom } of TOUTES) {
      const entier = semaineModele(niveauPrimaire(nom), cle);
      const { creneaux, aReplacer } = modelePourClasse({ classe: nom, organisation: cle, bloques });
      assert.deepEqual(creneauxEnConflit(creneaux, bloques), [], `${nom} ${cle}`);
      assert.ok(!creneaux.some((c) => c.matiere === "Anglais"));
      // Chaque cours du titulaire est placé ou annoncé : aucun ne disparaît.
      const duTitulaire = (liste) => liste.filter((c) => c.type !== "recreation" && c.matiere !== "Anglais");
      assert.equal(somme(duTitulaire(creneaux)) + somme(aReplacer), somme(duTitulaire(entier)), `${nom} ${cle}`);
    }
  }
});

test("jour fermé : ses cours sont annoncés, jamais posés", () => {
  const jours = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];
  const { creneaux, aReplacer, joursFermes } = modelePourClasse({ classe: "CM2", jours });
  assert.deepEqual(joursFermes, ["Samedi"]);
  assert.ok(!creneaux.some((c) => c.jour === "Samedi"));
  assert.equal(somme(aReplacer), 285);
});

test("mise en place : au nom du titulaire, les anciens retirés après", async () => {
  const gestes = [];
  const ajEmp = async (c) => { gestes.push(`+${c.matiere}`); return { ...c, _id: `n-${c.matiere}` }; };
  const supEmp = async (id) => { gestes.push(`-${id}`); };
  const creneaux = [{ jour: "Lundi", type: "cours", matiere: "Lecture" }, { jour: "Lundi", type: "recreation", matiere: "Récréation" }];
  const ecrits = [];
  const restes = await poserModele({ creneaux, classe: "CE1", titulaire: "T. Essai", anciens: [{ _id: "a1" }], supEmp, ajEmp: (c) => { ecrits.push(c); return ajEmp(c); } });
  assert.equal(restes, 0);
  assert.deepEqual(gestes, ["+Lecture", "+Récréation", "-a1"]);
  assert.deepEqual(ecrits.map((c) => [c.classe, c.enseignant]), [["CE1", "T. Essai"], ["CE1", ""]]);
});

test("mise en place refusée : ce qui était ajouté est retiré, les anciens restent", async () => {
  const supprimes = [];
  await assert.rejects(poserModele({
    creneaux: [{ matiere: "Lecture" }, { matiere: "Dessin" }], classe: "CE1", anciens: [{ _id: "a1" }],
    ajEmp: async (c) => { if (c.matiere === "Dessin") throw new Error("réseau"); return { ...c, _id: "n1" }; },
    supEmp: async (id) => { supprimes.push(id); },
  }), /réseau/);
  assert.deepEqual(supprimes, ["n1"]);
});
