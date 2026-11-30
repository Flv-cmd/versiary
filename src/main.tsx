import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "./styles.css";
import App from "./App";
import { ContextMenu } from "./components/ContextMenu";
import { ToastProvider } from "./ui";
import { applyTheme, loadTheme } from "./theme";

applyTheme(loadTheme());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ToastProvider>
      <App />
      <ContextMenu />
    </ToastProvider>
  </StrictMode>,
);
