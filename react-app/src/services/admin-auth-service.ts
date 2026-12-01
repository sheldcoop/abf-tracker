export type AdminAuthBackend = "local-pin" | "entra-id";

export interface AdminAuthService {
  readonly backend: AdminAuthBackend;
  unlock(pin: string): Promise<boolean>;
  lock(): void;
  isUnlocked(): boolean;
}

const SESSION_KEY = "abf_admin_unlocked";
const DEV_PIN = import.meta.env.VITE_LOCAL_ADMIN_PIN ?? "";

class LocalPinAdminAuthService implements AdminAuthService {
  readonly backend = "local-pin" as const;

  async unlock(pin: string): Promise<boolean> {
    if (!DEV_PIN) {
      throw new Error("Local admin authentication is not configured. Set VITE_LOCAL_ADMIN_PIN for development.");
    }
    const ok = pin === DEV_PIN;
    if (ok) sessionStorage.setItem(SESSION_KEY, "1");
    return ok;
  }

  lock(): void {
    sessionStorage.removeItem(SESSION_KEY);
  }

  isUnlocked(): boolean {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  }
}

class EntraIdAdminAuthService implements AdminAuthService {
  readonly backend = "entra-id" as const;

  unlock(): Promise<boolean> {
    return Promise.reject(new Error("Microsoft Entra ID admin auth is not configured in this build."));
  }

  lock(): void {
    sessionStorage.removeItem(SESSION_KEY);
  }

  isUnlocked(): boolean {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  }
}

export function createAdminAuthService(backend: AdminAuthBackend): AdminAuthService {
  switch (backend) {
    case "local-pin":
      return new LocalPinAdminAuthService();
    case "entra-id":
      return new EntraIdAdminAuthService();
  }
}
