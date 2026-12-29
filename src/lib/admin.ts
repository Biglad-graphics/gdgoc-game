// The chapter admin. This email decides the game of the week and match
// length from /admin. The real gate is the server-side check in
// /api/admin (session email must match before any write); hiding links
// in the UI is only cosmetic.
export const ADMIN_EMAIL = "bigladgraphics@gmail.com";

export function isAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email) && email!.trim().toLowerCase() === ADMIN_EMAIL;
}
