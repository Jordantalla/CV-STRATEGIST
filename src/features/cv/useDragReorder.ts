import { useState, type DragEvent } from "react";

/** Élément en cours de glissement : partagé pour que deux listes ne se mélangent pas. */
let dragging: { list: string; from: number } | null = null;

/**
 * Réordonner une liste au glisser-déposer (HTML natif, souris). Les boutons
 * Monter / Descendre restent l'alternative au clavier et aux lecteurs d'écran.
 * `handle(i)` va sur la poignée, `target(i)` sur l'élément de liste.
 */
export function useDragReorder(list: string, onMove: (from: number, to: number) => void) {
  const [over, setOver] = useState<number | null>(null);

  const accepts = () => dragging?.list === list;

  return {
    /** Où dessiner le repère de dépôt pour l'élément `i`. */
    indicator(i: number): "before" | "after" | null {
      if (over !== i || !dragging || dragging.list !== list || dragging.from === i) return null;
      return dragging.from > i ? "before" : "after";
    },
    isDragged: (i: number) => dragging?.list === list && dragging.from === i,
    handle: (i: number) => ({
      draggable: true,
      onDragStart(e: DragEvent<HTMLElement>) {
        dragging = { list, from: i };
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", "");
        const item = e.currentTarget.closest("li");
        if (item) e.dataTransfer.setDragImage(item, 20, 20);
      },
      onDragEnd() {
        dragging = null;
        setOver(null);
      },
    }),
    target: (i: number) => ({
      onDragOver(e: DragEvent<HTMLElement>) {
        if (!accepts()) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (over !== i) setOver(i);
      },
      onDragLeave(e: DragEvent<HTMLElement>) {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === i ? null : o));
      },
      onDrop(e: DragEvent<HTMLElement>) {
        if (!accepts() || !dragging) return;
        e.preventDefault();
        const from = dragging.from;
        dragging = null;
        setOver(null);
        if (from !== i) onMove(from, i);
      },
    }),
  };
}
