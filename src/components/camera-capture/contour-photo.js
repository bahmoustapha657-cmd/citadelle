// Contour de l'enfant (cheveux, oreilles, épaules) quand le fond de la photo
// est remplacé. Le modèle de détourage dit OÙ est l'enfant, mais en 256 × 256 :
// agrandi, son contour rogne les boucles, les tresses et le bord des
// oreilles. Ici, la photo elle-même tranche : dans une bande autour du
// contour, chaque pixel est comparé aux couleurs sûres les plus proches, de
// l'enfant d'un côté, du décor de l'autre.
//
// Logique pure (tableaux de nombres), testable sous Node. Réglée sur de
// vrais portraits : cheveux crépus, tresses, boucles, têtes rasées, foulards,
// devant un mur uni, une natte, des pierres, une salle de classe.
import { filtreExtremum, moyenneFenetre, recadrerMasque, redimensionnerMasque, reduire } from "./fond-photo";

const borner = (v, min, max) => (v < min ? min : v > max ? max : v);

// Passage doux de 0 (sous `bas`) à 1 (au-dessus de `haut`).
const lisser = (bas, haut, v) => {
  const t = borner((v - bas) / (haut - bas), 0, 1);
  return t * t * (3 - 2 * t);
};

// Vue rapprochée de la tête donnée au modèle en plus de la photo entière :
// un carré qui part AU-DESSUS des cheveux (la boîte du visage commence au
// front) et descend aux épaules. Plus serrée, elle couperait la coiffure et
// le modèle ne la reconnaîtrait plus.
export function zoneTete(visage, largeur, hauteur) {
  const cote = Math.min(largeur, hauteur, Math.round(visage.w * 2.3));
  return {
    x: borner(Math.round(visage.x + visage.w / 2 - cote / 2), 0, largeur - cote),
    y: borner(Math.round(visage.y - 0.75 * visage.h), 0, hauteur - cote),
    w: cote,
    h: cote,
  };
}

// Masque de la photo entière (à sa taille) complété par celui de la vue
// rapprochée. Là où les deux hésitent, celui qui voit l'enfant pèse plus :
// mieux vaut un reste de décor qu'une oreille coupée. Raccord progressif sur
// les bords de la vue qui ne sont pas ceux de la photo — long en bas : le
// modèle, qui s'attend à des épaules au bas d'une image, en invente là.
export function fusionnerVues(entier, tete, largeur, hauteur) {
  if (!tete) return entier;
  const { zone } = tete;
  const vue = recadrerMasque(tete.masque, tete.largeur, tete.hauteur,
    { x: 0, y: 0, w: tete.largeur, h: tete.hauteur }, zone.w, zone.h);
  const sortie = Float32Array.from(entier);
  const raccord = Math.max(1, 0.08 * zone.w);
  const raccordBas = Math.max(1, 0.35 * zone.h);
  const droite = zone.x + zone.w < largeur;
  const bas = zone.y + zone.h < hauteur;
  for (let y = 0; y < zone.h; y++) {
    let part = 1;
    if (zone.y > 0) part = Math.min(part, y / raccord);
    if (bas) part = Math.min(part, (zone.h - 1 - y) / raccordBas);
    for (let x = 0, i = (zone.y + y) * largeur + zone.x, j = y * zone.w; x < zone.w; x++, i++, j++) {
      let k = part;
      if (zone.x > 0) k = Math.min(k, x / raccord);
      if (droite) k = Math.min(k, (zone.w - 1 - x) / raccord);
      const p = entier[i];
      const q = vue[j];
      const v = ((p + q) / 2 + Math.max(p, q)) / 2;
      sortie[i] = p + (v - p) * k;
    }
  }
  return sortie;
}

