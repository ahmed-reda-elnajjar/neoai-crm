export type LeadStage =
  | "new"
  | "contacted"
  | "interested"
  | "negotiating"
  | "confirmed"
  | "lost";

export const STAGES: { value: LeadStage; label: string }[] = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "interested", label: "Interested" },
  { value: "negotiating", label: "Negotiating" },
  { value: "confirmed", label: "Confirmed" },
  { value: "lost", label: "Lost" },
];

export interface LeadOverview {
  uid: string;
  name: string | null;
  phone: string | null;
  track: string | null;
  source: string | null;
  stage: LeadStage;
  assigned_agent: string | null;
  assigned_agent_name: string | null;
  notes: string | null;
  created_at: string;
  last_message_at: string | null;
  last_read_at: string | null;
  takeover: boolean;
  message_count: number;
  unread_count: number;
  needs_followup: boolean;
  followup_reason: string | null;
  followup_at: string | null;
  last_call_at: string | null;
  ai_summary: string | null;
  course_interest: string | null;
  sales_brief: string | null;
  next_action: string | null;
  ai_analyzed_at: string | null;
  bsuid?: string | null;
  username?: string | null;
  contact_phone?: string | null;
  contact_phone_source?: "form" | "chat" | null;
  transferred_from_name?: string | null;
  transferred_by_name?: string | null;
  transferred_at?: string | null;
}

export interface Message {
  id: number;
  uid: string;
  role: "user" | "model" | "sales";
  text: string;
  created_at: string;
  media_id: string | null;
  wamid: string | null;
  status: "sent" | "delivered" | "read" | "failed" | null;
  sent_by_name?: string | null;
}

export interface Agent {
  user_id: string;
  name: string;
  email: string;
  role: Role;
  created_at: string;
}

export interface ConversationAnalysis {
  uid: string;
  converted: boolean;
  loss_reason: string | null;
  win_reason: string | null;
  summary: string | null;
  confidence: "low" | "medium" | "high" | null;
  analyzed_at: string;
  message_count_at_analysis: number;
}

export type Role = "owner" | "sales_manager" | "marketing_manager" | "agent" | "partner";

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Account Owner",
  sales_manager: "Sales Manager",
  marketing_manager: "Marketing Manager",
  agent: "Sales Agent",
  partner: "Partner company",
};

// Where each role may go. Owner: everything.
export const ACCESS = {
  dashboard: ["owner", "sales_manager", "marketing_manager", "agent"],
  daily: ["owner", "sales_manager", "marketing_manager", "agent"],
  // Course session schedules: everyone on the team.
  sessions: ["owner", "sales_manager", "marketing_manager", "agent"],
  // Who can add or change a session's material and feedback links.
  sessionLinks: ["owner", "sales_manager", "marketing_manager"],
  insights: ["owner", "sales_manager"],
  inbox: ["owner", "sales_manager", "agent"],
  followup: ["owner", "sales_manager", "agent"],
  today: ["owner", "sales_manager", "agent"],
  leads: ["owner", "sales_manager"],
  pipeline: ["owner", "sales_manager", "agent"],
  team: ["owner"],
  assign: ["owner", "sales_manager"],
  // Partner companies (SmarThinkerz, …): per person and per partner, set in Team → Permissions
  // (default: owner + managers). This list is only the outer gate.
  partners: ["owner", "sales_manager", "marketing_manager", "agent"],
} satisfies Record<string, Role[]>;

export function homeFor(role: Role) {
  if (role === "partner") return "/portal";
  return role === "marketing_manager" ? "/dashboard" : role === "agent" ? "/inbox" : "/dashboard";
}
