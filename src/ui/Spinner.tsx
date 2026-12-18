import { LoaderCircle } from "lucide-react";

/** Indicateur d'activité décoratif : l'état est toujours aussi annoncé en texte. */
export function Spinner({ className = "" }: { className?: string }) {
  return <LoaderCircle aria-hidden="true" className={`size-4 animate-spin motion-reduce:animate-none ${className}`} />;
}
