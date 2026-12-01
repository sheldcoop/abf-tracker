import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { loadAppConfig } from "./config/app-config";
import { createDataService } from "./services/service-factory";
import { loadCurrentUser } from "./identity/current-user";
import "./styles/tokens.css";
import "./styles/shell.css";
import "./styles/dashboard.css";
import "./styles/components.css";
import "./styles/pairs.css";
import "./styles/pet2edge.css";
import "./styles/analytics.css";
import "./styles/home.css";

const config = loadAppConfig();
const root = createRoot(document.getElementById("root")!);

void loadCurrentUser().then((currentUser) => {
  root.render(
    <StrictMode>
      <App appName={config.appName} dataService={createDataService(config)} currentUser={currentUser} />
    </StrictMode>,
  );
});
