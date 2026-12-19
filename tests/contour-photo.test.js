import assert from "node:assert/strict";
import test from "node:test";
import {
  A_DECIDER, DECOR, ENFANT, NIVEAU_DECOR, NIVEAU_ENFANT, classerPixels, fusionnerVues, nettoyerBords, niveau,
  niveauxContour, opaciteDuNiveau, zoneTete, zonesOreilles,
} from "../src/components/camera-capture/contour-photo.js";
import { composerFond, fenetreContour, hexVersRgb, moyenneFenetre, opacite } from "../src/components/camera-capture/fond-photo.js";

// Portrait dessiné, 480 × 640 : tête à la peau foncée et cheveux noirs,
// épaules bleues, devant un mur beige légèrement irrégulier.
const L = 480;
const H = 640;
const MUR = [215, 195, 165];
const PEAU = [95, 60, 45];
const CHEVEUX = [25, 20, 22];
const dansEllipse = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const tete = (x, y) => dansEllipse(x, y, 240, 260, 110, 150);
const epaules = (x, y) => dansEllipse(x, y, 240, 660, 220, 190);
// Une tresse fine (7 pixels) qui pend à droite de la tête, le mur entre les
// deux, reliée aux cheveux par le haut.
const tresse = (x, y) => y > 238 && y < 300 && Math.abs(x - 362) <= 3;
const attache = (x, y) => y >= 234 && y <= 241 && x > 330 && x <= 365;

function dessiner(ajout = () => null) {
  const pixels = new Uint8ClampedArray(L * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < L; x++) {
      const grain = ((x * 7 + y * 13) % 5) - 2;
      let c = MUR.map((v) => v + grain);
      if (epaules(x, y)) c = [40, 60, 140];
      if (tete(x, y)) c = y < 200 ? CHEVEUX : PEAU;
      if (tresse(x, y) || attache(x, y)) c = CHEVEUX;
      pixels.set([...(ajout(x, y) || c), 255], (y * L + x) * 4);
    }
  }
  return pixels;
}
// Ce qu'en dit le modèle : la tête et les épaules, en flou ; pas les tresses.
const modele = (oublie = () => false) => {
  const net = Float32Array.from({ length: L * H }, (_, i) => {
    const x = i % L;
    const y = (i / L) | 0;
    return (tete(x, y) || epaules(x, y)) && !oublie(x, y) ? 1 : 0;
  });
  return moyenneFenetre(net, L, H, 6);
};
const visage = {
  x: 106, y: 170, w: 268, h: 230,
  points: [{ x: 200, y: 250 }, { x: 280, y: 250 }, { x: 240, y: 290 }, { x: 240, y: 330 }, { x: 144, y: 270 }, { x: 336, y: 270 }],
};
const garde = (niveaux, x, y, reglage = 0) => {
  const { bas, haut } = fenetreContour(reglage);
  return opacite(niveaux[y * L + x], bas, haut);
};

test("tresse fine oubliée par le modèle : retrouvée dans la photo, sans le mur à côté", () => {
  const brut = modele();
  assert.ok(brut[260 * L + 362] < 0.01, "le modèle ne voit pas la tresse");
  const n = niveauxContour(brut, dessiner(), L, H, visage);
  assert.equal(n.length, L * H);
  assert.ok(n.every((v) => v >= 0 && v <= 1));
  for (const y of [250, 260, 275]) assert.ok(garde(n, 362, y) > 0.8, `tresse à y=${y} : ${garde(n, 362, y)}`);
  assert.ok(garde(n, 355, 265) < 0.3, `mur entre la tresse et la tête : ${garde(n, 355, 265)}`);
  assert.equal(garde(n, 240, 130), 1, "cheveux");
  assert.equal(garde(n, 240, 290), 1, "visage");
  assert.equal(garde(n, 40, 80), 0, "mur");
});

