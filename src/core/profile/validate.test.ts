import { describe, expect, it } from "vitest";
import { checkUrl, emailCode, fieldCode, LIMITS, missingEssentials, phoneCode, validateProfile, type ProfileField } from "./validate";

// Mêmes cas que les tests Rust (src-tauri/src/db/profile.rs) : les deux validations doivent concorder.

const empty = () => Object.fromEntries(Object.keys(LIMITS).map((k) => [k, ""])) as Record<ProfileField, string>;

describe("adresses e-mail", () => {
  it.each(["a@b.fr", "prenom.nom+cv@exemple-site.org", "zoé@exemple.fr"])("accepte %s", (v) => {
    expect(emailCode(v)).toBeNull();
  });
  it.each(["sans-arobase", "a@b", "a@@b.fr", "a@b.fr@c.fr", "a b@c.fr", "@b.fr", "a@.fr", "a@b..fr", "a@b_c.fr"])(
    "refuse %s",
    (v) => expect(emailCode(v)).toBe("format"),
  );
});

describe("téléphones", () => {
  it.each(["+33 6 12 34 56 78", "06.12.34.56.78", "(514) 555-0199", "+237 6 99 99 99 99"])("accepte %s", (v) => {
    expect(phoneCode(v)).toBeNull();
  });
  it.each(["12345", "06 12 34 56 78 ext", "33+612345678", "téléphone"])("refuse %s", (v) => {
    expect(phoneCode(v)).toBe("format");
  });
  it("au-delà de 30 caractères : trop long", () => {
    expect(phoneCode("+33 6 12 34 56 78 90 12 34 56 7")).toBe("too_long");
  });
});

describe("liens web", () => {
  const w = (v: string) => checkUrl(v, "website", "any");
  it("ajoute https:// et conserve une adresse complète", () => {
    expect(w("exemple.fr")).toEqual({ url: "https://exemple.fr" });
    expect(w("http://exemple.fr/cv?x=1#a")).toEqual({ url: "http://exemple.fr/cv?x=1#a" });
    expect(w("https://exemple.fr:8443/")).toEqual({ url: "https://exemple.fr:8443/" });
  });
  it.each(["javascript:alert(1)", "file:///C:/x", "ftp://exemple.fr", "data:text/html,x"])("refuse le protocole de %s", (v) => {
    expect(w(v)).toEqual({ code: "scheme" });
  });
  it.each(["https://", "https://localhost", "exemple .fr", "https://exemple.fr:abc", "https://user@exemple.fr", "https://-x.fr"])(
    "refuse la forme de %s",
    (v) => expect(w(v)).toEqual({ code: "format" }),
  );
  it("LinkedIn et GitHub doivent pointer vers leur site", () => {
    expect(checkUrl("fr.linkedin.com/in/exemple", "linkedin", "linkedin")).toEqual({ url: "https://fr.linkedin.com/in/exemple" });
    expect(checkUrl("https://linkedin.com.exemple.fr/in/x", "linkedin", "linkedin")).toEqual({ code: "domain" });
    expect(checkUrl("github.com/exemple", "github", "github")).toEqual({ url: "https://github.com/exemple" });
    expect(checkUrl("https://gitlab.com/exemple", "github", "github")).toEqual({ code: "domain" });
  });
});

describe("validateProfile", () => {
  it("un profil vide est valide : rien n'est imposé", () => {
    expect(validateProfile(empty())).toEqual({});
  });

  it("signale toutes les erreurs à la fois", () => {
    const values = { ...empty(), email: "x", linkedin: "gitlab.com/x", firstName: "é".repeat(81) };
    expect(validateProfile(values)).toEqual({ email: "format", linkedin: "domain", firstName: "too_long" });
  });

  it("compte les caractères, pas les unités UTF-16", () => {
    expect(fieldCode("firstName", "😀".repeat(80))).toBeNull();
    expect(fieldCode("firstName", "😀".repeat(81))).toBe("too_long");
  });

  it("ignore les espaces autour", () => {
    expect(fieldCode("email", "  a@b.fr  ")).toBeNull();
    expect(fieldCode("city", "   ")).toBeNull();
  });
});

describe("missingEssentials", () => {
  it("liste ce qui manque pour un CV, sans rien imposer", () => {
    expect(missingEssentials(empty())).toEqual(["name", "contact", "headline"]);
    const filled = { ...empty(), firstName: "Camille", lastName: "Exemple", phone: "0612345678", headline: "Analyste" };
    expect(missingEssentials(filled)).toEqual([]);
    expect(missingEssentials({ ...filled, lastName: " " })).toEqual(["name"]);
  });
});
