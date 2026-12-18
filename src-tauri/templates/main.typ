// CV Strategist — point d'entrée du rendu. Les données arrivent en JSON
// (sys.inputs.data) ; le modèle choisi met en page le même contenu (D-022).

#import "ats_minimal.typ": render as ats-minimal
#import "modern.typ": render as modern
#import "junior.typ": render as junior

#let cv = json(bytes(sys.inputs.data))
#set document(title: cv.person.name + " — CV", author: cv.person.name)

#if cv.template == "modern" {
  modern(cv)
} else if cv.template == "junior" {
  junior(cv)
} else {
  ats-minimal(cv)
}
