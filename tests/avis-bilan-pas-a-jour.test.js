// Avis en tête du Bilan (AvisAppareilPasAJour.jsx) : l'appareil ne reçoit plus
// les données du serveur, son solde peut changer à la prochaine synchro.
import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { changerLangue } from "../src/i18n/index.js";
import { AvisAppareilPasAJour } from "../src/components/comptabilite/bilan-tab/AvisAppareilPasAJour.jsx";

// Sous tsx, le JSX des composants est compilé en React.createElement (pas le
// runtime automatique de Vite) : React doit être visible globalement.
globalThis.React = React;

const rendre = (etatSynchro) => renderToStaticMarkup(h(AvisAppareilPasAJour, { etatSynchro })).replace(/&#x27;/g, "'");
const fraiche = new Date(2026, 10, 28, 12, 13).getTime();

test("appareil à jour, ou synchro inactive : aucun avis", () => {
  assert.equal(rendre(null), "");
  assert.equal(rendre({ type: "ok", fraiche: Date.now() }), "");
  assert.equal(rendre({ type: "inactive", fraiche }), "");
});

test("l'avis dit depuis quand, pourquoi, et que le solde peut changer", () => {
  const cas = [
    [{ type: "ok", fraiche, retenueDepuis: fraiche }, /Des saisies de cet appareil attendent d'être envoyées/],
    [{ type: "hors_ligne", fraiche }, /Cet appareil est hors ligne/],
    [{ type: "panne", fraiche, coupeDepuis: fraiche }, /La synchronisation est interrompue/],
  ];
  for (const [etat, cause] of cas) {
    const html = rendre(etat);
    assert.match(html, /pas à jour depuis le 28\/11 à 12:13/);
    assert.match(html, cause);
    assert.match(html, /Le solde peut donc changer à la prochaine synchronisation/);
  }
});

test("l'avis est traduit : aucune clé ni variable à l'écran en anglais et en arabe", async () => {
  try {
    for (const langue of ["en", "ar"]) {
      await changerLangue(langue);
      for (const type of ["hors_ligne", "panne"]) {
        const html = rendre({ type, fraiche });
        assert.ok(html.length > 100);
        assert.doesNotMatch(html, /bilanC|\{\{|appareil/);
      }
    }
  } finally {
    await changerLangue("fr");
  }
});
