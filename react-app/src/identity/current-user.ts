import type { AbfData } from "../types/abf";

/** The person using the app. In Power Apps this comes from the Microsoft sign-in. */
export interface CurrentUser {
  name: string;
  email: string;
  /** "power-apps" when signed in through Power Apps, "local" for the development stand-in. */
  source: "power-apps" | "local";
}

const LOCAL_USER: CurrentUser = {
  name: (import.meta.env.VITE_DEV_USER_NAME ?? "").trim() || "Local Admin",
  email: (import.meta.env.VITE_DEV_USER_EMAIL ?? "").trim() || "local.admin@example.invalid",
  source: "local",
};

/**
 * Reads the signed-in user from the Power Apps host. Outside Power Apps (local development)
 * the host never answers, so after a short wait we fall back to the local stand-in user.
 */
export async function loadCurrentUser(timeoutMs = 1500): Promise<CurrentUser> {
  try {
    const { getContext } = await import("@microsoft/power-apps/app");
    const context = await Promise.race([
      getContext(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
    ]);
    const email = context.user?.userPrincipalName?.trim();
    if (email) return { name: context.user.fullName?.trim() || email, email, source: "power-apps" };
  } catch {
    // Not running inside Power Apps.
  }
  return LOCAL_USER;
}

function sameEmail(a?: string, b?: string): boolean {
  return Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());
}

/** Finds the ABF user row for the signed-in person: by email first, then by display name. */
export function findUserRow(user: CurrentUser, data: AbfData | null) {
  if (!data) return undefined;
  return (
    data.users.find((row) => sameEmail(row.email, user.email)) ??
    data.users.find((row) => row.name.trim().toLowerCase() === user.name.trim().toLowerCase())
  );
}

/** The local stand-in is always an admin so every screen can be tested without Power Apps. */
export function isAdmin(user: CurrentUser, data: AbfData | null): boolean {
  if (user.source === "local") return true;
  if (needsAdminSetup(data)) return true;
  const row = findUserRow(user, data);
  return Boolean(row?.active && row.is_admin);
}

/**
 * First-time setup: while no active admin has an email, nobody could be matched as admin,
 * so the signed-in person is treated as one until they add their email in Settings > Users.
 */
export function needsAdminSetup(data: AbfData | null): boolean {
  return Boolean(data && !data.users.some((u) => u.active && u.is_admin && u.email));
}

/** The id written to the audit log: the matching user row, or the email when there is none yet. */
export function actorIdFor(user: CurrentUser, data: AbfData | null): string {
  return findUserRow(user, data)?.id ?? user.email;
}
