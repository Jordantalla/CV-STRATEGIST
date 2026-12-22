# Design system — CV Strategist

Direction visuelle **« Dossier »** (D-004) : le bureau d'un conseiller carrière. Le document est au centre ; l'interface est calme, lisible et rassurante. Ce document décrit ce qui **existe dans le code** ; il est mis à jour à chaque lot d'interface.

Sources : jetons dans [`src/styles.css`](../src/styles.css), composants dans [`src/ui/`](../src/ui), structure dans [`src/app/`](../src/app).

## 1. Principes

- **Le document d'abord.** L'aperçu du CV est le seul objet posé sur l'interface (ombre) ; le reste est à plat.
- **Peu de cartes, des filets.** Les sections sont séparées par un filet fin, pas encadrées.
- **Un seul accent** (bleu encre), réservé à l'action principale, à la page active et au focus.
- **L'état ne dépend jamais de la couleur seule** : icône + texte, et un préfixe lu par les lecteurs d'écran (« Erreur : », « Réussite : »…).
- **Tout contrôle visible fonctionne.** Le menu ne montre que les pages disponibles ; chaque lot ajoute les siennes.

## 2. Jetons

### Couleurs

Contrastes vérifiés automatiquement (`src/core/color/contrast.test.ts`, WCAG 2.2 AA : texte ≥ 4,5:1, contours ≥ 3:1). Les couleurs par défaut de Tailwind sont retirées : un composant ne peut utiliser que ces jetons.

| Rôle | Jeton | Valeur | Usage |
|---|---|---|---|
| Fond | `paper` | `#faf8f4` | fond de l'application |
| Surface | `surface` | `#ffffff` | champs, page de CV |
| Creux | `sunken` | `#f1eee8` | menu latéral, fond de l'aperçu |
| Texte | `ink` | `#1f2328` | texte courant (15,8:1 sur blanc) |
| Texte secondaire | `ink-muted` | `#59606a` | aides, descriptions (≥ 5,4:1) |
| Filet | `rule` | `#ddd8cf` | séparateurs décoratifs uniquement |
| Contour | `border-strong` | `#8a857b` | contour des champs et boutons secondaires (≥ 3,1:1) |
| Accent | `accent` / `accent-hover` / `accent-subtle` | `#1f4e79` / `#173b5c` / `#e7edf4` | action principale, page active, focus |
| Réussite | `success` / `success-subtle` | `#1a7036` / `#eaf4ec` | |
| Avertissement | `warning` / `warning-subtle` | `#8a5300` / `#fbf1dc` | |
| Danger | `danger` / `danger-hover` / `danger-subtle` | `#b42318` / `#8f1c13` / `#fbecea` | erreurs, actions destructrices |
| Information | `info` / `info-subtle` | `#1f4e79` / `#e8eef5` | |

### Typographie

| Usage | Police | Taille / interligne |
|---|---|---|
| Interface | Segoe UI Variable / Segoe UI (police du système Windows, rien à charger) | 15 / 22 px |
| Titre de page (h1) | Source Serif 4, semi-gras | 26 / 34 px |
| Titre de section (h2) | Source Serif 4, semi-gras | 20 / 28 px |
| Libellés, aides | Segoe UI | 13 / 18 px |
| Mesures, détails | Segoe UI, chiffres tabulaires | 12 / 16 px |
| Code, clés | Cascadia Mono / Consolas | 12 px |

Source Serif 4 (OFL-1.1) est **embarquée** (93 ko, jeux latin et latin étendu) : l'application fonctionne hors ligne et la CSP n'autorise que les polices locales.

### Espacements, formes, ombres

- Base 4 px (échelle Tailwind). Entre sections : 32 px ; dans un formulaire : 12 à 16 px ; marges de page : 32 px (40 px au-delà de 1280 px).
- Rayons : 2 / 4 / 6 px (`rounded-sm` / `rounded-md` / `rounded-lg`). Les boutons et champs utilisent 4 px.
- Ombres : `shadow-page` (page de CV), `shadow-overlay` (dialogues, à venir). Aucune autre.
- Mouvement : transitions de couleur de 150 ms ; supprimées si `prefers-reduced-motion`.

