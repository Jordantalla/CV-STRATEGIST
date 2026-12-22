// CV Strategist — modèles à une colonne 4 à 7 (§6, L30) : même structure que
// « ATS minimaliste », lisible par les logiciels de recrutement ; seuls le ton
// des titres, la présentation des entrées et des listes changent.
//
// style :
//   caps    — titres de rubrique en capitales (International, Management)
//   use-serif — titres et nom en caractères à empattements (Management)
//   org-first — l'organisme d'abord, en gras (Expérience confirmée)
//   inline  — compétences et langues en ligne, séparées par des points (Technique)
//   rule    — filet sous chaque titre

#import "common.typ": body-font, space-factor, serif, contacts, entry-head, entry, inline-list

#let render(cv, caps: false, use-serif: false, org-first: false, inline: false, rule: true) = {
  let L = cv.layout
  let f = space-factor(L)
  let accent = rgb(L.accent)
  let muted = rgb("#57606a")
  let title-font = if use-serif { serif } else { body-font(L) }

  set page(paper: "a4", margin: L.margin_mm * 1mm)
  set text(font: body-font(L), size: L.font_size * 1pt, lang: cv.lang, fill: rgb("#1a1c1e"))
  set par(leading: 0.55em, spacing: 0.75em * f)
  set list(indent: 0.6em, body-indent: 0.5em, spacing: 0.45em * f)

  show heading.where(level: 1): it => block(below: 0.45em * f, text(font: title-font, size: 2.1em, weight: "semibold", bottom-edge: "descender", it.body))
  show heading.where(level: 2): it => block(above: 1.2em * f, below: 0.6em * f, sticky: true)[
    #text(font: title-font, size: 1.1em, weight: "bold", fill: accent, tracking: if caps { 0.04em } else { 0em }, if caps { upper(it.body) } else { it.body })
    #if rule {
      v(-0.55em)
      line(length: 100%, stroke: 0.5pt + accent)
    }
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
        let head = if org-first and e.org != none {
          [*#e.org* — #e.title]
        } else {
          [*#e.title*#if e.org != none [ — #e.org]]
        }
        entry(entry-head(head, e.period, muted), e.place, e.bullets, muted, scale: f)
      }
    } else if s.kind == "list" {
      if inline { par(inline-list(s.items)) } else { list(..s.items) }
    }
  }
}
