"use client";

import { useState } from "react";

export function ResetPasswordButton({ userId, name }: { userId: string; name: string }) {
  const [msg, setMsg] = useState<string | null>(null);

  async function reset() {
    const password = prompt(`New password for ${name} (at least 8 characters):`);
    if (!password) return;
    const res = await fetch("/api/team/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, password }),
    });
    const body = await res.json().catch(() => ({}));
    setMsg(res.ok ? "Password updated ✓" : body.error ?? "Failed");
  }

  return (
    <span className="flex items-center gap-2">
      <button onClick={reset} className="text-[12px] text-[var(--accent)] font-semibold hover:underline">
        Reset password
      </button>
      {msg && <span className="text-[11px] text-gray-500">{msg}</span>}
    </span>
  );
}
