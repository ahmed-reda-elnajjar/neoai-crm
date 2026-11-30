"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export function InviteForm({ canInvite }: { canInvite: boolean }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("agent");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  if (!canInvite) return null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setOk(false);
    startTransition(async () => {
      const res = await fetch("/api/team/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, role }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? "Could not send the invite.");
        return;
      }
      setOk(true);
      setName("");
      setEmail("");
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="bg-white rounded-2xl p-4 flex flex-wrap gap-2.5 items-end">
      <div className="flex flex-col gap-1">
        <label className="text-[11px] font-semibold text-gray-500">Name</label>
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="px-3 py-2 border border-gray-200 rounded-lg text-sm w-[160px]"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-[11px] font-semibold text-gray-500">Email</label>
        <input
          required
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="px-3 py-2 border border-gray-200 rounded-lg text-sm w-[200px]"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-[11px] font-semibold text-gray-500">Role</label>
        <select
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="px-3 py-2 border border-gray-200 rounded-lg text-sm"
        >
          <option value="agent">Sales agent</option>
          <option value="owner">Account owner</option>
        </select>
      </div>
      <button
        disabled={pending}
        className="bg-[var(--navy)] text-white text-sm font-semibold rounded-lg px-4 py-2.5 disabled:opacity-60"
      >
        {pending ? "Sending invite…" : "Invite teammate"}
      </button>
      {error && <p className="w-full text-[12.5px] text-[var(--danger)]">{error}</p>}
      {ok && <p className="w-full text-[12.5px] text-[var(--success)]">Invite sent — they'll get an email to set a password.</p>}
    </form>
  );
}
