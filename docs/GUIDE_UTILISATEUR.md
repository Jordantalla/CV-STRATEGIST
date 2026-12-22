# Guide d'utilisation de CV Strategist

CV Strategist sert à préparer plusieurs CV à partir d'un seul profil, puis à suivre vos candidatures. Vous saisissez votre parcours une fois, puis vous choisissez ce que chaque CV montre. L'application fonctionne sans Internet, sans compte et sans intelligence artificielle.

## Installer

Il faut Windows 10 ou 11, 64 bits.

1. Lancez `CV Strategist_0.5.1_x64-setup.exe`. Les droits d'administrateur ne sont pas nécessaires.
2. Windows peut afficher « Windows a protégé votre ordinateur » : l'installateur n'est pas signé. Vérifiez que le fichier vient bien de la source prévue, puis cliquez sur **Informations complémentaires** et **Exécuter quand même**. Sur un ordinateur d'entreprise, l'installation peut être bloquée.
3. Ouvrez **CV Strategist** depuis le menu Démarrer.

Si WebView2, un composant de Microsoft, est absent, l'installateur le télécharge : c'est le seul moment où Internet peut être nécessaire.

**Mettre à jour :** enregistrez une sauvegarde, fermez l'application, puis lancez le nouvel installateur. Vos données sont conservées. L'application ne cherche pas les mises à jour elle-même.

**Désinstaller :** Paramètres de Windows → Applications. Vos données restent sur l'ordinateur. Pour les effacer aussi, utilisez d'abord **Paramètres → Supprimer toutes mes données** dans l'application.

## Le tableau de bord

L'application s'ouvre sur le **Tableau de bord** : nombre de CV et de candidatures, candidatures en cours, entretiens obtenus, relances à faire. Chaque chiffre mène à la page qui l'explique ; « En cours », « Avec entretien » et « Relances à faire » ouvrent les candidatures déjà filtrées (**Voir toutes les candidatures** retire ce filtre).

La liste **À faire** reprend ce qui attend une action : relances dues, informations du profil à compléter, offres dont les exigences ne sont pas vérifiées, CV qui ont un problème au contrôle de structure, candidatures envoyées sans le CV noté.

**Compétences souvent demandées** et **Compétences à développer** se lisent dans les offres dont vous avez vérifié les exigences. Une compétence « à développer » est absente de votre profil : apprenez-la, ou ajoutez la preuve que vous l'avez déjà, mais ne l'écrivez pas sur un CV sans preuve.

Le tableau de bord est recalculé à chaque ouverture, d'après vos données ; il ne fait aucune estimation.

## Le parcours guidé

Le menu **Parcours guidé** déroule les neuf étapes d'une candidature : choisir le poste, le contrat, ajouter l'offre, l'analyser, examiner la correspondance, préparer le CV, le mettre en page, le contrôler, l'exporter. Choisissez l'offre suivie : chaque étape ouvre l'écran habituel, et la barre montre où vous en êtes.

Les étapes 1 à 4 et 6 se cochent seules, d'après ce que vous avez enregistré. Les autres, cochez **J'ai terminé l'étape** vous-même. Vous pouvez quitter et revenir quand vous voulez : tout est enregistré au fil de la saisie.

## Créer votre premier CV

1. **Remplissez votre profil** (menu **Profil**) : identité, formations, expériences, compétences, certifications, projets, langues. Vous avez déjà un CV ? **Importer un CV** lit un fichier PDF, Word ou texte, puis vous fait vérifier chaque élément avant de l'enregistrer. Les CV scannés (images) ne sont pas lus.
2. **Créez le CV** (menu **Mes CV**) : donnez-lui un titre, choisissez un modèle, puis partez de tout le profil ou d'un CV vide.
3. **Adaptez-le** : cochez les rubriques et les entrées à montrer, changez leur ordre, réglez la mise en page. L'aperçu correspond au PDF exporté.
4. **Lisez le contrôle ATS**, sous l'aperçu, et corrigez ce qui est signalé.
5. **Exportez** en PDF pour envoyer le CV, ou en Word pour le retoucher. La mise en page Word est proche du PDF, pas identique.

Les CV s'enregistrent automatiquement. Le profil, lui, s'enregistre avec son bouton. Si vous fermez l'application avec des modifications non enregistrées, elle vous demande confirmation.

### Quel modèle choisir ?

