# Phase 3 — Suivre ses candidatures : découpage

**Statut : lancée le 22/12/2026. Choix de l'utilisateur : lettre en texte collé, lien de l'offre ouvert dans le navigateur, CV utilisé = version figée (D-040). L24 à L27 sont terminés : version 0.4.0 construite, pas encore installée sur le poste. L'avancement est dans [`TASKS.md`](../TASKS.md).**

Sources : cahier des charges §8, §9 et §10 (menu) ; [`PROPOSITION_TECHNIQUE.md`](../PROPOSITION_TECHNIQUE.md) §6.4 et A3 ; D-033.

## Objectif

Savoir à tout moment où en est chaque candidature, ce qui a été envoyé, et ce qu'il faut faire ensuite. Tout reste sur l'ordinateur, sans IA. L'application ne se connecte pas à Internet : seul le lien d'une offre s'ouvre, à la demande, dans le navigateur de l'utilisateur.

## Ce que la phase 3 ne fera pas

- **IA**, rédaction ou traduction automatique (D-033). Le CV en anglais, saisi par l'utilisateur, est un chantier séparé.
- **Rédiger la lettre de motivation** : elle est collée par l'utilisateur.
- **Notifications Windows** pour les relances : les relances dues sont affichées dans l'application.
- **Lire une offre depuis son adresse web**.

## Lots

| Lot | Contenu | Terminé quand |
|---|---|---|
| **L24 — Candidatures** | Page « Candidatures » : création (vide ou depuis une offre), modification, suppression. Champs du §8 : entreprise, poste, lieu, contrat, lien de l'offre, date de candidature, version de CV envoyée, lettre (texte collé), statut (9 valeurs), notes, date de relance, prochaine action. Vue tableau, filtres par entreprise, poste, date et statut. Historique des changements de statut. | Une candidature se crée des deux façons, se modifie et se supprime avec confirmation. Elle est comprise dans la sauvegarde, l'export JSON et la suppression totale. La version de CV liée s'ouvre telle qu'elle a été envoyée. |
| **L25 — Kanban, relances et lien de l'offre** | Vue Kanban par statut, déplacement au clavier comme à la souris. Relances dues ou dépassées signalées. Ouverture du lien de l'offre dans le navigateur, http et https seulement. | Chaque déplacement est possible sans glisser-déposer et s'inscrit dans l'historique. Une relance dépassée se voit sans la couleur. Une adresse autre que http(s) est refusée, côté Rust. |
| **L26 — Tableau de bord** | Page d'accueil (§9) : CV créés, candidatures, en cours, entretiens, relances à faire, derniers CV modifiés, dernières offres analysées, alertes de qualité, compétences souvent demandées, compétences à développer. | Chaque chiffre mène à la liste qui l'explique. Rien de décoratif : un bloc sans donnée dit quoi faire pour le remplir. |
| **L27 — Livraison 0.4.0** | Guide, rapport de tests, installateurs, installation avec accord. | Les tests passent ; le rapport dit ce qui n'est pas vérifié. |

**Ordre :** L24 → L25 → L26 → L27. L26 lit les candidatures : il vient après L24.

## Définitions

- **En cours** : statut Envoyée, En attente, Entretien ou Test technique.
- **Entretiens** : candidatures passées au moins une fois par le statut Entretien (d'après l'historique).
- **Relance à faire** : date de relance aujourd'hui ou passée, candidature ni refusée, ni abandonnée, ni avec offre reçue.
- **Compétences à développer** : exigences obligatoires ou souhaitées des offres vérifiées que le profil ne couvre pas (« absente »), classées par nombre d'offres.

## Règles

1. Une version envoyée ne change jamais : la candidature pointe vers un instantané (D-024).
2. Supprimer une offre ou un CV ne supprime pas la candidature : elle garde ses informations et signale le lien perdu.
3. Rien ne change de statut tout seul. Une date de relance passée est signalée, jamais appliquée.
4. Le lien d'une offre est une donnée externe : contrôlé à la saisie et à l'ouverture.

## Risques

| Risque | Réponse |
|---|---|
| Kanban à neuf colonnes illisible sur un écran étroit | Colonnes empilées sous 900 px ; la vue tableau reste la vue par défaut |
| Glisser-déposer inaccessible | Déplacement par une liste de statuts dans chaque carte ; le glisser-déposer n'est qu'un raccourci, s'il est ajouté |
| Ouverture d'une adresse piégée (fichier local, protocole inconnu) | Seules les adresses http(s) bien formées sont ouvertes, vérifiées dans Rust |