// Photo réduite d'un facteur `s` : un tableau (0 → 1) par couleur.
export function reduireCouleurs(pixels, largeur, hauteur, s) {
  const L = Math.ceil(largeur / s);
  const H = Math.ceil(hauteur / s);
  const [R, G, B, compte] = [0, 1, 2, 3].map(() => new Float32Array(L * H));
  for (let y = 0, p = 0; y < hauteur; y++) {
    const ligne = ((y / s) | 0) * L;
    for (let x = 0; x < largeur; x++, p += 4) {
      const j = ligne + ((x / s) | 0);
      R[j] += pixels[p];
      G[j] += pixels[p + 1];
      B[j] += pixels[p + 2];
      compte[j]++;
    }
  }
  for (let j = 0; j < compte.length; j++) {
    const k = 1 / (255 * compte[j]);
    R[j] *= k;
    G[j] *= k;
    B[j] *= k;
  }
  return { R, G, B, largeur: L, hauteur: H };
}

// Filtre guidé en couleur (He, Sun, Tang 2010), PONDÉRÉ : la relation locale
// couleur → opacité s'apprend surtout là où l'opacité est sûre (`poids`).
// Appliquée ensuite à la photo en pleine définition, elle rend leur finesse
// aux mèches calculées en définition réduite.
// → [cR, cG, cB, c0] : opacité = cR·R + cG·G + cB·B + c0 (couleurs 0 → 1).
export function relationCouleurs(opacites, poids, { R, G, B, largeur: L, hauteur: H }, rayon, eps = 1e-4) {
  const N = L * H;
  const r = Math.max(1, Math.round(rayon));
  const masse = moyenneFenetre(poids, L, H, r);
  const moyenne = (u, v) => {
    const t = new Float32Array(N);
    if (v) for (let i = 0; i < N; i++) t[i] = poids[i] * u[i] * v[i];
    else for (let i = 0; i < N; i++) t[i] = poids[i] * u[i];
    const m = moyenneFenetre(t, L, H, r);
    for (let i = 0; i < N; i++) m[i] /= masse[i] + 1e-9;
    return m;
  };
  const P = opacites;
  const [mR, mG, mB, mP] = [moyenne(R), moyenne(G), moyenne(B), moyenne(P)];
  const [mRP, mGP, mBP] = [moyenne(R, P), moyenne(G, P), moyenne(B, P)];
  const [mRR, mRG, mRB] = [moyenne(R, R), moyenne(R, G), moyenne(R, B)];
  const [mGG, mGB, mBB] = [moyenne(G, G), moyenne(G, B), moyenne(B, B)];
  const coefs = [0, 1, 2, 3].map(() => new Float32Array(N));
  for (let i = 0; i < N; i++) {
    // Covariance des couleurs (régularisée) et covariance couleur/opacité.
    const rr = mRR[i] - mR[i] * mR[i] + eps;
    const rg = mRG[i] - mR[i] * mG[i];
    const rb = mRB[i] - mR[i] * mB[i];
    const gg = mGG[i] - mG[i] * mG[i] + eps;
    const gb = mGB[i] - mG[i] * mB[i];
    const bb = mBB[i] - mB[i] * mB[i] + eps;
    const cR = mRP[i] - mR[i] * mP[i];
    const cG = mGP[i] - mG[i] * mP[i];
    const cB = mBP[i] - mB[i] * mP[i];
    // Inverse de la matrice 3 × 3 symétrique par cofacteurs.
    const i00 = gg * bb - gb * gb;
    const i01 = gb * rb - rg * bb;
    const i02 = rg * gb - gg * rb;
    const i11 = rr * bb - rb * rb;
    const i12 = rb * rg - rr * gb;
    const i22 = rr * gg - rg * rg;
    const det = rr * i00 + rg * i01 + rb * i02;
    const a = (i00 * cR + i01 * cG + i02 * cB) / det;
    const b = (i01 * cR + i11 * cG + i12 * cB) / det;
    const c = (i02 * cR + i12 * cG + i22 * cB) / det;
    // Une fenêtre riche en pixels sûrs compte plus que sa voisine qui hésite.
    const m = masse[i] + 1e-4;
    coefs[0][i] = a * m;
    coefs[1][i] = b * m;
    coefs[2][i] = c * m;
    coefs[3][i] = (mP[i] - a * mR[i] - b * mG[i] - c * mB[i]) * m;
  }
  const total = moyenneFenetre(Float32Array.from(masse, (v) => v + 1e-4), L, H, r);
  return coefs.map((t) => {
    const m = moyenneFenetre(t, L, H, r);
    for (let i = 0; i < N; i++) m[i] /= total[i];
    return m;
  });
}

