# Faire tester CV Strategist sur un autre ordinateur

## Ce qu'il faut envoyer

| Fichier | Où le trouver | Pourquoi |
|---|---|---|
| `CV Strategist_0.5.0_x64-setup.exe` (13,4 Mio) | `src-tauri\target\release\bundle\nsis\` | L'installateur. C'est le seul fichier indispensable. |
| `docs/GUIDE_UTILISATEUR.md` | ce dépôt | Comment installer et utiliser l'application. |
| Ce document, partie « Pour la personne qui teste » | ce dépôt | Ce qu'on attend d'elle. |

Envoyez l'installateur par un moyen de partage de fichiers (lien de téléchargement, clé USB). Beaucoup de messageries refusent les `.exe` en pièce jointe ; une archive `.zip` passe plus souvent.

Empreinte SHA-256 de l'installateur 0.5.0, à donner aussi pour qu'elle vérifie que le fichier n'a pas été modifié en route :

`04E244925376605C7EBBF9CFBABA8F33ED1D171485D821A405E43FF8284335CD`

L'application est sous licence propriétaire (`LICENSE.txt`) : la faire tester à une personne est votre décision ; elle ne doit pas redistribuer le fichier.

## Ce qui peut bloquer : l'installateur n'est pas signé

Faute de certificat de signature (payant), Windows ne sait pas qui a publié le fichier :

- **Cas courant** : « Windows a protégé votre ordinateur ». La personne clique sur **Informations complémentaires**, puis **Exécuter quand même**.
- **Ordinateur d'entreprise ou d'école** : l'installation est souvent bloquée par l'administrateur, sans contournement.
- **Windows 11 avec le « contrôle intelligent des applications » (Smart App Control) actif**, fréquent sur un PC neuf : le fichier est bloqué (« Une stratégie de contrôle d'application a bloqué ce fichier »). C'est ce qui s'est produit lors du test sur un Windows vierge. **Ne demandez pas à la personne de désactiver cette protection** : la réactiver ensuite oblige à réinstaller Windows.

Si l'installation est bloquée, le test ne peut pas se faire sur cet ordinateur tant que l'installateur n'est pas signé. Choisissez de préférence un testeur sur un PC personnel déjà utilisé depuis un moment.

## Pour la personne qui teste

1. Vérifiez l'empreinte, si vous le pouvez : dans PowerShell, `Get-FileHash` suivi du chemin du fichier. Le résultat doit être celui donné plus haut.
2. Installez en suivant la partie « Installer » du guide. Les droits d'administrateur ne sont pas nécessaires.
3. **Vos données restent sur votre ordinateur** : l'application n'envoie rien sur Internet. Vous pouvez utiliser votre vrai parcours, ou des données inventées.
4. Essayez au moins : remplir le profil (ou importer un CV), créer un CV, changer de modèle, passer un CV en anglais, exporter en PDF et en Word, ajouter une offre et lire la correspondance, suivre une candidature.
5. Notez ce qui bloque, ce qui surprend, ce qui manque : l'écran, ce que vous avez fait, ce que vous attendiez. Une capture d'écran aide, **mais masquez vos données personnelles** avant de l'envoyer.
6. Pour désinstaller : dans l'application, **Paramètres → Supprimer toutes mes données** si vous voulez tout effacer, puis Paramètres de Windows → Applications.
