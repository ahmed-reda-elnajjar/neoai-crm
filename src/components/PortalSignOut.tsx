"use client";

import { useSignOut } from "@/lib/useSignOut";

export function PortalSignOut() {
  const signOut = useSignOut();
  return (
    <button onClick={signOut} className="text-sm font-semibold px-3 py-1.5 rounded-full border border-white/30 hover:bg-white/10">
      Sign out
    </button>
  );
}
