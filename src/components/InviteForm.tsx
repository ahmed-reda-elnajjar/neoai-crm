"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

const field = "px-3 py-2 border border-gray-200 rounded-lg text-sm";

export function InviteForm({ canInvite }: { canInvite: boolean }) {
  const [name, setName] = useState("");
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("agent");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  if (!canInvite) return null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setOk(null);
    startTransition(async () => {
      const res = await fetch("/api/team/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, loginId, password, role }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? "Could not add the teammate.");
        return;
      }
      setOk(`${name} can sign in now with ID “${loginId.trim().toLowerCase()}” and the password you set.`);
      setName("");
      setLoginId("");
      setPassword("");
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="bg-white rounded-2xl p-4 flex flex-wrap gap-2.5 items-end">
      <div className="flex flex-col gap-1">
        <label className="text-[11px] font-semibold text-gray-500">Name</label>
        <input required value={name} onChange={(e) => setName(e.target.value)} className={`${field} w-[160px]`} />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-[11px] font-semibold text-gray-500">Login ID</label>
        <input
          required
          value={loginId}
          onChange={(e) => setLoginId(e.target.value.replace(/\s/g, ""))}
          placeholder="e.g. mona"
          autoComplete="off"
          className={`${field} w-[150px]`}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-[11px] font-semibold text-gray-500">Password (8+ chars)</label>
        <input
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          className={`${field} w-[160px]`}
        />
      </div>
      <div className="flex flex-col gap-1">
        <label className="text-[11px] font-semibold text-gray-500">Role</label>
        <select value={role} onChange={(e) => setRole(e.target.value)} className={field}>
          <option value="agent">Sales agent</option>
          <option value="sales_manager">Sales manager</option>
          <option value="marketing_manager">Marketing manager</option>
          <option value="owner">Account owner</option>
        </select>
      </div>
      <button
        disabled={pending}
        className="bg-[var(--navy)] text-white text-sm font-semibold rounded-lg px-4 py-2.5 disabled:opacity-60"
      >
        {pending ? "Adding…" : "Add teammate"}
      </button>
      {error && <p className="w-full text-[12.5px] text-[var(--danger)]">{error}</p>}
      {ok && <p className="w-full text-[12.5px] text-[var(--success)]">{ok}</p>}
    </form>
  );
}