test("un objet du décor de la couleur des cheveux, détaché de l'enfant, reste du décor", () => {
  const fil = (x, y) => (Math.abs(x - 117) <= 2 && y > 150 && y < 230 ? CHEVEUX : null);
  const n = niveauxContour(modele(), dessiner(fil), L, H, visage);
  assert.ok(garde(n, 117, 190) < 0.1, `fil : ${garde(n, 117, 190)}`);
});

test("mur de la couleur de la peau où le modèle hésite : effacé à l'écart de l'enfant", () => {
  const doute = (x, y) => x > 345 && x < 420 && y > 250 && y < 350;
  const brut = modele();
  for (let i = 0; i < brut.length; i++) if (doute(i % L, (i / L) | 0)) brut[i] = Math.max(brut[i], 0.55);
  const mur = (x, y) => (tete(x, y) || epaules(x, y) ? null : PEAU.map((v) => v + 4));
  const n = niveauxContour(brut, dessiner(mur), L, H, visage);
  assert.ok(garde(n, 400, 300) < 0.1, `mur : ${garde(n, 400, 300)}`);
  assert.equal(garde(n, 240, 290), 1, "visage");
});

test("l'enfant n'est pas troué : bijou de la couleur du mur près du bord de la tête", () => {
  const bijou = (x, y) => (dansEllipse(x, y, 142, 300, 6, 6) ? MUR : null);
  const n = niveauxContour(modele(), dessiner(bijou), L, H, visage);
  assert.ok(garde(n, 142, 300) > 0.9, `bijou : ${garde(n, 142, 300)}`);
});

test("oreille de la couleur du décor : gardée dès que le modèle la soupçonne", () => {
  const oreille = (x, y) => dansEllipse(x, y, 126, 270, 16, 28) && !tete(x, y);
  const pixels = dessiner((x, y) => (oreille(x, y) ? [205, 185, 155] : null));
  const brut = modele();
  for (let i = 0; i < brut.length; i++) if (oreille(i % L, (i / L) | 0)) brut[i] = Math.max(brut[i], 0.45);
  const avec = garde(niveauxContour(brut, pixels, L, H, visage), 118, 270);
  const sans = garde(niveauxContour(brut, pixels, L, H, null), 118, 270);
  assert.ok(avec > 0.9, `avec la position des oreilles : ${avec}`);
  assert.ok(sans < 0.5, `sans elle, l'oreille serait perdue : ${sans}`);
});

test("zones : sûr, à décider, décor", () => {
  const z = classerPixels(modele(), L, H, L);
  assert.equal(z[280 * L + 240], ENFANT);
  assert.equal(z[80 * L + 40], DECOR);
  assert.equal(z[260 * L + 360], A_DECIDER, "juste à côté de la tête : la photo décide");
});

test("niveaux : l'avis du modèle reste lisible sous et sur l'opacité calculée", () => {
  assert.equal(niveau(0, 0), 0);
  assert.equal(niveau(1, 1), 1);
  assert.ok(niveau(0, 0.9) <= NIVEAU_DECOR && niveau(0, 0.9) > niveau(0, 0.1));
  assert.ok(niveau(1, 0.1) >= NIVEAU_ENFANT && niveau(1, 0.1) < niveau(1, 0.9));
  assert.equal(opaciteDuNiveau(niveau(0, 1)), 0);
  assert.equal(opaciteDuNiveau(niveau(1, 0)), 1);
  assert.ok(Math.abs(opaciteDuNiveau(niveau(0.4, 0.9)) - 0.4) < 1e-9);
  // Effacé au réglage normal, une mèche soupçonnée revient avec « large ».
  const { bas, haut } = fenetreContour(2);
  assert.equal(opacite(niveau(0, 0.9)), 0);
  assert.ok(opacite(niveau(0, 0.9), bas, haut) > 0.8);
});