### Icônes

Une seule famille : **Lucide** (ISC), 16 px, trait de 2 px, toujours accompagnée d'un libellé visible et masquée aux lecteurs d'écran (`aria-hidden`).

## 3. Structure de l'application

- **Menu latéral** (216 px, fond `sunken`), regroupé par intention : *Préparer* (Profil — avec ses rubriques Identité et présentation, Formations, Expériences —, Objectifs, Importer un CV), *Produire* (Mes CV) ; en pied : Paramètres. Liste dans [`src/app/navigation.ts`](../src/app/navigation.ts).
- **Adresses** : `#/profil`, `#/profil/formations`, `#/profil/experiences`, `#/objectifs`, `#/importer`, `#/cv` (Mes CV), `#/cv/<identifiant>` (un CV ; le menu garde « Mes CV » actif), `#/parametres`. Retour, Suivant et rechargement fonctionnent ; une adresse vide mène au Profil ; une adresse inconnue affiche « Page introuvable » avec un lien de retour.
- **Contenu** : zone défilante indépendante, alignée à gauche, largeur maximale 1440 px. Les formulaires se limitent à environ 48 rem de large pour rester lisibles.
- **Clavier** : le premier arrêt de tabulation est le lien « Aller au contenu », puis le menu, puis la page. Après un changement de page, le focus va au titre (h1) et le titre de la fenêtre change (« Objectifs — CV Strategist »).
- **Tailles vérifiées** : 1024×640 (minimum de la fenêtre), 1366×768 (à 100 % et 125 %), 1920×1080 : aucun débordement horizontal, menu entièrement visible.

