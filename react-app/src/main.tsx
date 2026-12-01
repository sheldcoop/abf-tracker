import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { loadAppConfig } from "./config/app-config";
import { createDataService } from "./services/service-factory";
import { createAdminAuthService } from "./services/admin-auth-service";
import "./styles/app.css";

const config = loadAppConfig();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App
      appName={config.appName}
      dataService={createDataService(config)}
      adminAuthService={createAdminAuthService(config.adminAuthBackend)}
    />
  </StrictMode>,
);