| Modèle | Pour quoi |
|---|---|
| ATS minimaliste | Le plus sûr pour les candidatures déposées en ligne |
| Professionnel moderne | Envoi direct à une personne ; les titres sont dans une marge |
| Étudiant / Junior | Tenir sur une page, formation et projets en tête |
| Technique / Ingénierie | Postes techniques : compétences et outils juste après la présentation |
| Management / GRC | Gouvernance, risques, conformité : expériences puis certifications |
| Expérience confirmée | Plusieurs années d'expérience : les expériences d'abord, l'organisme en tête |
| International | Candidature à l'étranger : ordre des CV anglophones, à utiliser avec un CV en anglais |

Chaque modèle propose un ordre de rubriques (**Ranger les rubriques dans cet ordre**) ; vous restez libre de le changer.

### Un CV en anglais

Dans **Mise en page**, choisissez **Langue du CV : Anglais**. L'application passe en anglais tout ce qui est fixe : titres de rubrique par défaut, mois, « Present », statuts, niveaux de langue. Un titre de rubrique que vous avez écrit vous-même n'est pas changé.

Vos textes, eux, ne sont jamais traduits : écrivez-les pour ce CV avec **Adapter pour ce CV** (intitulé, présentation, missions, et l'intitulé de chaque entrée). Un encadré compte ce qui est encore repris du profil, donc en français. Votre profil n'est pas modifié. L'application ne vérifie pas l'orthographe anglaise.

### Garder une trace de ce que vous avez envoyé

Dans l'écran du CV, **Enregistrer une version** fige son contenu, sa mise en page et son contrôle ATS. Une version ne change plus, même si vous modifiez votre profil. Pour décliner un CV, utilisez plutôt **Dupliquer ce CV**.

**Comparer** une version montre ce qui a changé depuis, ou entre deux versions : chaque différence est écrite « Ajouté », « Retiré » ou « Modifié ».

### Adapter un texte pour un seul CV

L'intitulé, la présentation, chaque mission et, sur un CV en anglais, l'intitulé de chaque entrée peuvent avoir un texte propre à un CV (**Adapter pour ce CV**), sans toucher au profil. Si le profil change ensuite, l'éditeur vous le signale.

## Comparer une offre à votre profil

1. **Ajoutez l'offre** (menu **Offres**) : collez le texte de l'annonce, ou importez un fichier PDF, Word ou texte.
2. **Vérifiez les exigences** : l'application propose ce que l'offre demande, avec la phrase d'où vient chaque exigence. Corrigez, retirez, ajoutez, puis cliquez sur **Enregistrer la vérification**. L'analyse peut oublier des exigences ou se tromper, surtout hors de l'informatique et de la cybersécurité.
3. **Comparer à mon profil** montre ce que votre profil couvre :

| Résultat | Signification |
|---|---|
| Directe | Votre profil montre où vous l'avez utilisée ou obtenue |
| Transférable | Vous utilisez un outil ou une méthode proche |
| Partielle | Connaissance ou niveau limité, formation en cours |
| À confirmer | Votre profil n'en dit pas assez pour juger |
| Absente | Aucune trace dans votre profil |

Une compétence sans justificatif reste « à confirmer » : rattachez-la à une expérience ou à un projet dans **Profil → Compétences**. Le rapport ne dit rien de vos chances d'être retenu, et il ne modifie ni votre profil ni vos CV.

Le rapport donne aussi un **score de compatibilité** sur 100, dont le calcul est détaillé à l'écran. Ce qui est seulement « à confirmer » ne rapporte rien. Vous pouvez régler le poids de chaque critère.

Si vous modifiez le texte d'une offre, l'application vous demande de vérifier à nouveau ses exigences.

### Préparer un CV pour cette offre

**Préparer le CV**, depuis la correspondance, propose un intitulé, des ajouts, un ordre et des retraits, chacun avec sa raison. Rien n'est appliqué sans votre accord. L'application n'ajoute que ce que votre profil prouve, et ne retire jamais un emploi, un stage ou une formation.

## Suivre vos candidatures

Le menu **Candidatures** garde la trace de chaque candidature : entreprise, poste, lien de l'offre, date d'envoi, statut, date de relance, prochaine action, lettre de motivation (collez son texte) et notes.

1. **Ajoutez une candidature**. Choisir une **Offre liée** remplit l'entreprise, le poste et le lieu.
2. **Notez le CV envoyé** : choisissez une version enregistrée du CV. Elle ne change plus ensuite : vous saurez toujours ce que vous avez envoyé. Si aucune version n'existe, ouvrez le CV et cliquez sur **Enregistrer une version**.
3. **Mettez à jour le statut** au fil des réponses. Chaque changement est daté dans l'**Historique**.

Deux vues : **Tableau**, avec des filtres (entreprise, poste, statut, dates), et **Kanban**, une colonne par statut. Dans le Kanban, changez le statut d'une carte en la glissant dans une autre colonne, ou avec sa liste **Statut**, à la souris ou au clavier.

Les relances du jour et en retard sont listées en haut de la page, avec « dépassée » ou « Aujourd'hui » écrit en toutes lettres.

**Ouvrir dans le navigateur**, dans les détails d'une candidature, ouvre le lien de l'offre dans votre navigateur. Seules les adresses web (http ou https) sont acceptées. L'application elle-même ne se connecte pas à Internet.

Supprimer une offre ou un CV ne supprime pas la candidature : elle garde ses informations, et une version de CV supprimée est signalée « (version supprimée) ».

## Comprendre le contrôle ATS

Un ATS est un logiciel qui lit et trie les candidatures. Le contrôle vérifie que votre CV est facile à lire pour ce type de logiciel : coordonnées, rubriques, titres, dates, texte du PDF.

Trois notes séparées, jamais additionnées :

- **Structure** : part de 100 et baisse à chaque problème trouvé.
- **Mots-clés**, une fois l'offre choisie : part des termes de l'offre écrits sur le CV. Un terme absent est classé « à ajouter » seulement si votre profil le prouve ; sinon, c'est un manque réel, à ne pas écrire.
- **Rédaction** : répétitions, phrases trop longues, formules vagues, ponctuation. **L'orthographe et la grammaire ne sont pas vérifiées** : relisez-vous.

Ces notes ne sont ni le score d'un ATS réel, ni une chance d'être embauché. **Le logiciel ne peut pas garantir le passage de tous les ATS.** Chaque recruteur utilise ses propres outils et réglages.

## Sauvegarder

Vos données n'existent que sur cet ordinateur : s'il tombe en panne, elles sont perdues sans sauvegarde.

1. Allez dans **Paramètres → Vos données**.
2. Cochez **Chiffrer la sauvegarde** si le fichier doit quitter l'ordinateur, et choisissez une phrase de passe. **Notez-la : personne ne pourra la retrouver.**
3. Cliquez sur **Enregistrer une sauvegarde…** et rangez le fichier ailleurs, par exemple sur une clé USB.

## Restaurer

1. Dans **Paramètres → Vos données**, cliquez sur **Choisir une sauvegarde…**.
2. Saisissez la phrase de passe si le fichier est chiffré.
3. Vérifiez la date et le contenu affichés, puis confirmez.

La restauration **remplace toutes les données actuelles** : elle ne les mélange pas. Pour changer d'ordinateur, installez l'application sur le nouveau, puis restaurez-y votre sauvegarde. Une sauvegarde faite avec une version plus récente de l'application est refusée : mettez d'abord l'application à jour.

## Confidentialité

- Aucun compte, aucune statistique d'utilisation, aucun envoi de vos données.
- Vos données sont dans `%APPDATA%\com.cvstrategist.app`. Ce fichier n'est pas chiffré : il est protégé par votre session Windows.
- Le réglage « clé d'API » des versions précédentes a été retiré : une clé encore enregistrée dans le Gestionnaire d'identification de Windows est effacée au démarrage.
- **Exporter en JSON…** vous donne une copie lisible de toutes vos données.

## En cas de problème

| Problème | Que faire |
|---|---|
| « CV Strategist ne peut pas démarrer » | Suivez les étapes du message. Le fichier de données n'est pas supprimé. |
| « Phrase de passe incorrecte » | Vérifiez les majuscules et les espaces. Une phrase perdue ne peut pas être retrouvée. |
| L'export échoue | Fermez le fichier s'il est ouvert dans Word ou un lecteur PDF, puis réessayez. |
| Le CV déborde d'une page | Retirez des éléments, ou réduisez les marges, l'espacement ou la taille du texte dans **Mise en page**. |
| L'import ne trouve pas une information | Regardez dans **Non repris**, puis complétez à la main. |
| « Le lien n'a pas pu être ouvert » | Copiez l'adresse affichée et collez-la dans votre navigateur. |
| Une exigence de l'offre n'est pas trouvée | Regardez dans **Phrases à relire**, ou cliquez sur **Ajouter une exigence**. Vos ajouts sont reconnus dans les offres suivantes. |

## Licence et conditions

CV Strategist est gratuit ; © 2026 Jordantalla, tous droits réservés. Les CV que vous produisez vous appartiennent. La licence et les conditions d'utilisation sont dans **Paramètres → À propos**. Les licences des composants utilisés sont dans `LICENCES-TIERS.txt`, dans le dossier d'installation.