// Lecture bilinéaire, au pixel (x, y) de la photo, de tableaux réduits d'un
// facteur `s` : seuls les pixels du contour sont agrandis, pas toute la photo.
function lecteur(tableaux, L, H, s) {
  const valeurs = new Float64Array(tableaux.length);
  return (x, y) => {
    const fx = borner((x + 0.5) / s - 0.5, 0, L - 1);
    const fy = borner((y + 0.5) / s - 0.5, 0, H - 1);
    const x0 = fx | 0;
    const y0 = fy | 0;
    const u = fx - x0;
    const v = fy - y0;
    const a = y0 * L + x0;
    const b = x0 < L - 1 ? a + 1 : a;
    const bas = y0 < H - 1 ? L : 0;
    const pa = (1 - u) * (1 - v);
    const pb = u * (1 - v);
    const pc = (1 - u) * v;
    const pd = u * v;
    for (let k = 0; k < tableaux.length; k++) {
      const t = tableaux[k];
      valeurs[k] = t[a] * pa + t[b] * pb + t[a + bas] * pc + t[b + bas] * pd;
    }
    return valeurs;
  };
}

export const DECOR = 0;
export const ENFANT = 1;
export const A_DECIDER = 2;

// Trois zones d'après le modèle : enfant sûr, décor sûr, et entre les deux la
// bande où la photo décide — assez large vers l'extérieur pour y retrouver
// les mèches et les tresses que le modèle n'a pas vues.
export function classerPixels(masque, largeur, hauteur, unite) {
  const n = masque.length;
  const px = (fraction) => Math.max(1, Math.round(fraction * unite));
  // Au moins un pixel (dilatation) ou tous les pixels (érosion) de la fenêtre
  // atteignent le seuil : la moyenne d'un tableau de 0 et de 1 le dit.
  const part = (seuil, rayon) => {
    const t = new Float32Array(n);
    for (let i = 0; i < n; i++) t[i] = masque[i] >= seuil ? 1 : 0;
    return moyenneFenetre(t, largeur, hauteur, rayon);
  };
  const RIEN = 1e-6;
  const TOUT = 1 - 1e-6;
  const large = part(0.5, px(0.04));
  const hesitant = part(0.15, px(0.015));
  const coeur = part(0.5, px(0.012));
  const certain = part(0.9, px(0.006));
  const zones = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (certain[i] >= TOUT || (coeur[i] >= TOUT && masque[i] > 0.8)) zones[i] = ENFANT;
    else zones[i] = large[i] > RIEN || hesitant[i] > RIEN ? A_DECIDER : DECOR;
  }
  return zones;
}

// Oreilles : l'endroit le plus souvent coupé (petites, fines, de la couleur
// d'un mur de terre ou d'une porte). Le détecteur de visage en donne la
// position ; autour, on croit le modèle dès qu'il soupçonne l'enfant.
// → [{ x, y, rx, ry }] en pixels de la photo.
export function zonesOreilles(visage) {
  const points = visage?.points || [];
  if (points.length < 6) return [];
  const centre = visage.x + visage.w / 2;
  return [points[4], points[5]].map((p) => ({
    x: p.x + Math.sign(p.x - centre) * 0.07 * visage.w,
    y: p.y,
    rx: 0.13 * visage.w,
    ry: 0.2 * visage.h,
  }));
}

