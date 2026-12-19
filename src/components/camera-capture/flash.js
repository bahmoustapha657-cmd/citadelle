// Flash de la prise de photo, déduit de la caméra ouverte. Module PUR
// (testé par tests/flash-photo.test.js).
//
// Le navigateur ne déclenche pas un éclair comme l'appareil photo du
// téléphone : il allume la lampe (`torch`) de la piste vidéo. Elle reste donc
// allumée pendant le cadrage. C'est un avantage ici : l'exposition et la mise
// au point ont le temps de s'y adapter, et l'aperçu montre la photo qu'on aura.
import { aLampe } from "../verif-qr/reglages-camera-qr.js";

export const CLE_FLASH = "edugest_camera_flash";

// "lampe"  : la caméra a une lampe (arrière d'un téléphone, en général) ;
// "ecran"  : pas de lampe, mais la caméra fait face à l'écran (webcam, caméra
//            avant) : un écran tout blanc éclaire le visage ;
// "absent" : caméra arrière sans lampe, rien à allumer.
export function typeFlash(capacites = {}, facingMode = "") {
  if (aLampe(capacites)) return "lampe";
  return facingMode === "environment" ? "absent" : "ecran";
}

// applyConstraints REMPLACE les réglages précédents : la mise au point
// continue est redemandée avec la lampe, sinon l'allumer la ferait perdre.
export function contraintesLampe(capacites = {}, allumee = false) {
  const modes = Array.isArray(capacites?.focusMode) ? capacites.focusMode : [];
  return {
    advanced: [{ torch: Boolean(allumee), ...(modes.includes("continuous") ? { focusMode: "continuous" } : {}) }],
  };
}
