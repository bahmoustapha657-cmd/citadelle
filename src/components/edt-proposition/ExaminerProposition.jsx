import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { C } from "../../constants";
import { Btn, Modale, Textarea } from "../ui";
import { notifierProposition, renvoyerProposition, validerProposition } from "../../backend/propositions-edt-supabase";
import {
  creneauSimple, creneauxEnConflit, debutDeJournee, intervenantsPrisAilleurs, matieresDeLaClasse, memesCreneaux, separerCreneaux, trierCreneaux,
} from "../../propositions-edt";
import { titulaireDeClasse } from "../ecole/edt/edt-titulaire";
import { quandLu } from "../../absences-annoncees";
import { localeCourante } from "../../i18n";
import { EditeurSemaine } from "./EditeurSemaine";
import { messageEchec } from "./use-propositions-edt";

const alerte = { background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", borderRadius: 10, padding: "9px 13px", fontSize: 13, lineHeight: 1.5, marginBottom: 12 };

// Le directeur examine la proposition d'un maître : il valide, corrige
// lui-même, ou renvoie avec un motif. Les heures des intervenants (🔒) sont
// celles de l'emploi du temps officiel : elles restent en place.
export function ExaminerProposition({ proposition, section, classes, ens, emplois, matieres, jours, toast, fermer, fini, recharger }) {
  const { t } = useTranslation();
  const { classe } = proposition;
  const titulaire = titulaireDeClasse(classe, ens, classes) || proposition.auteurNom;
  const { bloques, remplacables } = useMemo(
    () => separerCreneaux(emplois.filter((e) => e.classe === classe), titulaire, ens),
    [emplois, classe, titulaire, ens],
  );
  const [creneaux, setCreneaux] = useState(proposition.creneaux);
  const [vue, setVue] = useState("propose"); // propose | corrige | actuel
  const [renvoi, setRenvoi] = useState(null); // motif en cours de saisie, null sinon
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  const corrige = !memesCreneaux(creneaux, proposition.creneaux);
  const conflits = creneauxEnConflit(creneaux, bloques);
  const ailleurs = intervenantsPrisAilleurs(bloques, emplois, classe);
  const actuels = trierCreneaux(remplacables.map(creneauSimple));
  const moment = (c) => `${t(`weekdays.${c.jour}`, c.jour)} ${c.heureDebut}`;

  const decider = async (action, succes, notification) => {
    setEnCours(true);
    setErreur("");
    try {
      await action();
      toast?.(succes, "success");
      notifierProposition(proposition._id, notification);
      fini();
    } catch (e) {
      setErreur(messageEchec(e, t));
      recharger();
      setEnCours(false);
    }
  };
  const valider = () => decider(
    () => validerProposition(proposition, { creneaux, titulaire, remplacables }),
    t("edtProposition.valideToast", { classe }),
    { titre: `✅ ${t("edtProposition.pushValideTitre")}`, corps: t(corrige ? "edtProposition.pushValideCorrige" : "edtProposition.pushValideCorps", { classe }) },
  );
  const renvoyer = () => decider(
    () => renvoyerProposition(proposition, renvoi.trim()),
    t("edtProposition.renvoyeToast", { nom: proposition.auteurNom }),
    { titre: `↩️ ${t("edtProposition.pushRenvoiTitre")}`, corps: `${classe} : ${renvoi.trim()}` },
  );

  const vues = [["propose", "👁️"], ["corrige", "✏️"], ...(actuels.length ? [["actuel", "🗓️"]] : [])];
  return (
    <Modale large titre={t("edtProposition.examinerTitre", { classe })} fermer={fermer}>
      <p style={{ margin: "0 0 10px", fontSize: 13, textAlign: "start" }}>
        {t("edtProposition.proposePar", { nom: proposition.auteurNom, quand: quandLu(proposition.envoyeLe, localeCourante()) })}
        {proposition.message && <span style={{ display: "block", marginTop: 4, fontStyle: "italic", whiteSpace: "pre-wrap" }}>« {proposition.message} »</span>}
      </p>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        {vues.map(([id, icone]) => <Btn key={id} sm v={vue === id ? "primary" : "ghost"} onClick={() => setVue(id)}>{icone} {t(`edtProposition.vues.${id}`)}</Btn>)}
      </div>
      <EditeurSemaine key={vue} creneaux={vue === "actuel" ? actuels : creneaux} changer={setCreneaux} lecture={vue !== "corrige"}
        bloques={bloques} jours={jours} matieres={matieresDeLaClasse(matieres, classe)} debutJournee={debutDeJournee(emplois, ens, classes)}
        dureeDepart={section === "prescolaire" ? 30 : 60} c1={C.blue} />

      <div style={{ marginTop: 14, textAlign: "start" }}>
        {conflits.length > 0 && <div role="alert" style={alerte}>⚠️ {t("edtProposition.conflitsDirecteur", { liste: conflits.map((c) => `${moment(c)} ${c.matiere}`).join(", ") })}</div>}
        {ailleurs.length > 0 && (
          <div style={{ ...alerte, background: "#fffbeb", borderColor: "#fcd34d", color: "#92400e" }}>
            ⚠️ {t("edtProposition.prisAilleurs", { liste: ailleurs.map((x) => `${x.enseignant} — ${moment(x)} (${x.classe})`).join(", ") })}
          </div>
        )}
        {erreur && <div role="alert" style={alerte}>⚠️ {erreur}</div>}
        {renvoi === null ? (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Btn v="success" disabled={enCours || conflits.length > 0} onClick={valider}>✅ {t(corrige ? "edtProposition.validerCorrige" : "edtProposition.valider")}</Btn>
            <Btn v="ghost" disabled={enCours} onClick={() => setRenvoi("")}>↩️ {t("edtProposition.renvoyer")}</Btn>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Textarea label={t("edtProposition.motif", { nom: proposition.auteurNom })} value={renvoi} maxLength={500} autoFocus
              placeholder={t("edtProposition.motifExemple")} onChange={(e) => setRenvoi(e.target.value)} />
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <Btn v="amber" disabled={enCours || !renvoi.trim()} onClick={renvoyer}>↩️ {t("edtProposition.renvoyerOk")}</Btn>
              <Btn v="ghost" disabled={enCours} onClick={() => setRenvoi(null)}>{t("common.cancel")}</Btn>
            </div>
          </div>
        )}
      </div>
    </Modale>
  );
}
