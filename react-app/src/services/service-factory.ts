import type { AbfData } from "../types/abf";
import type { AppRuntimeConfig } from "../config/app-config";
import { LocalAbfRepository } from "../repositories/local-abf-repository";
import { SharePointAbfRepository } from "../repositories/sharepoint-abf-repository";
import { SharePointJsonRepository } from "../repositories/sharepoint-json-repository";
import { DataverseAbfRepository } from "../repositories/dataverse-abf-repository";
import { PowerAppsListClient } from "../repositories/sharepoint/list-client";
import { legacyStore } from "../store/abf-store";
import { RepositoryAbfDataService } from "./abf-service";

/** The legacy seed: default settings, profiles, projects and build-ups for an empty site. */
const seed = () => legacyStore()._pure.migrate(legacyStore()._pure.validateAndFill(legacyStore()._pure.seedData())) as AbfData;

export function createDataService(config: AppRuntimeConfig): RepositoryAbfDataService {
  switch (config.dataBackend) {
    case "local":
      return new RepositoryAbfDataService(new LocalAbfRepository());
    case "sharepoint":
      return new RepositoryAbfDataService(new SharePointAbfRepository(new PowerAppsListClient(), config.sharePointLists, seed));
    case "sharepoint-json":
      return new RepositoryAbfDataService(new SharePointJsonRepository(new PowerAppsListClient(), config.sharePointLists.document, seed));
    case "dataverse":
      return new RepositoryAbfDataService(new DataverseAbfRepository(config.dataverseEnvironmentUrl, config.dataverseApiVersion));
  }
}
