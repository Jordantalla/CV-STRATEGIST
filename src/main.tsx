import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { watchWindowClose } from "./app/closing";
import "./styles.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Élément racine #root introuvable dans index.html.");
}

void watchWindowClose();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
