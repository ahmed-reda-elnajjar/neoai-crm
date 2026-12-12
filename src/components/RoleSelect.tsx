"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ROLE_LABEL, type Role } from "@/lib/types";

const OPTIONS: Role[] = ["agent", "sales_manager", "marketing_manager"];

const STYLE: Record<string, string> = {
  sales_manager: "bg-blue-50 text-blue-700",
  marketing_manager: "bg-purple-50 text-purple-700",
  agent: "bg-gray-100 text-gray-700",
};

// Role badge that doubles as a dropdown. Changing it only changes the role
// (and with it the permissions) — login ID and password stay the same.
export function RoleSelect({ userId, name, role }: { userId: string; name: string; role: Role }) {
  const router = useRouter();
  const [value, setValue] = useState<Role>(role);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function change(next: Role) {
    if (next === value) return;
    if (!confirm(`Change ${name} to ${ROLE_LABEL[next]}? Their login ID and password stay the same.`)) return;
    const prev = value;
    setValue(next);
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/team/role", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, role: next }),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      setMsg("Saved ✓");
      router.refresh();
    } else {
      setValue(prev);
      setMsg(body.error ?? "Failed");
    }
  }

  return (
    <span className="flex items-center gap-2">
      <select
        value={value}
        disabled={busy}
        onChange={(e) => change(e.target.value as Role)}
        className={`text-[11px] font-bold px-2 py-0.5 rounded-full border-0 cursor-pointer outline-none ${
          STYLE[value] ?? "bg-gray-100 text-gray-700"
        } ${busy ? "opacity-60" : ""}`}
        aria-label={`Role for ${name}`}
      >
        {OPTIONS.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABEL[r]}
          </option>
        ))}
      </select>
      {msg && <span className="text-[11px] text-gray-500">{msg}</span>}
    </span>
  );
}
