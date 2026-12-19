// CV Strategist — éléments communs aux modèles.
// Les chaînes du CV sont insérées comme du TEXTE, jamais évaluées comme du
// balisage Typst : aucun modèle n'appelle `eval`.

#let sans = "Source Sans 3"
#let serif = "Libertinus Serif"

// Réglages de l'utilisateur (D-023) : police du texte et espacement vertical.
#let body-font(L) = if L.body_font == "serif" { serif } else { sans }
#let space-factor(L) = if L.spacing == "compact" { 0.8 } else if L.spacing == "airy" { 1.25 } else { 1.0 }

// Coordonnée : les adresses e-mail et web deviennent des liens cliquables.
// Seuls les schémas mailto: et https:// sont produits.
#let contact(c) = {
  if c.contains("@") and not c.contains(" ") and not c.contains("/") {
    link("mailto:" + c, c)
  } else if c.starts-with("https://") {
    link(c, c)
  } else if lower(c).contains(regex("^[a-z0-9-]+(\\.[a-z0-9-]+)+(/\\S*)?$")) {
    link("https://" + c, c)
  } else {
    c
  }
}

// Ligne de coordonnées. Chaque coordonnée est insécable (box) : un ATS doit
// lire une adresse complète, jamais coupée en fin de ligne. Une coordonnée
// plus longue que la ligne est signalée par l'analyse « hors marges ».
#let contacts(items, sep: "  ·  ") = items.map(c => box(contact(c))).join(sep)

// Liste en ligne (compétences, langues) : un élément court ne se coupe pas.
#let inline-list(items, sep: "  ·  ") = items.map(i => if i.len() > 40 { i } else { box(i) }).join(sep)

// En-tête d'une entrée : intitulé (et organisme) à gauche, période à droite.
#let entry-head(left, period, fill) = grid(
  columns: (1fr, auto),
  column-gutter: 1em,
  left,
  align(right, text(fill: fill, period)),
)

// Entrée complète : en-tête, ligne secondaire (organisme, lieu) facultative,
// puis les puces. Un même écart vertical sépare chaque ligne de l'entrée ;
// l'entrée reste sécable d'une page à l'autre.
#let entry(head, sub, bullets, fill, gap: 0.45em, below: 0.9em, scale: 1.0) = block(below: below * scale)[
  #set block(spacing: gap * scale)
  #set par(spacing: gap * scale)
  #head
  #if sub != none { par(text(fill: fill, sub)) }
  #if bullets.len() > 0 { list(..bullets) }
]
