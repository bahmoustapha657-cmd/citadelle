// Flash de la prise de photo : lampe du téléphone, écran blanc, ou rien.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contraintesLampe, typeFlash } from "../src/components/camera-capture/flash.js";

test("type de flash : lampe, écran face au visage, ou absent", () => {
  assert.equal(typeFlash({ torch: true }, "environment"), "lampe");
  assert.equal(typeFlash({ torch: [false, true] }, "environment"), "lampe");
  assert.equal(typeFlash({ torch: false }, "environment"), "absent");
  assert.equal(typeFlash({}, "user"), "ecran");
  // Webcam d'ordinateur : aucune orientation déclarée, elle fait face à l'écran.
  assert.equal(typeFlash({}, undefined), "ecran");
  assert.equal(typeFlash(), "ecran");
});

test("allumer la lampe garde la mise au point continue", () => {
  assert.deepEqual(contraintesLampe({ torch: true, focusMode: ["manual", "continuous"] }, true),
    { advanced: [{ torch: true, focusMode: "continuous" }] });
  assert.deepEqual(contraintesLampe({ torch: true }, false), { advanced: [{ torch: false }] });
});

test("photo d'élève : bouton flash à l'écran, lampe en pause pendant la vérification", () => {
  const vue = readFileSync("src/components/CameraCapture.jsx", "utf8");
  assert.match(vue, /<BoutonFlash /);
  assert.match(vue, /useCameraCapture\(\{ flashEnPause: !!revue \}\)/);
});
