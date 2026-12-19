// CV Strategist — modèle « ATS minimaliste » (par défaut).
// Une colonne, titres conventionnels, aucun élément graphique porteur
// d'information : la lecture par un logiciel de recrutement est la priorité.

#import "common.typ": body-font, space-factor, sans, contacts, entry-head, entry

#let render(cv) = {
  let L = cv.layout
  let f = space-factor(L)
  let accent = rgb(L.accent)
  let muted = rgb("#57606a")

  set page(paper: "a4", margin: L.margin_mm * 1mm)
  set text(font: body-font(L), size: L.font_size * 1pt, lang: cv.lang, fill: rgb("#1a1c1e"))
  set par(leading: 0.55em, spacing: 0.75em * f)
  set list(indent: 0.6em, body-indent: 0.5em, spacing: 0.45em * f)

  show heading.where(level: 1): it => block(below: 0.45em * f, text(size: 2.1em, weight: "semibold", bottom-edge: "descender", it.body))
  show heading.where(level: 2): it => block(above: 1.2em * f, below: 0.6em * f, sticky: true)[
    #text(size: 1.12em, weight: "bold", fill: accent, it.body)
    #v(-0.55em)
    #line(length: 100%, stroke: 0.5pt + accent)
  ]

  heading(level: 1, cv.person.name)
  if cv.person.headline != none {
    block(below: 0.4em * f, text(size: 1.15em, cv.person.headline))
  }
  text(fill: muted, contacts(cv.person.contacts))

  for s in cv.sections {
    if s.break_before { pagebreak(weak: true) }
    heading(level: 2, s.title)
    if s.kind == "text" {
      par(s.text)
    } else if s.kind == "entries" {
      for e in s.entries {
        entry(entry-head([*#e.title*#if e.org != none [ — #e.org]], e.period, muted), e.place, e.bullets, muted, scale: f)
      }
    } else if s.kind == "list" {
      list(..s.items)
    }
  }
}