// Part d'enfant sûr autour de chaque pixel : 1 contre l'enfant ou à
// l'intérieur, 0 à l'écart. Loin de lui, une simple hésitation du modèle est
// le plus souvent un reste de décor (mur brun derrière une peau brune).
export function entourageEnfant(zones, largeur, hauteur, unite) {
  const enfant = Float32Array.from(zones, (z) => (z === ENFANT ? 1 : 0));
  const part = moyenneFenetre(enfant, largeur, hauteur, Math.max(1, Math.round(0.05 * unite)));
  for (let i = 0; i < part.length; i++) part[i] = lisser(0.05, 0.4, part[i]);
  return part;
}

const DIRECTIONS = Array.from({ length: 10 }, (_, k) => {
  const angle = (k * Math.PI) / 5;
  return [Math.cos(angle), Math.sin(angle)];
});

// Opacité des pixels à décider. Dans dix directions, on relève les couleurs
// sûres les plus proches ; le couple (enfant, décor) qui explique le mieux la
// couleur du pixel donne sa part d'enfant. Quand enfant et décor se
// ressemblent trop, ou qu'aucun couple n'explique la couleur, l'avis du
// modèle l'emporte, d'autant plus exigeant qu'on s'éloigne de l'enfant.
// → { opacites, fiabilite }, de la taille du masque réduit.
export function estimerOpacites(masque, zones, reduit, unite, entourage) {
  const { R, G, B, largeur: L, hauteur: H } = reduit;
  const N = L * H;
  const opacites = new Float32Array(N);
  const fiabilite = new Float32Array(N);
  const portee = Math.max(4, Math.round(0.16 * unite));
  const retrait = Math.max(1, Math.round(0.008 * unite));
  const MAX = 2 * DIRECTIONS.length;
  // Relevés : quatre nombres chacun (rouge, vert, bleu, éloignement).
  const enfants = new Float64Array(4 * MAX);
  const decors = new Float64Array(4 * MAX);
  const relever = (liste, rang, j, t) => {
    const k = 4 * rang;
    liste[k] = R[j];
    liste[k + 1] = G[j];
    liste[k + 2] = B[j];
    liste[k + 3] = (0.002 * t) / portee;
    return rang + 1;
  };
  const pasX = DIRECTIONS.map(([dx]) => Int32Array.from({ length: portee + retrait + 1 }, (_, t) => Math.round(dx * t)));
  const pasY = DIRECTIONS.map(([, dy]) => Int32Array.from({ length: portee + retrait + 1 }, (_, t) => Math.round(dy * t)));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < L; x++) {
      const i = y * L + x;
      if (zones[i] !== A_DECIDER) { opacites[i] = zones[i]; fiabilite[i] = 1; continue; }
      const avis = masque[i];
      let nE = 0;
      let nD = 0;
      for (let k = 0; k < DIRECTIONS.length; k++) {
        const dx = pasX[k];
        const dy = pasY[k];
        let vuE = false;
        let vuD = false;
        for (let t = 1; t <= portee && !(vuE && vuD); t++) {
          const X = x + dx[t];
          const Y = y + dy[t];
          if (X < 0 || Y < 0 || X >= L || Y >= H) break;
          const j = Y * L + X;
          const zone = zones[j];
          if (zone === A_DECIDER || (zone === ENFANT ? vuE : vuD)) continue;
          // Deux relevés : au bord de la zone sûre, puis un peu plus loin.
          const X2 = x + dx[t + retrait];
          const Y2 = y + dy[t + retrait];
          const j2 = X2 >= 0 && Y2 >= 0 && X2 < L && Y2 < H ? Y2 * L + X2 : j;
          const aussi = j2 !== j && zones[j2] === zone;
          if (zone === ENFANT) {
            vuE = true;
            nE = relever(enfants, nE, j, t);
            if (aussi) nE = relever(enfants, nE, j2, t + retrait);
          } else {
            vuD = true;
            nD = relever(decors, nD, j, t);
            if (aussi) nD = relever(decors, nD, j2, t + retrait);
          }
        }
      }
      const isole = 1 - entourage[i];
      const parModele = lisser(0.3 + 0.12 * isole, 0.7 + 0.08 * isole, avis);
      if (!nE || !nD) { opacites[i] = parModele; fiabilite[i] = 0.1; continue; }
      const r = R[i];
      const g = G[i];
      const b = B[i];
      let cout = Infinity;
      let part = avis;
      let ecart = 0;
      let reste = 0;
      // Écart de couleur des deux couples les plus proches : s'il est faible,
      // le décor contient les couleurs de l'enfant.
      let proche = Infinity;
      let second = Infinity;
      for (let u = 0; u < 4 * nE; u += 4) {
        const eR = enfants[u];
        const eG = enfants[u + 1];
        const eB = enfants[u + 2];
        const loin = enfants[u + 3];
        for (let v = 0; v < 4 * nD; v += 4) {
          const dR = eR - decors[v];
          const dG = eG - decors[v + 1];
          const dB = eB - decors[v + 2];
          const d2 = dR * dR + dG * dG + dB * dB + 1e-4;
          if (d2 < proche) { second = proche; proche = d2; } else if (d2 < second) second = d2;
          const pR = r - decors[v];
          const pG = g - decors[v + 1];
          const pB = b - decors[v + 2];
          const brute = (pR * dR + pG * dG + pB * dB) / d2;
          const a = brute < 0 ? 0 : brute > 1 ? 1 : brute;
          const qR = pR - a * dR;
          const qG = pG - a * dG;
          const qB = pB - a * dB;
          const q = qR * qR + qG * qG + qB * qB;
          const c = q + (a < avis ? 0.06 : 0.02) * (a - avis) * (a - avis) + loin + decors[v + 3] + 2e-4 / d2;
          if (c < cout) {
            cout = c;
            part = a;
            ecart = d2;
            // Au-delà de la couleur de l'enfant, à l'opposé du décor (tresse
            // noire contre une joue, devant un mur clair) : rien d'inexpliqué.
            reste = brute > 1 ? (q - (brute - 1) ** 2 * d2) / (brute * brute) : q;
          }
        }
      }
      // Couleurs assez distinctes, et qui expliquent bien celle du pixel.
      const nettete = lisser(0.004, 0.06, ecart) * lisser(0.001, 0.02, second) * Math.exp(-20 * reste);
      opacites[i] = nettete * part + (1 - nettete) * parModele;
      fiabilite[i] = 0.1 + 0.9 * nettete;
    }
  }
  return { opacites, fiabilite };
}

