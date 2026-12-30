import { createHmac } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/server";

// Partner companies that market NeoAI courses with their own link:
//   https://neoai.us.com/courses/<course>?ref=<slug>
// To add a company, add a line here (slug: lowercase letters, digits, dashes).
export const PARTNERS = [
  {
    slug: "smarthinkerz",
    name: "SmarThinkerz Academy",
    short: "SmarThinkerz",
    logo: "/brand/partners/smarthinkerz-wordmark.webp",
    // Co-branded course page: every registration on it is tagged to this partner.
    page: "/courses/smarthinkerz-ai-powered-marketing",
  },
] as const;

export type PartnerSlug = (typeof PARTNERS)[number]["slug"];
export const partnerBySlug = (slug: string) => PARTNERS.find((p) => p.slug === slug);

// Which partner brought which phone number is kept as small files in a private
// storage bucket (no database changes needed):
//   by-phone/<phone>.json  -> first partner that brought this number (never overwritten)
//   <slug>/<phone>.json    -> that partner's list
const BUCKET = "crm-partners";

// Secret key for a partner's own report page (/partner/<key>), derived from the
// server secret so it never has to be stored.
export function partnerKey(slug: string) {
  return createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY || "neoai")
    .update(`partner:${slug}`)
    .digest("hex")
    .slice(0, 32);
}
export const partnerByKey = (key: string) => PARTNERS.find((p) => partnerKey(p.slug) === key);

async function ensureBucket(db: ReturnType<typeof createServiceClient>) {
  const { data } = await db.storage.getBucket(BUCKET);
  if (!data) await db.storage.createBucket(BUCKET, { public: false });
}

// Website form -> "this phone came from <slug>". The first partner to bring a number keeps it.
export async function recordPartnerLead(slug: string, phone: string, page: string) {
  const db = createServiceClient();
  await ensureBucket(db);
  const body = JSON.stringify({ partner: slug, phone, page: page.slice(0, 300), at: new Date().toISOString() });
  const blob = new Blob([body], { type: "application/json" });
  const first = await db.storage.from(BUCKET).upload(`by-phone/${phone}.json`, blob, { upsert: false });
  if (first.error) {
    // Already recorded (for this or another partner): keep the first one.
    return /exist|duplicate/i.test(first.error.message) ? "exists" : Promise.reject(first.error);
  }
  await db.storage.from(BUCKET).upload(`${slug}/${phone}.json`, blob, { upsert: true });
  return "saved";
}

// Email + "send me NeoAI's other offers" choice from the partner's page. The latest form wins.
export async function recordPartnerContact(
  slug: string,
  phone: string,
  c: { email: string; marketing: boolean; consentText: string; page: string },
) {
  const { error } = await createServiceClient().rpc("crm_partner_save_contact", {
    p_slug: slug,
    p_phone: phone,
    p_email: c.email,
    p_marketing: c.marketing,
    p_consent_text: c.consentText.slice(0, 300),
    p_page: c.page.slice(0, 300),
  });
  if (error) throw error;
}

export type PartnerContact = { email: string; marketing_consent: boolean };

// phone -> contact, for one partner. Staff only: the partner's own report never gets this.
export async function partnerContacts(slug: string) {
  const { data, error } = await createServiceClient().rpc("crm_partner_contacts", { p_slug: slug });
  if (error) throw error;
  return new Map((data as (PartnerContact & { phone: string })[]).map((r) => [r.phone, r]));
}

async function phonesOf(db: ReturnType<typeof createServiceClient>, slug: string) {
  const phones: string[] = [];
  for (let offset = 0; offset < 50000; offset += 1000) {
    const { data, error } = await db.storage.from(BUCKET).list(slug, { limit: 1000, offset });
    if (error || !data?.length) break;
    data.forEach((f) => f.name.endsWith(".json") && phones.push(f.name.slice(0, -5)));
    if (data.length < 1000) break;
  }
  return phones;
}

export type PartnerLead = {
  uid: string;
  replied: boolean;
  partner_slug: string;
  partner_name: string;
  name: string | null;
  phone: string | null;
  track: string | null;
  stage: string;
  assigned_agent_name: string | null;
  created_at: string;
};

type LeadRow = Omit<PartnerLead, "partner_slug" | "partner_name"> & { contact_phone: string | null };

