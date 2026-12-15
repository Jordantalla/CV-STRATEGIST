import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PocStatus } from "./features/poc/PocStatus";
import "./styles.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Élément racine #root introuvable dans index.html.");
}

createRoot(root).render(
  <StrictMode>
    <PocStatus />
  </StrictMode>,
);
