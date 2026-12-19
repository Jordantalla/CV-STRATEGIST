import { describe, expect, it } from "vitest";
import { canRedo, canUndo, COALESCE_MS, createHistory, HISTORY_LIMIT, record, redo, undo } from "./history";

const same = (a: string, b: string) => a === b;

describe("historique annuler / rétablir", () => {
  it("annule puis rétablit dans l'ordre", () => {
    let h = createHistory("a");
    h = record(h, "b", same, undefined, 0);
    h = record(h, "c", same, undefined, 10);
    expect(canUndo(h)).toBe(true);
    h = undo(h);
    expect(h.present).toBe("b");
    h = undo(h);
    expect(h.present).toBe("a");
    expect(canUndo(h)).toBe(false);
    expect(undo(h)).toBe(h);
    h = redo(h);
    expect(h.present).toBe("b");
    expect(canRedo(h)).toBe(true);
  });

  it("une nouvelle modification après une annulation efface ce qui pouvait être rétabli", () => {
    let h = record(record(createHistory("a"), "b", same), "c", same);
    h = record(undo(h), "x", same);
    expect(h.present).toBe("x");
    expect(canRedo(h)).toBe(false);
    expect(redo(h)).toBe(h);
  });

  it("regroupe les frappes d'un même champ, pas celles de champs différents ni espacées", () => {
    let h = createHistory("");
    h = record(h, "B", same, "titre", 0);
    h = record(h, "Bo", same, "titre", 300);
    h = record(h, "Bon", same, "titre", 600);
    expect(h.past).toEqual([""]);
    h = record(h, "Bonj", same, "titre", 600 + COALESCE_MS);
    expect(h.past).toEqual(["", "Bon"]);
    h = record(h, "Bonjo", same, "autre", 600 + COALESCE_MS + 10);
    expect(h.past).toEqual(["", "Bon", "Bonj"]);
    // Après une annulation, la frappe suivante ouvre une nouvelle étape.
    h = record(undo(h), "Bonjx", same, "autre", 600 + COALESCE_MS + 20);
    expect(h.past).toEqual(["", "Bon", "Bonj"]);
  });

  it("ignore un état identique et borne la longueur de l'historique", () => {
    const h = createHistory("a");
    expect(record(h, "a", same)).toBe(h);
    let long = createHistory(0);
    for (let i = 1; i <= HISTORY_LIMIT + 20; i++) long = record(long, i, (a, b) => a === b);
    expect(long.past).toHaveLength(HISTORY_LIMIT);
    expect(long.past[0]).toBe(20);
  });
});