// Every lead that came through a partner (server-only; callers check the user's role first).
// A lead counts for a partner when its number was recorded from the partner's link, or when
// its saved website form carries "ref=<slug>" (supabase/migrations/20261230_crm_partner_functions.sql).
export async function partnerLeads(): Promise<PartnerLead[]> {
  const db = createServiceClient();
  const byUid = new Map<string, PartnerLead>();
  for (const p of PARTNERS) {
    const { data, error } = await db.rpc("crm_partner_leads", { p_slug: p.slug, p_phones: await phonesOf(db, p.slug) });
    if (error) throw error;
    (data as LeadRow[]).forEach(({ contact_phone, ...l }) => {
      if (byUid.has(l.uid)) return; // the first partner keeps the customer
      byUid.set(l.uid, { ...l, phone: contact_phone || l.phone || l.uid, partner_slug: p.slug, partner_name: p.name });
    });
  }
  return [...byUid.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

// ---- Numbers shown to staff and to the partner itself -------------------------------
export function partnerStats(rows: { stage: string; replied: boolean; created_at: string }[]) {
  const monthStart = new Date(new Date().toLocaleString("en-US", { timeZone: "Africa/Cairo" }));
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const total = rows.length;
  const replied = rows.filter((r) => r.replied).length;
  const interested = rows.filter((r) => r.stage === "interested" || r.stage === "negotiating").length;
  const enrolled = rows.filter((r) => r.stage === "confirmed").length;
  const lost = rows.filter((r) => r.stage === "lost").length;
  const pct = (n: number) => (total ? `${Math.round((n / total) * 100)}%` : "—");
  return {
    total,
    month: rows.filter((r) => new Date(r.created_at) >= monthStart).length,
    replied,
    interested,
    enrolled,
    lost,
    waiting: total - replied,
    replyRate: pct(replied),
    conversion: pct(enrolled),
  };
}

// ---- Who on the team sees which partner's section -----------------------------------
// Owner: always. No saved choice: sales manager + marketing manager yes, sales agents no.
export function defaultPartnerAccess(role: string) {
  return role === "owner" || role === "sales_manager" || role === "marketing_manager";
}

// Through public.crm_partner_access_rows (wa_bot is not exposed to the API).
export async function partnerAccessRows() {
  const { data, error } = await createServiceClient().rpc("crm_partner_access_rows");
  if (error) {
    console.error("[partners] crm_partner_access_rows failed:", error.message);
    return [];
  }
  return (data ?? []) as { user_id: string; partner_slug: string; allowed: boolean }[];
}

export function canSee(role: string, userId: string, slug: string, rows: { user_id: string; partner_slug: string; allowed: boolean }[]) {
  if (role === "owner") return true;
  if (role === "partner") return false;
  const r = rows.find((x) => x.user_id === userId && x.partner_slug === slug);
  return r ? r.allowed : defaultPartnerAccess(role);
}

// Partners this signed-in staff member may open (nav tabs, inbox, report).
export async function partnersFor(role: string, userId: string | undefined) {
  if (!userId || role === "partner") return [];
  const rows = role === "owner" ? [] : await partnerAccessRows().catch(() => []);
  return PARTNERS.filter((p) => canSee(role, userId, p.slug, rows));
}

// Partner company logins (no access to the CRM itself, only their own report).
export async function partnerUserOf(userId: string) {
  const { data, error } = await createServiceClient().rpc("crm_partner_user", { p_user: userId });
  if (error) {
    console.error("[partners] crm_partner_user failed:", error.message);
    return null;
  }
  return (data as { partner_slug: string; name: string; email: string } | null) ?? null;
}

// Owner: Team -> Permissions list of partner logins.
export async function partnerUsersList() {
  const { data, error } = await createServiceClient().rpc("crm_partner_users");
  if (error) {
    console.error("[partners] crm_partner_users failed:", error.message);
    return [];
  }
  return (data ?? []) as { user_id: string; partner_slug: string; name: string; email: string; created_at: string }[];
}

// Customer IDs of every partner, with the partner each one belongs to. Used to keep partner
// customers out of the main Sales Inbox: they are worked in their partner's own inbox.
export async function partnerUidMap() {
  const map = new Map<string, string>();
  (await partnerLeads()).forEach((l) => map.set(l.uid, l.partner_slug));
  return map;
}
