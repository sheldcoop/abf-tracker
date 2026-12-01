/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_NAME?: string;
  readonly VITE_DATA_BACKEND?: "local" | "sharepoint";
  readonly VITE_PEOPLE_BACKEND?: "mock" | "m365";
  readonly VITE_ADMIN_AUTH_BACKEND?: "local-pin" | "entra-id";
  readonly VITE_LOCAL_ADMIN_PIN?: string;
  readonly VITE_ALLOW_LOCAL_CUSTOM_PEOPLE?: string;
  readonly VITE_SHAREPOINT_SITE_URL?: string;
  readonly VITE_SHAREPOINT_PLAN_LIST?: string;
  readonly VITE_M365_TENANT_ID?: string;
  readonly VITE_M365_CLIENT_ID?: string;
  readonly VITE_M365_AUTHORITY?: string;
  readonly VITE_M365_GRAPH_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
