# Phase 2 — Adapter un CV à une offre : découpage proposé

**Statut : découpage validé le 21/12/2026, avec les trois recommandations ci-dessous. L15 à L23 sont terminés : la phase 2 est close ; l'avancement est dans [`TASKS.md`](../TASKS.md).**

Sources : cahier des charges §4.4 à §4.6, §7, §10.3 et §16 ; [`PROPOSITION_TECHNIQUE.md`](../PROPOSITION_TECHNIQUE.md) §6.2 et §7.1.

## Objectif

**Critère de réussite (cahier des charges) :** l'utilisateur peut adapter un CV à une offre sans inventer d'informations.

Le parcours : ajouter une offre → vérifier les exigences trouvées → voir ce que le profil couvre, avec les preuves → créer un CV ciblé en acceptant ou refusant chaque proposition → contrôler → exporter.

Tout fonctionne sur l'ordinateur, sans Internet et sans IA.

## Ce que la phase 2 ne fera pas

- **Rédiger à la place de l'utilisateur.** Sans IA, l'application choisit, ordonne et signale ; elle ne reformule pas. La reformulation automatique et la traduction automatique sont hors périmètre (D-033).
- **Lire une offre depuis une adresse web** : prévu comme évolution future (§4.4).
- **Suivre les candidatures** : après la phase 2, sur l'ordinateur, sans IA ni Internet (D-033).

## Lots

| Lot | Contenu | Terminé quand |
|---|---|---|
| **L15 — Offres** | Page « Offres ». Ajout par collage, fichier PDF, Word ou texte, ou saisie. Texte d'origine conservé ; lien facultatif avec un objectif. | Une offre s'ajoute des trois façons, se modifie et se supprime. Elle est comprise dans la sauvegarde, l'export JSON et la suppression totale. |
| **L16 — Exigences** | Extraction par règles : poste, entreprise, lieu, contrat, niveau, missions, compétences, outils, diplômes, certifications, langues, qualités. Classement en obligatoire, souhaitée, complémentaire ou à confirmer. Écran de vérification. | Chaque exigence montre la phrase d'origine et peut être corrigée, ajoutée ou retirée. Dans le doute, elle est « à confirmer ». Les résultats sont mesurés sur des offres fictives variées. |
| **L17 — Correspondance** | Comparaison avec le profil : directe, transférable, partielle, absente ou à confirmer. Rapport : points forts, manques, éléments à valoriser. | Chaque résultat cite sa preuve dans le profil et sa raison. Une exigence obligatoire absente reste en haut. Une formation en cours n'est jamais comptée comme obtenue. |
| **L18 — Score** | Score sur 100 selon les six critères du §4.5, pondérations réglables, détail du calcul. | Le calcul peut être refait à la main depuis l'écran. Un critère sans exigence voit son poids redistribué, et c'est indiqué. La mention « ni probabilité d'embauche, ni score d'un ATS » est visible. |
| **L19 — Textes propres à un CV** | Titre, présentation et missions modifiables pour un seul CV, sans changer le profil. Signalement si le profil a changé depuis. | Le texte du profil n'est jamais modifié par un CV. Aperçu, PDF, Word, versions et sauvegarde utilisent le texte retenu. Retour au texte du profil possible. |
| **L20 — CV ciblé** | Création d'un CV depuis une offre : titre, rubriques, expériences et compétences proposés dans un ordre justifié. | Chaque proposition affiche sa raison et s'accepte ou se refuse. Initial, proposé et retenu sont comparables. Rien n'est ajouté sans preuve dans le profil. |
| **L21 — Contrôle ATS avancé** | Couverture des mots-clés de l'offre, termes manquants, répétitions excessives, contrôles de rédaction par règles. Rapport conservé avec chaque version. | Un terme manquant n'est suggéré que si le profil le justifie ; sinon il est présenté comme un manque réel. Trois scores séparés, comme le demande le §7.5. |
| **L22 — Comparer les versions** | Différences entre deux versions, ou entre une version et le CV actuel : textes, éléments, ordre, mise en page. | Les ajouts et les retraits sont compréhensibles sans la couleur. |
| **L23 — Parcours guidé et livraison 0.3.0** | Assistant en 9 étapes (§10.3) avec progression visible, qui réutilise les écrans existants. Guide, rapport de tests, installateurs. Conditions d'utilisation et licence du projet (D-033). | On peut quitter et reprendre sans rien perdre. Les critères 12 et 13 du §18 sont vérifiés. |

**Ordre :** L15 → L16 → L17 → L18, puis L19 → L20. L21 dépend de L16 et de L20. L22 est indépendant des offres et vient après L19, pour comparer aussi les textes propres à un CV.

**Première version utile :** à la fin de L17, l'application dit déjà ce que le profil couvre pour une offre. L'objectif de la phase est atteint à la fin de L20.

## Ce qui existe déjà

- **Lecture des fichiers** PDF, Word et texte, avec contrôle de taille et de signature (L11) : réutilisée pour les offres.
- **Preuves des compétences** et niveau de maîtrise (L4) : base de la correspondance.
- **Sélection, ordre et mise en page** d'un CV (L6 à L8), **versions figées** (L9), **contrôle de structure** (L12).

**Ce qui manque :** aujourd'hui, un CV reprend toujours le texte du profil. Il ne peut pas avoir son propre titre ni sa propre présentation. C'est pourquoi L19 précède le CV ciblé.

## Règles de véracité

Vérifiées par des tests dans chaque lot concerné :

1. Pas de preuve dans le profil, pas de correspondance « directe ».
2. Un niveau, un statut ou une date n'est jamais relevé ni arrondi à l'avantage du candidat.
3. Un projet personnel n'est jamais présenté comme un emploi, ni une formation prévue comme obtenue.
4. Aucune modification sans accord explicite.

## Risques

| Risque | Réponse |
|---|---|
| Offres rédigées de façons très diverses : exigences manquées ou mal classées | Vérification humaine obligatoire avant la correspondance ; phrase d'origine toujours visible |
| Référentiel de compétences incomplet | Un domaine d'abord, termes ajoutables par l'utilisateur ; un terme inconnu est montré, pas ignoré |
| Score pris pour une chance d'embauche | Manques affichés avant le score, mention permanente |
| Texte d'une offre piégé (§12.4, §17.3) | Traité comme une donnée : jamais exécuté, jamais interprété comme du HTML ou une consigne ; test dédié dès L15 |
| Offres réelles contenant des noms ou des coordonnées | Aucune offre réelle dans le dépôt : tests sur des textes fictifs |

## Décisions prises

| # | Question | Décision |
|---|---|---|
| P1 | Quels métiers couvrir d'abord ? | **Informatique, cybersécurité et GRC**, comme prévu (A6), avec un référentiel écrit pour le projet. Le référentiel européen ESCO serait plus large, mais sa licence et son volume restent à vérifier. |
| P2 | Correction orthographique dans L21 ? | **Non, à traiter à part.** Elle demande un dictionnaire français dont la licence est à vérifier. L21 se limite aux règles sûres : répétitions, phrases trop longues, dates incohérentes. |
| P3 | Nouveaux modèles de CV (Technique, GRC, Confirmé) ? | **Pas en phase 2.** Le §16 ne les y place pas, et les trois modèles actuels suffisent pour cibler une offre. |