// Garde-fous, EN PLACE sur `opacites` : un fil, une ombre, une tache du mur
// ne devient pas l'enfant parce qu'il en a la couleur ; et l'enfant n'est
// jamais troué (boucle d'oreille, oreille de la couleur du décor).
export function corrigerOpacites(opacites, masque, zones, entourage, largeur, hauteur, unite, oreilles = []) {
  const n = opacites.length;
  const px = (fraction) => Math.max(1, Math.round(fraction * unite));
  // Plus forte présence de l'enfant aux alentours, selon le modèle (valeur
  // floue par nature : calculée en définition encore réduite).
  const petit = reduire(masque, largeur, hauteur, 3);
  const alentour = redimensionnerMasque(
    filtreExtremum(petit.valeurs, petit.largeur, petit.hauteur, Math.max(1, Math.round(px(0.015) / 3)), true),
    petit.largeur, petit.hauteur, largeur, hauteur);
  for (let i = 0; i < n; i++) {
    if (zones[i] !== A_DECIDER) continue;
    // Là où le modèle ne soupçonne personne, il faut une couleur franche.
    const bas = 0.1 + 0.4 * (1 - lisser(0.03, 0.4, alentour[i]));
    const isole = 1 - entourage[i];
    opacites[i] = Math.max(lisser(bas, 0.92, opacites[i]), lisser(0.4 + 0.25 * isole, 0.7 + 0.15 * isole, masque[i]));
  }
  for (const o of oreilles) {
    const x0 = Math.max(0, Math.floor(o.x - o.rx));
    const x1 = Math.min(largeur - 1, Math.ceil(o.x + o.rx));
    const y1 = Math.min(hauteur - 1, Math.ceil(o.y + o.ry));
    for (let y = Math.max(0, Math.floor(o.y - o.ry)); y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = ((x - o.x) / o.rx) ** 2 + ((y - o.y) / o.ry) ** 2;
        const i = y * largeur + x;
        if (d < 1 && zones[i] === A_DECIDER) {
          opacites[i] = Math.max(opacites[i], lisser(0.2, 0.5, masque[i]) * lisser(1, 0.6, d));
        }
      }
    }
  }
  // Ce qui n'est pas relié à l'enfant est du décor.
  const relie = new Float32Array(n);
  const pile = new Int32Array(n);
  let taille = 0;
  for (let i = 0; i < n; i++) if (zones[i] === ENFANT) { relie[i] = 1; pile[taille++] = i; }
  const visiter = (j) => { if (!relie[j] && opacites[j] > 0.35) { relie[j] = 1; pile[taille++] = j; } };
  while (taille) {
    const i = pile[--taille];
    const x = i % largeur;
    if (x > 0) visiter(i - 1);
    if (x < largeur - 1) visiter(i + 1);
    if (i >= largeur) visiter(i - largeur);
    if (i < n - largeur) visiter(i + largeur);
  }
  // Transition : une mèche se termine en s'estompant, pas d'un coup.
  const bord = moyenneFenetre(relie, largeur, hauteur, px(0.006));
  for (let i = 0; i < n; i++) if (!relie[i]) opacites[i] *= Math.min(1, 3 * bord[i]);
  return opacites;
}

