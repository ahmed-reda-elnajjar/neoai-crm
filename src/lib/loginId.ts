// Team members sign in with a short ID the owner picks (e.g. "mona").
// Supabase Auth needs an email, so an ID maps to a private address on a
// domain we never send mail to. Real emails still work as-is.
export const LOGIN_DOMAIN = "team.neoai.us.com";

export function loginIdToEmail(id: string) {
  const v = id.trim().toLowerCase();
  return v.includes("@") ? v : `${v}@${LOGIN_DOMAIN}`;
}

export function emailToLoginId(email: string | null | undefined) {
  if (!email) return "";
  return email.endsWith(`@${LOGIN_DOMAIN}`) ? email.slice(0, -(LOGIN_DOMAIN.length + 1)) : email;
}

export const LOGIN_ID_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/;
export const MIN_PASSWORD = 8;
