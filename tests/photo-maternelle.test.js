import assert from "node:assert/strict";
import test from "node:test";

import { alerteMensualitesHTML } from "../src/reports/alerte-mensualites.js";
import { listeClasseHTML } from "../src/reports/cartes-listes.js";
import {
  listeMoisHTML, listeNonReinscritsHTML, listePayesHTML, situationGeneraleHTML,
} from "../src/reports/listes-mensualites.js";
import { estMaternelle, photosMaternelle } from "../src/reports/photo-maternelle.js";
import { preavisRenvoiHTML } from "../src/reports/preavis-renvoi.js";

// Noms fictifs : le dépôt est public.
const ecole = { nom: "École Test", ville: "Ville Test", monnaie: "GNF" };
const PHOTO = "https://exemple.supabase.co/storage/v1/object/public/photos/ECOLE/eleves/a.jpg";
const avecPhoto = { _id: "a", nom: "FICTIF", prenom: "Awa", classe: "Petite Section A", section: "prescolaire", photo: PHOTO, surnom: "Néné" };
const sansPhoto = { _id: "b", nom: "ESSAI", prenom: "Ali", classe: "Petite Section A", section: "prescolaire" };
const primaire = { _id: "c", nom: "FICTIF", prenom: "Ina", classe: "3ème Année A", section: "primaire", photo: PHOTO, surnom: "Baby" };

