import { describe, expect, it } from "vitest";
import { userMessage } from "./errors";
import { CommandError, NativeUnavailableError } from "./ipc";

describe("userMessage", () => {
  it("explique les erreurs de validation par champ", () => {
    expect(userMessage(new CommandError({ kind: "validation", field: "title", code: "required" })))
      .toBe("L'intitulé est obligatoire.");
    expect(userMessage(new CommandError({ kind: "validation", field: "description", code: "too_long" })))
      .toBe("La description est trop longue.");
    expect(userMessage(new CommandError({ kind: "validation", field: "title", code: "too_long" })))
      .toBe("L'intitulé est trop long.");
  });

  it("donne une action à l'utilisateur pour chaque catégorie", () => {
    expect(userMessage(new CommandError({ kind: "not_found" }))).toMatch(/actualisez/);
    expect(userMessage(new CommandError({ kind: "storage" }))).toMatch(/réessayez/);
    expect(userMessage(new NativeUnavailableError())).toMatch(/application de bureau/);
  });

  it("ne révèle jamais le détail d'une erreur inconnue", () => {
    const message = userMessage(new Error("SQLITE_CONSTRAINT: CHECK failed: job_target at C:\\Users\\x"));
    expect(message).not.toMatch(/SQLITE|C:\\/);
  });

  it("explique un document Word généré invalide", () => {
    const e = new CommandError({ kind: "validation", field: "docx", code: "not_docx" });
    expect(userMessage(e)).toBe("Le document Word généré n'est pas valide.");
  });

  it("explique chaque refus d'import sans détail technique", () => {
    const e = new CommandError({ kind: "validation", field: "import", code: "extension_mismatch" });
    expect(userMessage(e)).toMatch(/ne correspond pas à son contenu/);
    const unknown = new CommandError({ kind: "validation", field: "import", code: "code_inconnu" });
    expect(userMessage(unknown)).toBe("Le fichier est endommagé ou incomplet : il n'a pas pu être lu.");
  });

  it("explique les erreurs liées à la clé d'API", () => {
    expect(userMessage(new CommandError({ kind: "validation", field: "api_key", code: "required" }))).toBe(
      "La clé d'API est obligatoire.",
    );
    expect(userMessage(new CommandError({ kind: "validation", field: "api_key", code: "too_long" }))).toBe(
      "La clé d'API est trop longue.",
    );
    expect(userMessage(new CommandError({ kind: "validation", field: "api_key", code: "format" }))).toMatch(
      /ni espace ni retour à la ligne/,
    );
    expect(userMessage(new CommandError({ kind: "secret_store" }))).toMatch(/Gestionnaire d'identification/);
  });
});