test("bords nettoyés : un cheveu à demi transparent ne garde pas la couleur du mur", () => {
  // Bande de 40 × 20 : cheveux noirs, 2 pixels mélangés à moitié, mur rose.
  const [l, h] = [40, 20];
  const rose = [240, 120, 160];
  const pixels = new Uint8ClampedArray(l * h * 4);
  const niveaux = new Float32Array(l * h);
  for (let i = 0; i < l * h; i++) {
    const x = i % l;
    const part = x < 19 ? 1 : x < 21 ? 0.5 : 0;
    pixels.set([...rose.map((v, c) => Math.round(CHEVEUX[c] * part + v * (1 - part))), 255], i * 4);
    niveaux[i] = niveau(part, part);
  }
  const avant = Uint8ClampedArray.from(pixels);
  nettoyerBords(pixels, niveaux, l, h);
  const p = (10 * l + 20) * 4;
  assert.ok(avant[p] > 120, "mélangé : rougeâtre");
  assert.ok(pixels[p] < 60, `rouge après nettoyage : ${pixels[p]}`);
  // Hors du bord, rien ne change.
  assert.deepEqual([...pixels.slice(0, 4)], [...avant.slice(0, 4)]);
  assert.deepEqual([...pixels.slice((l - 1) * 4, l * 4)], [...avant.slice((l - 1) * 4, l * 4)]);
  // Sur fond blanc : gris neutre, sans reflet rose.
  composerFond(pixels, niveaux, hexVersRgb("#ffffff"));
  assert.ok(Math.abs(pixels[p] - pixels[p + 1]) < 25, `${pixels[p]} / ${pixels[p + 1]}`);
});

test("vue de la tête : carrée, au-dessus des cheveux, dans la photo", () => {
  const z = zoneTete({ x: 170, y: 280, w: 420, h: 420 }, 768, 1024);
  assert.deepEqual(z, { x: 0, y: 0, w: 768, h: 768 });
  // Enfant photographié en pied : la vue se resserre sur sa tête.
  const loin = zoneTete({ x: 400, y: 300, w: 100, h: 100 }, 900, 1200);
  assert.equal(loin.w, 230);
  assert.ok(loin.y < 300 - 50 && loin.y + loin.h > 400);
  assert.ok(loin.x < 400 && loin.x + loin.w > 500);
  // Visage au bord : jamais hors de la photo.
  const bord = zoneTete({ x: 850, y: 5, w: 100, h: 100 }, 900, 1200);
  assert.ok(bord.x + bord.w <= 900 && bord.y >= 0);
});

test("fusion des vues : celle qui voit l'enfant pèse plus, l'extérieur ne bouge pas", () => {
  const entier = new Float32Array(100 * 100).fill(0.2);
  assert.equal(fusionnerVues(entier, null, 100, 100), entier);
  const tete4 = { masque: new Float32Array(16).fill(1), largeur: 4, hauteur: 4, zone: { x: 30, y: 30, w: 40, h: 40 } };
  const f = fusionnerVues(entier, tete4, 100, 100);
  assert.ok(f[45 * 100 + 50] > 0.7, `centre : ${f[45 * 100 + 50]}`);
  assert.ok(Math.abs(f[10 * 100 + 10] - 0.2) < 1e-6);
  // Bas de la vue : le modèle y invente des épaules, la photo entière prime.
  assert.ok(f[68 * 100 + 50] < 0.3);
});

test("oreilles : placées de part et d'autre du visage ; rien sans points connus", () => {
  const [a, b] = zonesOreilles(visage);
  assert.ok(a.x < 144 && b.x > 336);
  assert.deepEqual(zonesOreilles(null), []);
  assert.deepEqual(zonesOreilles({ x: 0, y: 0, w: 10, h: 10, points: [] }), []);
});

test("photo minuscule ou sans personne : pas d'erreur, tout est décor", () => {
  const petit = niveauxContour(new Float32Array(12), new Uint8ClampedArray(48).fill(120), 4, 3);
  assert.equal(petit.length, 12);
  assert.ok(petit.every((v) => v === 0));
  assert.doesNotThrow(() => nettoyerBords(new Uint8ClampedArray(48), petit, 4, 3));
});
