import type { AppRuntimeConfig } from "../config/app-config";
import { LocalAbfRepository } from "../repositories/local-abf-repository";
import { SharePointAbfRepository } from "../repositories/sharepoint-abf-repository";
import { DataverseAbfRepository } from "../repositories/dataverse-abf-repository";
import { RepositoryAbfDataService } from "./abf-service";

export function createDataService(config: AppRuntimeConfig): RepositoryAbfDataService {
  switch (config.dataBackend) {
    case "local":
      return new RepositoryAbfDataService(new LocalAbfRepository());
    case "sharepoint":
      return new RepositoryAbfDataService(new SharePointAbfRepository(config.sharePointSiteUrl, config.sharePointLists));
    case "dataverse":
      return new RepositoryAbfDataService(
        new DataverseAbfRepository(config.dataverseEnvironmentUrl, config.dataverseApiVersion),
      );
  }
}

