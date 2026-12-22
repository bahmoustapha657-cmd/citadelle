-- 20261219164500_photos_liste_fermee.sql
-- Pourquoi : la règle de lecture de l'espace « photos » s'aligne sur les
-- règles d'envoi, de remplacement et de suppression — le personnel, dans le
-- dossier de SON école.
--
-- Rien ne change à l'écran ni sur les documents imprimés : les images
-- s'affichent par leur adresse publique, qui ne passe pas par cette règle.
-- Le personnel en a besoin pour remplacer ou supprimer un fichier.
--
-- ⚠️ À déployer AVANT (ou avec) 20261219165400_tableau_bord_etat.sql : la
-- production refuse une migration plus ancienne que la dernière appliquée.

drop policy if exists photos_lecture on storage.objects;
create policy photos_lecture on storage.objects for select to authenticated
  using (
    bucket_id = 'photos'
    and public.is_staff()
    and (storage.foldername(name))[1]
        = (select e.code from public.ecoles e where e.id = public.auth_ecole_id())
  );