// Échelle du masque final (« niveaux ») : de NIVEAU_DECOR à NIVEAU_ENFANT,
// l'opacité calculée ; en dessous et au-dessus, l'avis du modèle, gardé pour
// le curseur « Contour » — « large » peut ainsi rappeler une mèche effacée,
// « serré » retirer un reste de décor.
export const NIVEAU_DECOR = 0.2;
export const NIVEAU_ENFANT = 0.8;
export const niveau = (opacite, avis) => (
  opacite <= 0 ? NIVEAU_DECOR * avis
    : opacite >= 1 ? NIVEAU_ENFANT + (1 - NIVEAU_ENFANT) * avis
      : NIVEAU_DECOR + (NIVEAU_ENFANT - NIVEAU_DECOR) * opacite);
export const opaciteDuNiveau = (v) => borner((v - NIVEAU_DECOR) / (NIVEAU_ENFANT - NIVEAU_DECOR), 0, 1);

// Définition de calcul : la tête d'une photo de carte fait 768 pixels de
// large ; au-delà de ~400, le calcul n'ajoute rien que le filtre guidé ne
// retrouve dans la photo.
const LARGEUR_CALCUL = 320;

// Masque brut du modèle (à la taille de la photo) → niveaux. `visage` : celui
// de photo-framing, s'il est connu — il donne l'échelle de la tête (un enfant
// photographié en pied a des oreilles de quelques pixels) et les oreilles.
export function niveauxContour(brut, pixels, largeur, hauteur, visage = null) {
  // Photo de carte : le visage occupe 56 % de la largeur (COMPOSITION).
  const tete = visage ? borner(visage.w / 0.56, largeur * 0.2, largeur * 1.3) : largeur;
  const s = Math.max(1, Math.round(Math.max(largeur, hauteur * 0.75) / LARGEUR_CALCUL));
  const unite = tete / s;
  const reduit = reduireCouleurs(pixels, largeur, hauteur, s);
  const { largeur: L, hauteur: H } = reduit;
  const masque = reduire(brut, largeur, hauteur, s).valeurs;
  const zones = classerPixels(masque, L, H, unite);
  const entourage = entourageEnfant(zones, L, H, unite);
  const { opacites, fiabilite } = estimerOpacites(masque, zones, reduit, unite, entourage);
  const oreilles = zonesOreilles(visage).map((o) => ({ x: o.x / s, y: o.y / s, rx: o.rx / s, ry: o.ry / s }));
  corrigerOpacites(opacites, masque, zones, entourage, L, H, unite, oreilles);
  const coefs = relationCouleurs(opacites, fiabilite, reduit, 0.01 * unite);
  const bande = Float32Array.from(zones, (z) => (z === A_DECIDER ? 1 : 0));
  const enfant = Float32Array.from(zones, (z) => (z === ENFANT ? 1 : 0));
  // Cases réduites dont le voisinage touche la bande ; ailleurs, la réponse
  // est déjà connue : 0 ou 1.
  const touche = moyenneFenetre(bande, L, H, 1);
  const lire = lecteur([...coefs, bande, enfant], L, H, s);
  const sortie = new Float32Array(brut.length);
  for (let y = 0, i = 0, p = 0; y < hauteur; y++) {
    const ligne = ((y / s) | 0) * L;
    for (let x = 0; x < largeur; x++, i++, p += 4) {
      const j = ligne + ((x / s) | 0);
      if (touche[j] < 1e-6) { sortie[i] = niveau(zones[j], brut[i]); continue; }
      const v = lire(x, y);
      const fin = borner((v[0] * pixels[p] + v[1] * pixels[p + 1] + v[2] * pixels[p + 2]) / 255 + v[3], 0, 1);
      const k = Math.min(1, 2 * v[4]);
      const a = k * fin + (1 - k) * (v[5] > 0.5 ? 1 : 0);
      sortie[i] = niveau(a < 0.02 ? 0 : a > 0.98 ? 1 : a, brut[i]);
    }
  }
  return sortie;
}

