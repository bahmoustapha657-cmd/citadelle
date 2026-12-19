import assert from "node:assert/strict";
import test from "node:test";
import {
  CLE_FOND, CONTOUR_MAX, CONTOUR_MIN, FOND_ORIGINAL, FONDS_PRETS, composerFond, enregistrerFond, fenetreContour,
  filtreExtremum, hexVersRgb, lireFond, moyenneFenetre, normaliserCouleur, opacite, recadrerMasque,
  redimensionnerMasque, reduire,
} from "../src/components/camera-capture/fond-photo.js";

const stockageMemoire = (initial = {}) => {
  const donnees = { ...initial };
  return { getItem: (k) => (k in donnees ? donnees[k] : null), setItem: (k, v) => { donnees[k] = String(v); }, donnees };
};

test("couleurs : normalisées, courtes acceptées, le reste refusé", () => {
  assert.equal(normaliserCouleur("#FFF"), "#ffffff");
  assert.equal(normaliserCouleur(" #CFE3F5 "), "#cfe3f5");
  assert.equal(normaliserCouleur("bleu"), null);
  assert.equal(normaliserCouleur("#12345"), null);
  assert.deepEqual(hexVersRgb("#cfe3f5"), { r: 207, g: 227, b: 245 });
  assert.deepEqual(hexVersRgb("n'importe quoi"), { r: 255, g: 255, b: 255 });
  assert.ok(FONDS_PRETS.every((f) => normaliserCouleur(f.valeur) === f.valeur));
});

test("choix du fond gardé d'une photo à l'autre, original par défaut", () => {
  const s = stockageMemoire();
  assert.equal(lireFond(s), FOND_ORIGINAL);
  enregistrerFond(s, "#CFE3F5");
  assert.equal(s.donnees[CLE_FOND], "#cfe3f5");
  assert.equal(lireFond(s), "#cfe3f5");
  enregistrerFond(s, FOND_ORIGINAL);
  assert.equal(lireFond(s), FOND_ORIGINAL);
  assert.equal(lireFond(stockageMemoire({ [CLE_FOND]: "<script>" })), FOND_ORIGINAL);
  // Stockage bloqué (navigation privée) : pas d'exception.
  const bloque = { getItem() { throw new Error("bloqué"); }, setItem() { throw new Error("bloqué"); } };
  assert.equal(lireFond(bloque), FOND_ORIGINAL);
  assert.doesNotThrow(() => enregistrerFond(bloque, "#ffffff"));
  assert.equal(lireFond(null), FOND_ORIGINAL);
});

test("opacité : décor effacé, enfant gardé, transition douce entre les deux", () => {
  // Fenêtre par défaut : celle du curseur « Contour » au milieu.
  const { bas, haut } = fenetreContour(0);
  assert.equal(opacite(0), 0);
  assert.equal(opacite(bas), 0);
  assert.equal(opacite(haut), 1);
  assert.equal(opacite(1), 1);
  assert.ok(Math.abs(opacite((bas + haut) / 2) - 0.5) < 1e-9);
  assert.ok(opacite(0.4) < opacite(0.5) && opacite(0.5) < opacite(0.6));
  assert.equal(opacite(0.5, 0.35, 0.95) < opacite(0.5), true);
});

test("réglage « Contour » : plus large garde plus, plus serré efface plus, bornes tenues", () => {
  const large = fenetreContour(CONTOUR_MAX);
  const serre = fenetreContour(CONTOUR_MIN);
  // Chaque cran vers « large » garde davantage : fenêtres croissantes.
  for (let r = CONTOUR_MIN; r < CONTOUR_MAX; r++) {
    const [a, b] = [fenetreContour(r), fenetreContour(r + 1)];
    assert.ok(b.bas < a.bas && b.haut < a.haut && b.bas < b.haut, `cran ${r}`);
  }
  assert.ok(large.bas > 0, "le décor certain (niveau 0) reste effacé, même en large");
  assert.ok(serre.haut < 1, "l'enfant certain (niveau 1) reste entier, même en serré");
  // Une oreille hésitante : effacée en serré, gardée en large.
  assert.equal(opacite(0.3, serre.bas, serre.haut), 0);
  assert.ok(opacite(0.3, large.bas, large.haut) > 0.9);
  assert.deepEqual(fenetreContour(9), large);
  assert.deepEqual(fenetreContour("n'importe quoi"), fenetreContour(0));
});

