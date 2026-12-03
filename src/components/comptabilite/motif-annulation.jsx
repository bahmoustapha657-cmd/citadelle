import { createRoot } from "react-dom/client";
import i18n from "../../i18n";
import { FenetreMotif } from "./FenetreMotif";

// Demande le motif d'un décochage / retrait d'encaissement (cf.
// FenetreMotif). Appelée depuis payment-actions, hors React : rendu
// impératif, la promesse rend { motif, explication } ou null si l'on annule.
// `motifs` : ceux que l'on peut choisir (par défaut, tous).
export function demanderMotifAnnulation({ titre = i18n.t("accounting.reason.defaultTitle"), message = "", motifs } = {}) {
  return new Promise((resolve) => {
    const hote = document.createElement("div");
    document.body.appendChild(hote);
    const racine = createRoot(hote);
    const fin = (resultat) => {
      racine.unmount();
      hote.remove();
      resolve(resultat);
    };
    racine.render(<FenetreMotif titre={titre} message={message} motifs={motifs} fin={fin} />);
  });
}
