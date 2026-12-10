/**
 * Server-only checks shared by every entry point that creates or edits staff accounts.
 * `admin` is the service-role client; every decision here is taken from stored records, never from the request.
 */

const TAKEN = "Ин почта аллакай ба ҳисоби дигар тааллуқ дорад. Почтаи дигарро ворид кунед.";

/** True when the user owns this company: the company row names them, or they hold the owner role inside it. */
export async function isCompanyOwner(admin: any, userId: string, companyId: string | null | undefined): Promise<boolean> {
  if (!companyId) return false;
  const [owned, prof, role] = await Promise.all([
    admin.from("companies").select("id").eq("id", companyId).eq("owner_user_id", userId).maybeSingle(),
    admin.from("profiles").select("company_id").eq("id", userId).maybeSingle(),
    admin.from("user_roles").select("role").eq("user_id", userId).eq("role", "owner").maybeSingle(),
  ]);
  if (owned.data) return true;
  return !!role.data && prof.data?.company_id === companyId;
}

export async function isPlatformAdmin(admin: any, userId: string): Promise<boolean> {
  const { data } = await admin.from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle();
  return !!data;
}

/** Only the owner of the company (or a platform admin) passes. */
export async function assertCompanyOwner(admin: any, userId: string, companyId: string | null | undefined, message = "Танҳо соҳиби ширкат") {
  if (await isCompanyOwner(admin, userId, companyId)) return;
  if (await isPlatformAdmin(admin, userId)) return;
  throw new Error(message);
}

/** The owner, a platform admin, or an active director (partner) of the company passes. */
export async function assertCompanyOwnerOrDirector(admin: any, userId: string, companyId: string, message = "Танҳо соҳиби ширкат") {
  if (await isCompanyOwner(admin, userId, companyId)) return;
  if (await isPlatformAdmin(admin, userId)) return;
  const { data } = await admin.from("company_directors").select("id")
    .eq("company_id", companyId).eq("user_id", userId).eq("is_active", true).maybeSingle();
  if (!data) throw new Error(message);
}

/** Finds a sign-in account by email, or null. */
export async function findAccountIdByEmail(admin: any, email: string): Promise<string | null> {
  const target = email.trim().toLowerCase();
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    const users = (data?.users ?? []) as { id: string; email?: string | null }[];
    const found = users.find(user => (user.email ?? "").toLowerCase() === target);
    if (found) return found.id;
    if (users.length < 200) return null;
  }
  return null;
}

/**
 * An existing sign-in account may be reused only when it is already an ordinary member of this same company.
 * Anyone else's account (another company, no company, an owner, a platform admin) is refused before any write,
 * because typing somebody's email proves nothing about owning their mailbox.
 */
export async function assertReusableAccount(admin: any, targetUserId: string, companyId: string) {
  const [prof, owned, role, pa] = await Promise.all([
    admin.from("profiles").select("company_id").eq("id", targetUserId).maybeSingle(),
    admin.from("companies").select("id").eq("owner_user_id", targetUserId).limit(1),
    admin.from("user_roles").select("role").eq("user_id", targetUserId).eq("role", "owner").maybeSingle(),
    admin.from("platform_admins").select("user_id").eq("user_id", targetUserId).maybeSingle(),
  ]);
  if (prof.data?.company_id !== companyId || owned.data?.length || role.data || pa.data) throw new Error(TAKEN);
}
