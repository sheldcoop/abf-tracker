import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { loadAppConfig } from "./config/app-config";
import { createDataService } from "./services/service-factory";
import { loadCurrentUser } from "./identity/current-user";
import "./styles/app.css";
import "./styles/compat.css";
import "./styles/react-extras.css";

const config = loadAppConfig();
const root = createRoot(document.getElementById("root")!);

// Shown at once, while the Microsoft sign-in is read (no black screen at start).
root.render(<div className="gate"><div className="gate-card" role="status" aria-live="polite">
  <div className="gate-brand"><strong>{config.appName} v2</strong></div>
  <h1>Starting…</h1><p className="gate-lead">Signing you in and loading the data.</p>
</div></div>);

void loadCurrentUser().then((currentUser) => {
  root.render(
    <StrictMode>
      <App appName={config.appName} dataService={createDataService(config)} currentUser={currentUser} />
    </StrictMode>,
  );
});
