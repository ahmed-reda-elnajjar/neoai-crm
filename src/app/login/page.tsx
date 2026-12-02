"use client";

import { useActionState } from "react";
import { signIn } from "./actions";

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(signIn, { error: null } as { error: string | null });

  return (
    <div
      className="min-h-screen w-full flex items-center justify-center p-6"
      style={{ background: "linear-gradient(165deg,#040E2D 0%,#0A1A45 55%,#13265e 100%)" }}
    >
      <form
        action={formAction}
        className="w-full max-w-[380px] bg-white rounded-2xl p-9 shadow-2xl"
      >
        <div className="w-14 h-14 rounded-2xl bg-[var(--navy)] flex items-center justify-center mx-auto mb-4">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
            <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" stroke="white" strokeWidth="1.4" strokeLinejoin="round" />
            <circle cx="12" cy="12" r="3.2" fill="white" />
          </svg>
        </div>
        <h1 className="text-center text-[19px] font-semibold text-[var(--navy)] mb-1">Log In</h1>
        <p className="text-center text-[13px] text-gray-500 mb-6">
          NeoAI CRM · a private account for every team member
        </p>

        <label className="block text-[12.5px] font-semibold text-gray-700 mb-1.5">
          ID or email
        </label>
        <input
          name="email"
          type="text"
          required
          autoCapitalize="none"
          autoCorrect="off"
          placeholder="your ID"
          className="w-full px-3.5 py-3 mb-4 border border-gray-200 rounded-lg text-sm outline-none focus:border-[var(--accent)]"
        />

        <label className="block text-[12.5px] font-semibold text-gray-700 mb-1.5">
          Password
        </label>
        <input
          name="password"
          type="password"
          required
          placeholder="••••••••"
          className="w-full px-3.5 py-3 mb-5 border border-gray-200 rounded-lg text-sm outline-none focus:border-[var(--accent)]"
        />

        {state?.error && (
          <p className="text-[12.5px] text-[var(--danger)] mb-4">{state.error}</p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="w-full bg-[var(--navy)] text-white rounded-lg py-3 text-sm font-semibold disabled:opacity-60"
        >
          {pending ? "Signing in…" : "Log In"}
        </button>

        <p className="mt-5 pt-4 border-t border-gray-100 text-[11px] text-gray-400 text-center leading-relaxed">
          Every agent has their own ID — ask your account owner to add you from the
          &ldquo;Team&rdquo; screen if you don&apos;t have one yet.
        </p>
      </form>
    </div>
  );
}
