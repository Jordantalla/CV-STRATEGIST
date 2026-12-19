// CV Strategist — modèle « Étudiant / Junior ».
// Une colonne compacte pour tenir sur une page : formation et projets mis en
// avant (ordre conseillé des rubriques), compétences et langues en ligne.
// Aucun élément graphique porteur d'information : sûr pour les ATS.

#import "common.typ": body-font, space-factor, sans, contacts, inline-list, entry-head, entry

#let render(cv) = {
  let L = cv.layout
  let f = space-factor(L)
  let accent = rgb(L.accent)
  let ink = rgb("#1a1c1e")
  let muted = rgb("#57606a")
  let rule = rgb("#d5dae0")

  set page(paper: "a4", margin: L.margin_mm * 1mm)
  set text(font: body-font(L), size: L.font_size * 1pt, lang: cv.lang, fill: ink)
  set par(leading: 0.5em, spacing: 0.65em * f)
  set list(indent: 0.5em, body-indent: 0.45em, spacing: 0.38em * f)

  show heading.where(level: 1): it => block(below: 0.4em * f, text(size: 2em, weight: "bold", bottom-edge: "descender", it.body))
  show heading.where(level: 2): it => block(above: 1em * f, below: 0.5em * f, sticky: true)[
    #text(size: 1.08em, weight: "bold", fill: accent, it.body)
    #v(-0.6em)
    #line(length: 100%, stroke: 0.6pt + rule)
  ]

  // En-tête centré : nom, objectif, coordonnées, filet de couleur.
  align(center)[
    #heading(level: 1, cv.person.name)
    #if cv.person.headline != none {
      block(below: 0.4em * f, text(size: 1.12em, weight: "semibold", fill: accent, cv.person.headline))
    }
    #text(fill: muted, contacts(cv.person.contacts))
  ]
  v(0.2em)
  line(length: 100%, stroke: 1.2pt + accent)

  for s in cv.sections {
    if s.break_before { pagebreak(weak: true) }
    heading(level: 2, s.title)
    if s.kind == "text" {
      par(s.text)
    } else if s.kind == "entries" {
      for e in s.entries {
        entry(entry-head([*#e.title*#if e.org != none [ — #e.org]], e.period, muted), e.place, e.bullets, muted, gap: 0.4em, below: 0.75em, scale: f)
      }
    } else if s.kind == "list" {
      par(inline-list(s.items))
    }
  }
}
