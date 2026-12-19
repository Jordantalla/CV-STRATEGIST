// CV Strategist — modèle « Professionnel moderne ».
// Hiérarchie forte : nom et titres de rubrique en Libertinus Serif, texte en
// Source Sans 3, titres de rubrique dans une marge à gauche. Couleur discrète,
// réservée au titre du poste et aux titres de rubrique. L'ordre de lecture
// reste linéaire (titre, puis contenu), mais la mise en page en deux colonnes
// est signalée à l'utilisateur comme moins sûre pour certains ATS anciens.

#import "common.typ": body-font, space-factor, sans, serif, contacts, inline-list, entry-head, entry

#let render(cv) = {
  let L = cv.layout
  let f = space-factor(L)
  let accent = rgb(L.accent)
  let ink = rgb("#1c1f23")
  let muted = rgb("#5b636b")
  let rule = rgb("#c9cfd5")
  let side = 23%

  set page(paper: "a4", margin: L.margin_mm * 1mm)
  set text(font: body-font(L), size: L.font_size * 1pt, lang: cv.lang, fill: ink)
  set par(leading: 0.55em, spacing: 0.7em * f)
  set list(indent: 0em, body-indent: 0.55em, spacing: 0.42em * f, marker: text(fill: muted, [–]))

  show heading.where(level: 1): it => block(below: 0.5em * f, text(font: serif, size: 2.5em, weight: "semibold", bottom-edge: "descender", it.body))
  show heading.where(level: 2): it => text(font: serif, size: 1.18em, weight: "semibold", fill: accent, it.body)

  // En-tête : nom, titre visé, coordonnées, puis un filet sur toute la largeur.
  heading(level: 1, cv.person.name)
  if cv.person.headline != none {
    block(below: 0.45em * f, text(size: 1.2em, fill: accent, cv.person.headline))
  }
  text(fill: muted, contacts(cv.person.contacts))
  v(0.5em)
  line(length: 100%, stroke: 0.8pt + rule)

  for s in cv.sections {
    if s.break_before { pagebreak(weak: true) }
    let body = if s.kind == "text" {
      par(s.text)
    } else if s.kind == "entries" {
      for e in s.entries {
        let sub = (e.org, e.place).filter(x => x != none)
        entry(
          entry-head(text(weight: "semibold", e.title), e.period, muted),
          if sub.len() > 0 { sub.join("  ·  ") },
          e.bullets,
          muted,
          below: 0.95em,
          scale: f,
        )
      }
    } else if s.kind == "list" {
      par(inline-list(s.items))
    }
    block(above: 1.35em * f, below: 0em * f, grid(
      columns: (side, 1fr),
      column-gutter: 1.2em,
      heading(level: 2, s.title),
      body,
    ))
  }
}
