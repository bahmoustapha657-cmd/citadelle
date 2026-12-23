import { useTranslation } from "react-i18next";
import { C } from "../../../constants";
import { Badge, Btn, Card, Chargement, TD, THead, TR } from "../../ui";
import { compteColor } from "../admin-helpers";
import { niveauCompte } from "./enseignants-niveaux";
import { useMessagerie } from "../../messagerie/messagerie-contexte";
import { COULEURS_PRESENCE, libellePresence } from "../../messagerie/messagerie-logic";

// Classe(s) d'un enseignant (enseignants-niveaux.js). Au secondaire, la
// matière du compte suit : c'est elle, avec la classe, qui dit ce qu'il note.
function ClassesEnseignant({ compte, affectation, t }) {
  const { etat = "inconnu", classes = [] } = affectation || {};
  if (etat === "inactif" || etat === "inconnu") return <span style={{fontSize:11,color:"#9ca3af"}}>{etat === "inconnu" ? "…" : "—"}</span>;
  const matiere = niveauCompte(compte) === "secondaire" ? compte.matiere : "";
  return (
    <div style={{display:"flex",gap:4,flexWrap:"wrap",alignItems:"center",minWidth:140}}>
      {etat === "ok" && classes.map((nom) => <Badge key={nom} color="blue">{nom}</Badge>)}
      {etat === "aucune" && <Badge color="amber">{t("comptesPostes.enseignants.aucuneClasse")}</Badge>}
      {etat === "introuvable" && <Badge color="amber">{t("comptesPostes.enseignants.classeIntrouvable", { classe: classes.join(", ") })}</Badge>}
      {matiere && <span style={{flexBasis:"100%",fontSize:11,color:"#6b7280",textAlign:"start"}}>{matiere}</span>}
    </div>
  );
}

// Tableau des comptes de l'école avec action de réinitialisation du mot
// de passe (selon les droits de l'utilisateur courant). Plus de colonne
// « 🔒 Sécurisé » identique sur chaque ligne : la colonne « Mot de passe »
// porte directement le bouton.
// Colonne « Accès » (Direction seulement) : désactiver le compte d'un
// enseignant parti, ou le réactiver (activation-compte.js).
// Colonne « Classe », juste après le nom (visible sur un téléphone sans faire
// défiler) : seulement avec `affectations` (Map compte → classes),
// pour les blocs d'enseignants, déjà titrés par niveau. Ailleurs, le rôle d'un
// enseignant porte son niveau : « Enseignant · Primaire ».
export function ComptesTable({
  comptes, chargement, initEnCours, peutResetCompte, setForm, setModal,
  peutDesactiver = false, actionAcces = () => null, basculerActivation, activationEnCours = null,
  affectations = null,
}) {
  const { t, i18n } = useTranslation();
  // Présence (messagerie) : personnel et enseignants ; rien pour les parents.
  const presences = useMessagerie()?.presences;
  if (chargement || initEnCours) return <Chargement/>;
  const dateDesactivation = (c) => (c.desactiveLe
    ? t("comptesPostes.comptes.desactiveLe", { date: new Date(c.desactiveLe).toLocaleDateString(i18n.language) })
    : undefined);
  return (
    <Card>
      <div className="lc-sticky-wrap" style={affectations ? {minHeight:0} : undefined}><table className="lc-sticky-table" data-fix-left="1">
        <THead cols={["Utilisateur", ...(affectations ? [t("comptesPostes.enseignants.colonneClasse")] : []), "Login","Rôle","Connexion","Mot de passe", ...(peutDesactiver ? [t("comptesPostes.comptes.acces")] : [])]}/>
        <tbody>
          {comptes.map((c,i)=>{
            const reserve = !peutResetCompte(c.role);
            const acces = peutDesactiver ? actionAcces(c) : null;
            const nom = c.nom || c.login;
            return (
            <TR key={c._id||i}>
              <TD bold>{c.nom}</TD>
              {affectations && <TD><ClassesEnseignant compte={c} affectation={affectations.get(c._id)} t={t}/></TD>}
              <TD><span dir="ltr" style={{fontFamily:"monospace",background:"#e0ebf8",padding:"2px 8px",borderRadius:4,fontSize:12,color:C.blue,whiteSpace:"nowrap"}}>{c.login}</span></TD>
              <TD><div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}><Badge color={compteColor(c.role)}>{c.role === "enseignant" && !affectations ? `${c.label || ""} · ${t(`comptesPostes.enseignants.niveaux.${niveauCompte(c)}`)}` : c.label}</Badge>{c.statut && c.statut!=="Actif" && <span title={dateDesactivation(c)}><Badge color="gray">Inactif</Badge></span>}</div></TD>
              <TD>
                {(() => {
                  const p = presences?.get(c._id);
                  const libelle = libellePresence(p);
                  if (!libelle) return <span style={{fontSize:11,color:"#9ca3af"}}>—</span>;
                  const couleur = COULEURS_PRESENCE[p.etat];
                  return (
                    <span style={{display:"inline-flex",alignItems:"center",gap:6,fontSize:12,fontWeight:couleur?700:500,color:couleur?"#065f46":"#6b7280",whiteSpace:"nowrap"}}>
                      <span style={{width:9,height:9,borderRadius:"50%",background:couleur||"#d1d5db",flexShrink:0}}/>
                      {libelle}
                    </span>
                  );
                })()}
              </TD>
              <TD>
                {c._id && (reserve
                  ? <span title="Seule la Direction Générale peut réinitialiser ce compte" style={{fontSize:11,color:"#6b7280",fontStyle:"italic"}}>🛡️ Réservé Direction</span>
                  : <Btn sm onClick={()=>{setForm({...c,mdp:""});setModal("mdp");}} title={`Donner un nouveau mot de passe à ${c.nom || c.login}`}>🔑 Réinitialiser</Btn>
                )}
              </TD>
              {peutDesactiver && (
                <TD>
                  {acces ? (
                    <Btn sm v={acces === "desactiver" ? "ghost" : "success"} disabled={!!activationEnCours}
                      onClick={() => basculerActivation(c)}
                      title={t(acces === "desactiver" ? "comptesPostes.comptes.desactiverTitre" : "comptesPostes.comptes.reactiverTitre", { nom })}>
                      {activationEnCours === c._id ? "…" : t(acces === "desactiver" ? "comptesPostes.comptes.desactiver" : "comptesPostes.comptes.reactiver")}
                    </Btn>
                  ) : <span style={{fontSize:11,color:"#9ca3af"}}>—</span>}
                </TD>
              )}
            </TR>
            );
          })}
        </tbody>
      </table></div>
    </Card>
  );
}
