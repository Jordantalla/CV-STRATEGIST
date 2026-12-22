// CV Strategist — point d'entrée du rendu. Les données arrivent en JSON
// (sys.inputs.data) ; le modèle choisi met en page le même contenu (D-022).

#import "ats_minimal.typ": render as ats-minimal
#import "modern.typ": render as modern
#import "junior.typ": render as junior
#import "single.typ": render as single

#let cv = json(bytes(sys.inputs.data))
#set document(title: cv.person.name + " — CV", author: cv.person.name)

#if cv.template == "modern" {
  modern(cv)
} else if cv.template == "junior" {
  junior(cv)
} else if cv.template == "technical" {
  single(cv, inline: true)
} else if cv.template == "management" {
  single(cv, caps: true, use-serif: true)
} else if cv.template == "experienced" {
  single(cv, org-first: true)
} else if cv.template == "international" {
  single(cv, caps: true, rule: false)
} else {
  ats-minimal(cv)
}