test("fusion : le décor prend la couleur, l'enfant ne bouge pas, le bord se mélange", () => {
  // 3 pixels : décor, enfant, bord.
  const pixels = new Uint8ClampedArray([10, 20, 30, 255, 100, 80, 60, 255, 0, 0, 0, 255]);
  composerFond(pixels, Float32Array.from([0.05, 0.95, 0.48]), { r: 255, g: 255, b: 255 });
  assert.deepEqual([...pixels.slice(0, 4)], [255, 255, 255, 255]);
  assert.deepEqual([...pixels.slice(4, 8)], [100, 80, 60, 255]);
  // Moitié enfant (noir), moitié fond (blanc) : gris moyen, à l'arrondi près.
  assert.ok([...pixels.slice(8, 11)].every((v) => v >= 127 && v <= 128));
  assert.equal(pixels[11], 255);
});

test("moyennes, érosion, dilatation et réduction sur fenêtre", () => {
  const ligne = Float32Array.from([0, 0, 1, 1]);
  assert.deepEqual([...moyenneFenetre(ligne, 4, 1, 1)].map((v) => +v.toFixed(3)), [0, 0.333, 0.667, 1]);
  assert.ok(moyenneFenetre(new Float32Array(12).fill(0.8), 4, 3, 2).every((v) => Math.abs(v - 0.8) < 1e-6));
  // Un point isolé au centre d'une grille 5 × 5.
  const point = new Float32Array(25); point[12] = 1;
  const dilate = filtreExtremum(point, 5, 5, 1, true);
  assert.equal([...dilate].filter((v) => v === 1).length, 9);
  assert.equal(dilate[0], 0);
  assert.equal([...filtreExtremum(dilate, 5, 5, 1, false)].filter((v) => v === 1).length, 1);
  assert.deepEqual([...filtreExtremum(ligne, 4, 1, 0, true)], [0, 0, 1, 1]);
  // Rayon plus grand que l'image : tout prend l'extremum.
  assert.ok(filtreExtremum(Float32Array.from([0, 3, 1]), 3, 1, 5, true).every((v) => v === 3));
  const r = reduire(Float32Array.from([0, 1, 1, 1, 2, 2]), 3, 2, 2);
  // Blocs 2 × 2 : (0, 1, 1, 2) → 1 ; bord droit tronqué (1, 2) → 1,5.
  assert.deepEqual({ l: r.largeur, h: r.hauteur, v: [...r.valeurs] }, { l: 2, h: 1, v: [1, 1.5] });
});

test("masque redimensionné à la taille de la photo", () => {
  const m = Float32Array.from([0, 1, 0, 1]);
  assert.equal(redimensionnerMasque(m, 2, 2, 2, 2), m);
  const grand = redimensionnerMasque(m, 2, 2, 4, 4);
  assert.equal(grand.length, 16);
  assert.deepEqual([...grand.slice(0, 4)].map((v) => +v.toFixed(2)), [0, 0.25, 0.75, 1]);
});

test("masque recadré : il suit le cadre de la photo retouchée", () => {
  // Masque 4×2 : moitié gauche décor (0), moitié droite enfant (1).
  const m = new Float32Array([0, 0, 1, 1, 0, 0, 1, 1]);
  // Cadre sur la moitié droite, rendu en 2×2 : tout enfant.
  assert.deepEqual([...recadrerMasque(m, 4, 2, { x: 2, y: 0, w: 2, h: 2 }, 2, 2)], [1, 1, 1, 1]);
  // Cadre sur la moitié gauche : tout décor.
  assert.deepEqual([...recadrerMasque(m, 4, 2, { x: 0, y: 0, w: 2, h: 2 }, 2, 2)], [0, 0, 0, 0]);
  // Cadre entier : même résultat que le simple redimensionnement.
  assert.deepEqual([...recadrerMasque(m, 4, 2, { x: 0, y: 0, w: 4, h: 2 }, 8, 4)], [...redimensionnerMasque(m, 4, 2, 8, 4)]);
});
