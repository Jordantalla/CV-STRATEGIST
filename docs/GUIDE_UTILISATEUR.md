# Guide d'utilisation de CV Strategist

CV Strategist sert à préparer plusieurs CV à partir d'un seul profil. Vous saisissez votre parcours une fois, puis vous choisissez ce que chaque CV montre. L'application fonctionne sans Internet, sans compte et sans intelligence artificielle.

## Installer

Il faut Windows 10 ou 11, 64 bits.

1. Lancez `CV Strategist_0.2.1_x64-setup.exe`. Les droits d'administrateur ne sont pas nécessaires.
2. Windows peut afficher « Windows a protégé votre ordinateur » : l'installateur n'est pas signé. Vérifiez que le fichier vient bien de la source prévue, puis cliquez sur **Informations complémentaires** et **Exécuter quand même**. Sur un ordinateur d'entreprise, l'installation peut être bloquée.
3. Ouvrez **CV Strategist** depuis le menu Démarrer.

Si WebView2, un composant de Microsoft, est absent, l'installateur le télécharge : c'est le seul moment où Internet peut être nécessaire.

**Mettre à jour :** enregistrez une sauvegarde, fermez l'application, puis lancez le nouvel installateur. Vos données sont conservées. L'application ne cherche pas les mises à jour elle-même.

**Désinstaller :** Paramètres de Windows → Applications. Vos données restent sur l'ordinateur. Pour les effacer aussi, utilisez d'abord **Paramètres → Supprimer toutes mes données** dans l'application.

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

### Garder une trace de ce que vous avez envoyé

Dans l'écran du CV, **Enregistrer une version** fige son contenu et sa mise en page. Une version ne change plus, même si vous modifiez votre profil. Pour décliner un CV, utilisez plutôt **Dupliquer ce CV**.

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

Si vous modifiez le texte d'une offre, l'application vous demande de vérifier à nouveau ses exigences.

## Comprendre le contrôle ATS

Un ATS est un logiciel qui lit et trie les candidatures. Le contrôle vérifie que votre CV est facile à lire pour ce type de logiciel : coordonnées, rubriques, titres, dates, texte du PDF.

- Le **score de structure** part de 100 et baisse à chaque problème trouvé. Ce n'est ni le score d'un ATS réel, ni une chance d'être embauché.
- **Le logiciel ne peut pas garantir le passage de tous les ATS.** Chaque recruteur utilise ses propres outils et réglages.
- Dans ce contrôle, les mots-clés d'une offre et la qualité de la rédaction ne sont pas encore évalués.

## Sauvegarder

Vos données n'existent que sur cet ordinateur : s'il tombe en panne, elles sont perdues sans sauvegarde.

1. Allez dans **Paramètres → Vos données**.
2. Cochez **Chiffrer la sauvegarde** si le fichier doit quitter l'ordinateur, et choisissez une phrase de passe. **Notez-la : personne ne pourra la retrouver.**
3. Cliquez sur **Enregistrer une sauvegarde…** et rangez le fichier ailleurs, par exemple sur une clé USB.

La clé d'API n'est pas dans la sauvegarde.

## Restaurer

1. Dans **Paramètres → Vos données**, cliquez sur **Choisir une sauvegarde…**.
2. Saisissez la phrase de passe si le fichier est chiffré.
3. Vérifiez la date et le contenu affichés, puis confirmez.

La restauration **remplace toutes les données actuelles** : elle ne les mélange pas. Pour changer d'ordinateur, installez l'application sur le nouveau, puis restaurez-y votre sauvegarde. Une sauvegarde faite avec une version plus récente de l'application est refusée : mettez d'abord l'application à jour.

## Confidentialité

- Aucun compte, aucune statistique d'utilisation, aucun envoi de vos données.
- Vos données sont dans `%APPDATA%\com.cvstrategist.app`. Ce fichier n'est pas chiffré : il est protégé par votre session Windows.
- La clé d'API, facultative, est rangée dans le Gestionnaire d'identification de Windows. Aucune fonction ne l'utilise dans cette version.
- **Exporter en JSON…** vous donne une copie lisible de toutes vos données.

## En cas de problème

| Problème | Que faire |
|---|---|
| « CV Strategist ne peut pas démarrer » | Suivez les étapes du message. Le fichier de données n'est pas supprimé. |
| « Phrase de passe incorrecte » | Vérifiez les majuscules et les espaces. Une phrase perdue ne peut pas être retrouvée. |
| L'export échoue | Fermez le fichier s'il est ouvert dans Word ou un lecteur PDF, puis réessayez. |
| Le CV déborde d'une page | Retirez des éléments, ou réduisez les marges, l'espacement ou la taille du texte dans **Mise en page**. |
| L'import ne trouve pas une information | Regardez dans **Non repris**, puis complétez à la main. |
| Une exigence de l'offre n'est pas trouvée | Regardez dans **Phrases à relire**, ou cliquez sur **Ajouter une exigence**. Vos ajouts sont reconnus dans les offres suivantes. |

Les licences des composants utilisés sont dans `LICENCES-TIERS.txt`, dans le dossier d'installation.
