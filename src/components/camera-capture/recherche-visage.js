// Visage principal d'une photo déjà prise (null si aucun). Même détecteur
// qu'à la prise de vue, chargé à la demande ; la photo entière d'abord, puis
// par carrés (zonesRecherche) pour un enfant photographié de loin. Sert à
// « Centrer le visage » (rendu-retouche.js) et au détourage (detourage.js).
import { dessinerPourAnalyse, libererCanvas } from "./photo-capture";
import { versVisages, visagePrincipal } from "./photo-framing";
import { zonesRecherche } from "./retouche";

export async function trouverVisage(image) {
  const { chargerDetecteurVisage } = await import("./face-detector");
  const detecteur = await chargerDetecteurVisage();
  const analyse = document.createElement("canvas");
  try {
    for (const zones of zonesRecherche(image.width, image.height)) {
      const visages = zones.flatMap((zone) => {
        dessinerPourAnalyse(image, zone, analyse);
        return versVisages(detecteur.detecter(analyse), {
          largeurAnalyse: analyse.width, hauteurAnalyse: analyse.height, zone,
        });
      });
      const { principal } = visagePrincipal(visages);
      if (principal) return principal;
    }
    return null;
  } finally {
    libererCanvas(analyse);
  }
}