// Couleurs de l'enfant SANS le décor qui s'y mêle sur les bords (un cheveu
// photographié devant un mur rose est à moitié rose) : sans cela, le contour
// garde un liseré de l'ancien fond. Modifie `pixels` (RGBA) EN PLACE, dans la
// bande du contour seulement.
export function nettoyerBords(pixels, niveaux, largeur, hauteur) {
  const s = Math.max(1, Math.round(Math.max(largeur, hauteur * 0.75) / 256));
  const opacites = Float32Array.from(niveaux, opaciteDuNiveau);
  const a = reduire(opacites, largeur, hauteur, s).valeurs;
  const { R, G, B, largeur: L, hauteur: H } = reduireCouleurs(pixels, largeur, hauteur, s);
  const r = Math.max(2, Math.round((0.012 * largeur) / s));
  const N = L * H;
  // Couleur moyenne de l'enfant et du décor autour de chaque point, tirée
  // des pixels francs, les autres ne comptant qu'à défaut.
  const locales = (poids) => {
    const masse = moyenneFenetre(poids, L, H, r);
    return [R, G, B].map((canal) => {
      const t = new Float32Array(N);
      for (let i = 0; i < N; i++) t[i] = canal[i] * poids[i];
      const m = moyenneFenetre(t, L, H, r);
      for (let i = 0; i < N; i++) m[i] = (255 * m[i]) / (masse[i] + 1e-9);
      return m;
    });
  };
  const enfant = locales(Float32Array.from(a, (v) => 4 * Math.max(0, v - 0.5) ** 2 + 1e-4 * v + 1e-7));
  const decor = locales(Float32Array.from(a, (v) => 4 * Math.max(0, 0.5 - v) ** 2 + 1e-4 * (1 - v) + 1e-7));
  const lire = lecteur([...enfant, ...decor], L, H, s);
  for (let y = 0, i = 0; y < hauteur; y++) {
    for (let x = 0; x < largeur; x++, i++) {
      const o = opacites[i];
      if (o >= 0.98 || o <= 0) continue;
      const v = lire(x, y);
      const k = lisser(0.98, 0.7, o);
      for (let c = 0; c < 3; c++) {
        // Couleur observée = part d'enfant + part de décor : on retire la seconde.
        const vue = pixels[4 * i + c];
        const propre = borner(v[c] + o * (vue - o * v[c] - (1 - o) * v[c + 3]), 0, 255);
        pixels[4 * i + c] = Math.round(vue * (1 - k) + propre * k);
      }
    }
  }
  return pixels;
}
