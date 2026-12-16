// CV Strategist — modèle « ATS minimaliste » (PoC, P0.3).
// Une colonne, titres conventionnels, aucun élément graphique porteur d'information.
// Les données arrivent en JSON (sys.inputs.data) : les chaînes sont insérées
// comme du TEXTE, jamais évaluées comme du balisage Typst.

#let cv = json(bytes(sys.inputs.data))
#let L = cv.layout
#let accent = rgb(L.accent)
#let muted = rgb("#57606a")

#set document(title: cv.person.name + " — CV", author: cv.person.name)
#set page(paper: "a4", margin: L.margin_mm * 1mm)
#set text(font: "Libertinus Serif", size: L.font_size * 1pt, lang: cv.lang)
#set par(leading: 0.55em, spacing: 0.75em)
#set list(indent: 0.6em, body-indent: 0.5em, spacing: 0.45em)

#show heading.where(level: 1): it => block(below: 0.35em, text(size: 2em, weight: "bold", it.body))
#show heading.where(level: 2): it => block(above: 1.2em, below: 0.6em, sticky: true)[
  #text(size: 1.15em, weight: "bold", fill: accent, it.body)
  #v(-0.55em)
  #line(length: 100%, stroke: 0.5pt + accent)
]

= #cv.person.name

#if cv.person.headline != none {
  block(below: 0.4em, text(size: 1.15em, cv.person.headline))
}
// Coordonnées : les adresses e-mail et web deviennent des liens cliquables.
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
// Chaque coordonnée est insécable (box) : un ATS doit lire une adresse
// complète, jamais coupée en fin de ligne. Le retour à la ligne se fait
// entre deux coordonnées. Une coordonnée plus longue que la ligne est
// signalée par l'analyse « hors marges ».
#text(fill: muted, cv.person.contacts.map(c => box(contact(c))).join("  ·  "))

#for s in cv.sections {
  heading(level: 2, s.title)
  if s.kind == "text" {
    par(s.text)
  } else if s.kind == "entries" {
    for e in s.entries {
      block(below: 0.9em)[
        #grid(
          columns: (1fr, auto),
          column-gutter: 1em,
          [*#e.title*#if e.org != none [ — #e.org]],
          align(right, text(fill: muted, e.period)),
        )
        #if e.place != none { v(-0.4em); text(fill: muted, e.place) }
        #if e.bullets.len() > 0 { list(..e.bullets) }
      ]
    }
  } else if s.kind == "list" {
    list(..s.items)
  }
}
