import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { createCore } from "./core";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("missing #root");

createRoot(root).render(
  <StrictMode>
    <App core={createCore()} />
  </StrictMode>,
);
