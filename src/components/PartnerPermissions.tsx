"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Member = { user_id: string; name: string; role: string; roleLabel: string };
type Partner = { slug: string; name: string; short: string };

// Grid: one row per team member, one switch per partner company.
export function PartnerAccessGrid({
  members,
  partners,
  initial,
}: {
  members: Member[];
  partners: Partner[];
  initial: Record<string, boolean>; // `${user_id}:${slug}` -> allowed
}) {
  const [state, setState] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);

  async function toggle(m: Member, p: Partner) {
    const k = `${m.user_id}:${p.slug}`;
    const next = !state[k];
    setState((s) => ({ ...s, [k]: next }));
    setMsg(null);
    const res = await fetch("/api/team/partner-access", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: m.user_id, slug: p.slug, allowed: next }),
    });
    if (!res.ok) {
      setState((s) => ({ ...s, [k]: !next }));
      const b = await res.json().catch(() => ({}));
      setMsg(b.error ?? "Couldn't save.");
    } else {
      setMsg(`${m.name}: ${p.short} ${next ? "on" : "off"} ✓`);
    }
  }

  return (
    <div className="bg-white rounded-2xl overflow-x-auto">
      <table className="w-full text-sm min-w-[560px]">
        <thead>
          <tr className="bg-gray-50 text-left text-gray-500">
            <th className="px-4 py-3 font-semibold">Team member</th>
            <th className="px-4 py-3 font-semibold">Role</th>
            {partners.map((p) => (
              <th key={p.slug} className="px-4 py-3 font-semibold text-center">{p.short} section</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {members.map((m) => (
            <tr key={m.user_id} className="border-t border-gray-100">
              <td className="px-4 py-3 font-semibold">{m.name}</td>
              <td className="px-4 py-3 text-gray-500">{m.roleLabel}</td>
              {partners.map((p) => {
                const owner = m.role === "owner";
                const on = owner || !!state[`${m.user_id}:${p.slug}`];
                return (
                  <td key={p.slug} className="px-4 py-3 text-center">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={on}
                      aria-label={`${m.name} — ${p.name}`}
                      disabled={owner}
                      onClick={() => toggle(m, p)}
                      className={`relative inline-flex h-6 w-11 rounded-full transition-colors ${on ? "bg-[var(--accent)]" : "bg-gray-300"} ${owner ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
                      title={owner ? "The owner always has access" : on ? "Can see — click to remove" : "No access — click to give"}
                    >
                      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {msg && <p className="px-4 pb-3 text-xs text-gray-500">{msg}</p>}
    </div>
  );
}

export function PartnerLoginForm({ partners }: { partners: Partner[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    const data = Object.fromEntries(new FormData(f).entries());
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/team/partner-users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", ...data }),
    });
    const b = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      setMsg({ ok: true, text: `Login created. Send them: neoai-crm-app.vercel.app/login · ID: ${data.loginId} · and the password.` });
      f.reset();
      router.refresh();
    } else setMsg({ ok: false, text: b.error ?? "Failed" });
  }

  const input = "h-10 px-3 rounded-xl border border-gray-200 text-sm w-full";
  return (
    <form onSubmit={submit} className="bg-white rounded-2xl p-4 grid gap-3 md:grid-cols-5 items-end">
      <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600">
        Partner
        <select name="slug" className={input} required>
          {partners.map((p) => (
            <option key={p.slug} value={p.slug}>{p.name}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600">
        Person&apos;s name
        <input name="name" className={input} required placeholder="e.g. Marketing team" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600">
        Login ID
        <input name="loginId" className={input} required placeholder="e.g. smarthinkerz" dir="ltr" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-gray-600">
        Password
        <input name="password" type="text" minLength={8} className={input} required placeholder="8+ characters" dir="ltr" />
      </label>
      <button disabled={busy} className="h-10 rounded-xl bg-[var(--navy)] text-white text-sm font-semibold disabled:opacity-60">
        {busy ? "Creating…" : "Create partner login"}
      </button>
      {msg && <p className={`md:col-span-5 text-sm ${msg.ok ? "text-green-700" : "text-red-600"}`}>{msg.text}</p>}
    </form>
  );
}

export function PartnerLoginActions({ userId, name }: { userId: string; name: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  async function call(payload: Record<string, string>) {
    const res = await fetch("/api/team/partner-users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, ...payload }),
    });
    const b = await res.json().catch(() => ({}));
    setMsg(res.ok ? "Done ✓" : b.error ?? "Failed");
    if (res.ok) router.refresh();
  }
  return (
    <span className="flex items-center gap-3 text-xs">
      <button
        type="button"
        className="font-semibold text-[var(--accent-text)] hover:underline"
        onClick={() => {
          const p = prompt(`New password for ${name} (8+ characters):`);
          if (p) call({ action: "password", password: p });
        }}
      >
        Reset password
      </button>
      <button
        type="button"
        className="font-semibold text-red-600 hover:underline"
        onClick={() => {
          if (confirm(`Remove the login for ${name}? They won't be able to open the dashboard any more.`)) call({ action: "delete" });
        }}
      >
        Remove
      </button>
      {msg && <span className="text-gray-500">{msg}</span>}
    </span>
  );
}
