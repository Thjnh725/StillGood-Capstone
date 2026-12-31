import React from "react";
import { createRoot } from "react-dom/client";
import { MarketplaceProvider } from "../features/shared/marketplace-provider";
import { MarketplaceShell } from "../components/layout/marketplace-shell";
import { StaticMarketplaceRouter } from "./marketplace-router";
import "../app/globals.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <MarketplaceProvider><MarketplaceShell><StaticMarketplaceRouter /></MarketplaceShell></MarketplaceProvider>
  </React.StrictMode>,
);