// Vignettes dans le corps du document (les styles nomment aussi .ph-mat).
const vignettes = (html) => (html.match(/<span class="ph-mat">/g) || []).length;
const photos = (html) => (html.match(/<img crossOrigin="anonymous" src="https:\/\/exemple/g) || []).length;

test("estMaternelle : la section de la fiche, sinon sa classe", () => {
  assert.equal(estMaternelle(avecPhoto), true);
  assert.equal(estMaternelle({ classe: "Grande Section B" }), true);
  assert.equal(estMaternelle({ classe: "Maternelle 2" }), true);
  assert.equal(estMaternelle(primaire), false);
  assert.equal(estMaternelle({ classe: "7ème Année" }), false);
  assert.equal(estMaternelle(undefined), false);
});

test("photosMaternelle : seule la photo d'un enfant de maternelle compte", () => {
  assert.equal(photosMaternelle([avecPhoto, primaire]), true);
  assert.equal(photosMaternelle([sansPhoto, primaire]), false);
  assert.equal(photosMaternelle([{ ...sansPhoto, photo: "   " }]), false);
  assert.equal(photosMaternelle([]), false);
});

test("liste des élèves ayant payé : photo en maternelle, initiales sans photo, rien au primaire", () => {
  const ligne = (eleve) => ({ eleve, mois: ["Octobre"], acomptes: [], montant: 100000 });
  const html = listePayesHTML([ligne(avecPhoto), ligne(sansPhoto), ligne(primaire)], {
    schoolInfo: ecole, moisAnnee: ["Octobre", "Novembre"],
  });
  // Deux enfants de maternelle : deux vignettes, une seule photo.
  assert.equal(vignettes(html), 2);
  assert.equal(photos(html), 1);
  // Initiales de l'enfant sans photo (prénom puis nom), et sous la photo.
  assert.match(html, /<span class="ph-mat"><span>AE<\/span><\/span>/);
  assert.match(html, /<span class="ph-mat"><span>AF<\/span><img/);
  // Surnom de l'enfant de maternelle ; celui du primaire n'est pas montré.
  assert.match(html, /« Néné »/);
  assert.doesNotMatch(html, /Baby/);
  // Photo cassée (hors ligne) : les initiales réapparaissent.
  assert.match(html, /querySelectorAll\("\.ph-mat img,\.ph-preavis img"\)/);
});

test("liste sans aucune photo de maternelle : inchangée, sans vignette", () => {
  const ligne = (eleve) => ({ eleve, type: "Inscription", reste: 50000, acompte: 0, moisPayes: 0 });
  const html = listeNonReinscritsHTML([ligne(sansPhoto), ligne(primaire)], { schoolInfo: ecole });
  assert.equal(vignettes(html), 0);
  assert.equal(photos(html), 0);
  assert.doesNotMatch(html, /class="eleve-ph"/);
});

test("liste d'un mois et situation générale : vignettes dans chaque classe", () => {
  const groupe = (classe, eleves) => ({
    classe, lignes: eleves.map((eleve) => ({ eleve, moisPayes: ["Octobre"], montantMois: 100000, mensualites: 100000, autres: 0, total: 100000, cases: [{ etat: "paye" }], acompte: 0 })),
    montantMois: 100000, mensualites: 100000, autres: 0, total: 100000 * eleves.length,
    effectif: eleves.length, aJour: eleves.length, enRetard: 0, parMois: [eleves.length],
  });
  const groupes = [groupe("Petite Section A", [avecPhoto, sansPhoto]), groupe("3ème Année A", [primaire])];
  const mois = listeMoisHTML(groupes, { mois: "Octobre", schoolInfo: ecole });
  assert.equal(vignettes(mois), 2);
  assert.equal(photos(mois), 1);
  const situation = situationGeneraleHTML(groupes, { moisAnnee: ["Octobre"], schoolInfo: ecole });
  assert.equal(vignettes(situation), 2);
  assert.equal(photos(situation), 1);
  // Vue « classes » : aucun élève listé, aucune vignette.
  assert.equal(vignettes(situationGeneraleHTML(groupes, { moisAnnee: ["Octobre"], detail: "classes", schoolInfo: ecole })), 0);
});

test("alerte mensualités : photo de l'enfant de maternelle en retard", () => {
  const retard = (eleve) => ({ eleve, mois: ["Octobre"], montant: 100000 });
  const html = alerteMensualitesHTML([retard(avecPhoto), retard(primaire)], { schoolInfo: ecole, annee: "2026-2027" });
  assert.match(html, /ALERTE MENSUALITÉS/);
  assert.equal(vignettes(html), 1);
  assert.equal(photos(html), 1);
  assert.match(html, /TOTAL — 2 élève\(s\)/);
});

test("adresse de photo saisie de travers : échappée, jamais une balise", () => {
  const piege = { ...avecPhoto, photo: 'x" onerror="alert(1)' };
  const html = alerteMensualitesHTML([{ eleve: piege, mois: ["Octobre"], montant: 1 }], { schoolInfo: ecole });
  assert.match(html, /src="x&quot; onerror=&quot;alert\(1\)"/);
  assert.doesNotMatch(html, /onerror="alert/);
});

test("préavis A4 et ticket : la photo de l'enfant de maternelle qui en a une, seulement", () => {
  const retard = (eleve) => ({ eleve, mois: ["Octobre"], montant: 100000 });
  const options = { schoolInfo: ecole, dateLimite: "2026-12-22" };
  const a4 = preavisRenvoiHTML([retard(avecPhoto), retard(sansPhoto), retard(primaire)], options);
  assert.equal((a4.match(/<span class="ph-preavis">/g) || []).length, 1);
  assert.equal(photos(a4), 1);
  assert.match(a4, /« Néné »/);
  const ticket = preavisRenvoiHTML([retard(avecPhoto), retard(primaire)], { ...options, format: "58" });
  assert.equal((ticket.match(/<div class="t-photo">/g) || []).length, 1);
  assert.equal(photos(ticket), 1);
});

test("liste de classe : photos des enfants de maternelle de la classe", () => {
  const html = listeClasseHTML("Petite Section A", [avecPhoto, sansPhoto, primaire], ecole);
  assert.equal(vignettes(html), 2);
  assert.equal(photos(html), 1);
  const primaireSeul = listeClasseHTML("3ème Année A", [avecPhoto, primaire], ecole);
  assert.equal(vignettes(primaireSeul), 0);
  assert.equal(photos(primaireSeul), 0);
});
