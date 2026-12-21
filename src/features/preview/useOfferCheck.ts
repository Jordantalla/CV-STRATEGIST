import { useEffect, useRef, useState } from "react";
import { userMessage } from "../../lib/errors";
import { jobOffers, type JobOffer, type OfferReview } from "../../lib/ipc";

export interface OfferCheck {
  /** Offres dont les exigences sont vérifiées. */
  offers: Pick<JobOffer, "id" | "title" | "company">[];
  /** Offre choisie ; "" : aucune. */
  selected: string;
  /** Exigences de l'offre choisie, une fois lues. */
  review: OfferReview | null;
  loading: boolean;
  error: string | null;
  select: (id: string) => void;
}

/** Offre à laquelle le CV est comparé : celle pour laquelle il a été préparé, ou une autre au choix. */
export function useOfferCheck(initial: string | null): OfferCheck {
  const [offers, setOffers] = useState<OfferCheck["offers"]>([]);
  const [selected, setSelected] = useState("");
  const [review, setReview] = useState<OfferReview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef("");

  function select(id: string) {
    latest.current = id;
    setSelected(id);
    setReview(null);
    setError(null);
    if (id === "") return;
    jobOffers
      .review(id)
      .then((r) => {
        if (latest.current === id) setReview(r); // une réponse tardive ne remplace pas un choix plus récent
      })
      .catch((e: unknown) => {
        if (latest.current !== id) return;
        latest.current = "";
        setSelected("");
        setError(userMessage(e));
      });
  }

  useEffect(() => {
    let cancelled = false;
    jobOffers
      .list()
      .then((all) => {
        if (cancelled) return;
        const ready = all.filter((o) => o.requirementCount > 0);
        setOffers(ready);
        if (initial && ready.some((o) => o.id === initial)) select(initial);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(userMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [initial]);

  return { offers, selected, review, loading: selected !== "" && review === null, error, select };
}
