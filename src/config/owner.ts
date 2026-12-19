/**
 * ONE-TIME OWNER SECURITY SETUP:
 * Add the Owner Gmail address(es) in lowercase inside OWNER_EMAILS below
 * (or set VITE_ADMIN_EMAIL in your environment variables).
 *
 * Strictly ONLY verified Google accounts whose email matches this exact list
 * can see or access the Owner Admin Panel, Smartboard, Poll Controls,
 * Registered Students Management, or Leaderboard Edit/Delete actions.
 * Every other Gmail account (or logged-out guest) is treated strictly as a Student.
 */
const ENV_OWNER = import.meta.env.VITE_ADMIN_EMAIL ? String(import.meta.env.VITE_ADMIN_EMAIL) : '';

export const OWNER_EMAILS: readonly string[] = Array.from(
  new Set(
    ['pramodshaw29@gmail.com', ENV_OWNER]
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  )
);

export function isOwnerEmail(email?: string | null, emailVerified?: boolean): boolean {
  if (!email || !emailVerified) return false;
  return OWNER_EMAILS.includes(email.trim().toLowerCase());
}