- **Écran d'un CV** (`features/cv/CvEditorPage.tsx`) : deux colonnes dès que la zone de contenu atteint 56 rem (requête de conteneur), une seule en dessous.
  - **Barre collée en haut** : « Annuler » / « Rétablir » (Ctrl+Z, Ctrl+Y ou Ctrl+Maj+Z, `aria-keyshortcuts`) et l'état de l'enregistrement automatique : « Enregistrement… », « Enregistré à HH:MM », ou en rouge (`role="alert"`) « Non enregistré : corrigez les champs signalés. » / le message d'échec avec « Réessayer ». Il n'y a plus de bouton « Enregistrer » (D-023).
  - **Gauche, la structure** : informations générales, mise en page (modèle, avertissement pour « Professionnel moderne », ordre conseillé du modèle Junior proposé par un bouton, puis les réglages `features/cv/LayoutSettings.tsx` : taille du texte, marges, police, pages visées en listes déroulantes, espacement en boutons radio, couleur d'accent en pastilles nommées), coordonnées affichées (cases à cocher, valeur du profil en aide), puis les rubriques dans l'ordre du CV (poignée de glissement, titre de niveau 3, Monter / Descendre, case « Afficher… », titre sur le CV, case « Commencer cette rubrique sur une nouvelle page », entrées « Sur ce CV » ordonnées et « À ajouter depuis le profil »). Les éléments détaillés d'une expérience se déplient (`<details>`).
  - **Glisser-déposer** (`features/cv/useDragReorder.ts`) : poignée à six points devant chaque rubrique et chaque entrée, réservée à la souris (`aria-hidden`) ; un trait de couleur d'accent montre où l'élément sera déposé ; une rubrique ne se dépose que parmi les rubriques, une entrée que dans sa rubrique. Les boutons Monter / Descendre restent l'alternative au clavier et aux lecteurs d'écran ; chaque dépôt est annoncé (région `status`).
  - **Pastilles de couleur** : bouton radio visuellement masqué dans une étiquette bordée ; la couleur choisie se lit au nom et à la bordure, pas à la couleur seule ; contour de focus sur l'étiquette (`has-focus-visible`).
  - **Versions enregistrées** (`features/cv/CvVersions.tsx`, sous les informations générales) : champ « Nom de la version » et bouton « Enregistrer une version » (désactivé tant qu'une modification est en attente, avec la raison), puis la liste, la plus récente d'abord : nom, date (`<time>`), « Afficher » / « Masquer », « Restaurer », « Supprimer » (confirmation). La version affichée est teintée et marquée « (affichée dans l'aperçu) ». En-tête : « Dupliquer ce CV » à côté de « Tous mes CV » ; dans la liste « Mes CV », « Dupliquer » avant « Supprimer ».
  - **Droite, l'aperçu** (collé en haut en deux colonnes, défilement propre). Quand une version est affichée, un encadré en tête le dit (nom, date, « contenu figé ») avec « Revenir au CV en cours » : problèmes de mise en page, export PDF et Word, « Relire le PDF comme un ATS », pages. Briques dans `features/preview/`.
  - Monter / Descendre restent focalisables en bout de liste (`aria-disabled`) : le focus n'est jamais perdu. Après un ajout ou un retrait, le focus va au titre « Sur ce CV (n) » et l'action est annoncée (région `status`).

## 4. Composants

| Composant | Fichier | Variantes et états | Règles |
|---|---|---|---|
| `Button` | `ui/Button.tsx` | `primary`, `secondary`, `tertiary`, `danger`, `danger-secondary`, `danger-tertiary` ; tailles `md` (36 px), `sm` (32 px) ; `loading` (indicateur + libellé, désactivé, `aria-busy`), `disabled` | Une seule action `primary` par zone. `type="button"` par défaut. Une action destructrice s'ouvre par `danger-secondary` et se confirme par `danger`. |
| `TextField`, `SelectField`, `TextAreaField` | `ui/Field.tsx` | aide, erreur, facultatif, désactivé | Libellé toujours visible. Champs obligatoires par défaut, « (facultatif) » sinon. L'erreur s'affiche sous le champ (`role="alert"`), reliée par `aria-describedby` ; le champ passe en `aria-invalid`. La saisie est conservée après une erreur. |
| `Notice` | `ui/Notice.tsx` | tons `info`, `success`, `warning`, `danger` ; `inline` ou `block` (fond teinté, filet à gauche) | Icône + texte + préfixe pour lecteurs d'écran. `role="alert"` pour une erreur qui interrompt, `status` pour un résultat. |
| `PageHeader` | `ui/Layout.tsx` | description, actions | Un seul h1 par page ; met à jour le titre de la fenêtre. |
| `PageBody`, `Section` | `ui/Layout.tsx` | description | Sections h2 séparées par un filet (pas de filet sous l'en-tête). |
| `EmptyState` | `ui/Layout.tsx` | action | Dit ce qui manque et comment avancer. |
| `DesktopOnly` | `ui/DesktopOnly.tsx` | | Affiché quand l'interface tourne dans un navigateur, sans le processus natif. |
| `Spinner` | `ui/Spinner.tsx` | | Décoratif : l'état est toujours aussi écrit. |
| `MonthYearField` | `ui/Field.tsx` | mois facultatif + année ; désactivé | Groupe (`fieldset`/`legend`) ; l'année s'écrit avec 4 chiffres. Pour les dates de CV, où le jour est rarement utile. |
| `RadioGroup` | `ui/Field.tsx` | erreur, aide ; disposition `inline` (défaut) ou `stack` (une option par ligne, description dessous, ligne choisie teintée) | Pour 2 à 5 options exclusives, toutes visibles (préférable à une liste déroulante). En `stack`, le nom accessible est le libellé seul et la description est reliée par `aria-describedby` ; le choix se lit au bouton radio, pas seulement à la teinte. Le sélecteur de modèle (`features/cv/TemplatePicker.tsx`) l'utilise. |
| `CheckboxField` | `ui/Field.tsx` | aide | Libellé à droite de la case ; cible d'au moins 32 px de haut. |
| `Dialog` | `ui/Dialog.tsx` | titre, texte, actions | Élément natif `<dialog>` modal : focus piégé et rendu par le navigateur, Échap et clic hors de la boîte = action la plus sûre, qui reçoit le focus (`autoFocus`). Réservé aux confirmations de perte de données. |

**Protection des modifications** (`useLeaveGuard(dirty)` dans `app/useRoute.ts`) : tant qu'une page a des modifications non enregistrées, quitter la page (menu, Précédent) ouvre la boîte « Quitter sans enregistrer ? ». L'adresse n'est pas modifiée tant que l'utilisateur n'a pas confirmé.

**Rubriques et listes d'entrées** (`features/profile/entries.tsx`) : onglets de rubriques sous le titre (`nav` « Rubriques du profil », `aria-current="page"`) ; le menu principal garde « Profil » actif (`aria-current="true"`). Une liste d'entrées s'ouvre sur « Ajouter… » ; une seule entrée est modifiée à la fois, son formulaire prend sa place dans la liste (en tête pour une nouvelle) ; les autres actions sont masquées pendant ce temps. Après enregistrement, annulation ou suppression, le focus revient sur « Modifier » de l'entrée ou sur « Ajouter… ». La suppression est confirmée par `Dialog` (« Annuler » a le focus). Les sous-éléments ordonnés (éléments d'une expérience) se déplacent par des boutons Monter / Descendre, jamais par glisser-déposer seul.

Depuis L4, ces règles sont dans deux briques partagées par les six rubriques à liste : `EntriesPage` (chargement, liste, regroupement facultatif sous des titres de niveau 3, entrées alors en niveau 4, suppression confirmée) et `useEntryForm` + `EditorFooter` (erreurs affichées après le premier envoi, focus sur la première erreur, refus du processus natif signalé au champ, saisie conservée en cas d'échec). Une nouvelle rubrique ne décrit que ses champs et son affichage. Les onglets du profil sont sept ; le premier s'intitule « Identité » pour que tous tiennent sur une ligne à 1024 px.

**Justificatifs** (compétences) : cases à cocher groupées par source (`fieldset` Expériences, Projets, Formations, Certifications) ; sans aucune source, un texte renvoie vers les rubriques concernées. Une compétence sans justificatif est signalée **en texte** avec l'icône d'avertissement, jamais par la couleur seule. Un niveau déclaré « Avancé » ou « Expert » pour une compétence seulement étudiée ou en apprentissage déclenche un avertissement non bloquant.

**Informations à compléter** (`features/profile/MissingInfoPage.tsx`) : huitième onglet du profil. Les points sont regroupés par rubrique (titre de niveau 2 avec leur nombre, et lien « Ouvrir la rubrique… »), puis par entrée (niveau 3). Une note fournie avec un profil chargé est préfixée « Note : » et porte un bouton « C'est fait » ; le focus passe ensuite à la note suivante. Le ton reste factuel et non culpabilisant : « à indiquer », « à préciser », jamais « obligatoire » ni « erreur ».

**Formulaire long** (page Profil) : sections h2, deux colonnes à partir de 640 px, barre d'enregistrement fixée en bas avec l'état (« Modifications non enregistrées », date du dernier enregistrement, résultat) et le raccourci Ctrl+S. Quand **tous** les champs d'un formulaire sont facultatifs, on le dit une fois dans la description de la page au lieu d'ajouter « (facultatif) » à chaque champ.

**Langue du CV** (L28, L29) : groupe « Langue du CV » (Français, Anglais) dans « Mise en page », au-dessus du modèle. Sur un CV en anglais, un avis `info` compte ce qui est encore repris du profil (intitulé, présentation, intitulés d'entrées, missions) ; quand tout est écrit, un avis `success` le dit. Chaque entrée d'un CV en anglais propose « Adapter pour ce CV » pour son intitulé (même `OwnTextEditor` que les missions) ; sur un CV en français, seuls les intitulés déjà adaptés restent visibles.

**Candidatures filtrées depuis le tableau de bord** (L31) : `#/candidatures/en-cours`, `entretiens`, `a-relancer`. Un avis `info` en tête de liste dit d'où vient le filtre et combien il en garde, avec le lien « Voir toutes les candidatures » ; « Candidatures » reste actif dans le menu (`aria-current="true"`).

États couverts sur chaque page existante : chargement, vide, réussite, erreur de validation, erreur du processus natif, désactivé, en cours, « navigateur seul ».

## 5. Rédaction

- Vouvoiement, phrases courtes, pas de jargon sans explication (« logiciel de recrutement (ATS) »).
- Boutons : verbe d'action précis (« Enregistrer la clé », « Exporter en PDF »), points de suspension si une étape suit (« Importer un CV… »).
- Erreurs : ce qui s'est passé, puis ce que l'utilisateur peut faire ; jamais de détail technique.

## 6. Accessibilité — vérifications

- axe-core (WCAG 2.0 à 2.2, A et AA) sur les 7 pages et sur les formulaires de formation et d'expérience ouverts en erreur et sur les états d'erreur : **0 violation** (`e2e/mock/accessibility.spec.ts`).
- Parcours au clavier : focus visible sur chaque contrôle, ordre lien d'évitement → menu → contenu.
- Non vérifié à ce stade : lecteur d'écran réel (NVDA, Narrateur), zoom du texte à 200 %.

## 7. Limites connues

- Thème sombre : hors MVP.
- Suppression d'un objectif sans confirmation ni annulation (objet léger, à revoir quand les CV y seront rattachés).
- La page « Importer un CV » est encore celle de la preuve technique ; elle sera remplacée par l'import avec validation (L11). La page « Aperçu et export » a été retirée en L8 : l'aperçu, les exports et la relecture ATS sont dans l'écran d'un CV.
- **Export** (`features/preview/ExportPanel.tsx`, L10) : « Exporter en PDF » (principal) et « Exporter en Word (.docx) ». Après l'enregistrement, un encadré de réussite donne le nom du fichier (en gras, coupé au besoin), rappelle les problèmes de mise en page signalés par l'aperçu et, pour Word, que la mise en page est proche du PDF ; il propose « Ouvrir le fichier » et « Afficher dans le dossier ». Le PDF exporté est aussitôt relu (« Fichier exporté relu. … ») dans le bloc de relecture ATS, sous les boutons. Annulation : une ligne discrète « Export annulé : aucun fichier enregistré ».
- **Revue de l'import** (`features/import/ImportReview.tsx`, L11) : une section par rubrique (« Expériences (2 sur 3 à importer) »), un encadré par élément avec la case « Importer « … » », les points « À vérifier : … » en avertissement texte (jamais la couleur seule), le texte d'origine repliable, puis les champs habituels (mêmes composants et libellés que le profil). Un élément décoché se replie. L'identité ne montre que les champs encore vides ; les valeurs déjà présentes sont listées à part, avec celle du CV si elle diffère. Barre d'actions fixée en bas : « Enregistrer dans mon profil » (principal), « Abandonner l'import » (tertiaire, avec confirmation), nombre d'éléments retenus. Après l'enregistrement : encadré de réussite avec ce qui a été ajouté, conservé ou ignoré.
- **Contrôle ATS** (`features/preview/AtsReport.tsx`, L12) : sous l'aperçu, titre de niveau 3, mention de non-garantie en premier, puis une liste de définitions (Structure, Mots-clés, Rédaction : trois « 84 / 100 » en chiffres tabulaires, jamais additionnés, ou « non évalués » avec la raison), un résumé en `role="status"`, et les constats groupés par gravité, chacun avec une icône **et** un intitulé de groupe (« Problèmes bloquants (1) », « Avertissements », « Suggestions ») : la couleur n'est jamais seule. Chaque constat : le problème, l'action en texte secondaire, un bouton tertiaire « Aller à la rubrique … » qui place le focus sur le titre concerné. Pas de jauge ni de graphique : un nombre et la liste des règles suffisent et ne suggèrent pas une précision qu'il n'a pas. Face à une offre (`KeywordReport.tsx`, L21) : choix de l'offre, puis les termes en quatre groupes nommés selon ce que l'utilisateur doit faire (écrits sans preuve, à ajouter, à justifier d'abord, manques réels), chaque terme avec sa raison ou sa preuve. Sur une version, le rapport est celui enregistré : une note le dit et le choix de l'offre disparaît.
- **Vos données** (`features/settings/DataSettings.tsx`, L13) : première rubrique des Paramètres, quatre blocs séparés par un filet, du plus courant au plus grave (sauvegarder, restaurer, exporter, supprimer). Une seule action principale (« Enregistrer une sauvegarde… ») ; « … » signale une boîte de dialogue. La confirmation de restauration montre la date et le contenu de la sauvegarde, focus sur « Annuler ». La suppression totale demande de saisir un mot ; ce niveau de friction est réservé à ce seul cas.
- **Offres** (`features/offers/OffersPage.tsx`, L15) : même brique `EntriesPage` que le profil, sans les onglets du profil. « Coller ou saisir une offre » est l'action principale, « Importer un fichier… » la secondaire (`moreActions`) ; pendant la lecture d'un fichier, les autres actions sont désactivées (`busy`). Le texte de l'offre est replié sous « Lire le texte (n mots) », en retrait derrière un filet. Un texte lu dans un fichier ouvre le formulaire prérempli, avec un encadré qui demande de le vérifier.
- **Exigences d'une offre** (`features/offers/OfferReviewPage.tsx`, L16) : adresse `#/offres/<id>`, menu « Offres » actif. Une rubrique par type, une ligne par exigence (texte, rubrique, importance, « Retirer »), la phrase d'origine dessous. À partir de 1024 px, titres de colonnes visibles et libellés réservés aux lecteurs d'écran ; en dessous, libellés visibles. L'importance est toujours un mot, jamais une couleur. Une ligne ne change pas de place pendant la vérification. Barre d'enregistrement fixée en bas, avec « Rétablir » après un retrait ; les champs ont une marge de défilement pour ne pas passer dessous. Un conteneur avec du texte `sr-only` dans une zone défilante doit être `relative`, sinon une seconde barre de défilement apparaît.
- **Correspondance** (`features/offers/OfferMatchPage.tsx`, L17) : adresse `#/offres/<id>/correspondance`, menu « Offres » actif. Rapport en lecture seule : d'abord les obligatoires absentes, puis les points forts, ce qui est à renforcer ou à confirmer, les autres absences. Chaque ligne : exigence, raison, preuves en liens à gauche ; statut (icône et mot) et importance à droite, dessous sur petit écran. Pas de score ni de graphique dans cet écran.
- **Score** (`features/offers/OfferScore.tsx`, L18) : dans le rapport de correspondance, après les obligatoires absentes et avant les points forts. Un nombre, sans jauge ni couleur de verdict ; à côté, le maximum possible et le rappel des obligatoires absentes. Tableau par critère toujours visible ; points par exigence et pondérations dépliables. Les en-têtes de tableau restent courts pour tenir sur petit écran.
- **Texte propre à un CV** (`features/cv/OwnTextEditor.tsx`, L19) : au repos, le texte du profil et « Adapter pour ce CV ». Adapté : un filet à gauche, le champ « … — texte de ce CV », le texte du profil juste dessous, et « Revenir au texte du profil ». Si le profil a changé depuis, un avertissement cite l'ancien texte et propose « Garder mon texte ». Le focus suit l'action.
- **Zone qui défile** (`app/AppShell.tsx`) : son contenu est en `relative`, sinon un texte masqué (`sr-only`) sort de la zone et fait apparaître une deuxième barre de défilement.
- **Comparer des versions** (`features/cv/CvCompare.tsx`, L22) : sous la liste des versions, titre de niveau 3 qui reçoit le focus, deux listes « Avant » et « Après » (le CV en cours compris), un résumé chiffré, puis les différences groupées (en-tête, mise en page, ordre des rubriques, une rubrique par titre). Chaque différence commence par un mot en gras (« Ajouté : », « Retiré : », « Modifié : ») ; l'icône et la couleur ne font que le doubler, `del` et `ins` donnent le sens aux lecteurs d'écran. Avant et après tiennent sur une ligne, ou en deux blocs pour un texte long.
- **Parcours guidé** (`features/journey/JourneyPage.tsx`, L23) : liste ordonnée de neuf étapes, chacune avec un titre de niveau 3 qui dit son état en mots (« faite », « à faire, étape en cours », « pas encore disponible »), une coche ou un cercle doublant ce mot, et un lien vers l'écran existant. Étape en cours : `aria-current="step"` et fond `accent-soft`. Progression : une phrase dans `role=status`, doublée d'une barre décorative (`aria-hidden`, piste `rule`, remplissage `accent`) ; pas de `<progress>` natif, dont le rendu ignore les jetons. Les étapes non lues dans la base ont une case « J'ai terminé l'étape n ».
- **Candidatures** (`features/applications/ApplicationsPage.tsx`, L24) : vue tableau, une ligne par candidature avec un en-tête de ligne (poste, entreprise, « Détails » repliables). Sous 672 px de conteneur (requête `@container`), les cellules s'empilent et chaque valeur reprend le titre de sa colonne. Filtres dans un élément `search`, nombre de résultats dans `role=status`. Une relance dépassée est écrite « …, dépassée » en `danger`, celle du jour « Aujourd'hui » en `warning` : le mot porte le sens, la couleur le double. Formulaire dans `EditorFrame`, au-dessus du tableau ; un titre de niveau 2 masqué garde l'ordre des titres.
- **Kanban des candidatures** (`ApplicationsBoard.tsx`, L25) : une section par statut (titre de niveau 3 et nombre), sur fond `sunken`, en grille `auto-fill` de 12,5 rem qui passe à la ligne. Cartes sur `surface` avec bordure `rule`. Le déplacement passe par une liste « Statut » nommée d'après la carte ; le focus suit la carte dans sa nouvelle colonne. Depuis L33, la carte se glisse aussi (poignée `GripVertical` décorative, curseur « saisir ») ; la colonne qui l'accepte prend un contour pointillé `accent` ; glisser est désactivé pendant une saisie ou un enregistrement. Bloc « À relancer » en tête de page sur `warning-subtle`.
- **Tableau de bord** (`DashboardPage.tsx`, L26) : chiffres clés en liste, sans carte ni ombre : un filet `rule` à gauche, le nombre en serif à chiffres tabulaires, le libellé en lien, la définition en `ink-muted`. Les blocs sont des `Section` sur deux colonnes au-delà de `@3xl`. Un bloc vide est une phrase et un lien, jamais un graphique ni un chiffre inventé.
- **CV ciblé** (`features/offers/TargetedCvPage.tsx`, L20) : une proposition = une phrase d'action, sa raison, un « Attention » s'il y a un risque, puis Accepter / Refuser, sans choix fait d'avance. « Tout accepter » vaut pour un groupe, jamais pour la page. Les manques sont dits avant les propositions. La comparaison est faite de listes numérotées, avec les écarts écrits : « (ajouté) », « (modifié) », « Retiré : ».
- **Focus du titre de page** (`ui/Layout.tsx`) : le titre reçoit le focus en changeant de page, jamais pendant une saisie.
