"use client";

import { useActionState } from "react";
import { changePassword } from "@/app/(app)/account/actions";

const field = "w-full px-3.5 py-2.5 border border-gray-200 rounded-lg text-sm outline-none focus:border-[var(--accent)]";

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePassword, { error: null, ok: false });

  return (
    <form action={action} className="bg-white rounded-2xl p-5 flex flex-col gap-3">
      <div className="text-sm font-bold">تغيير الباسورد</div>
      <label className="text-[12px] font-semibold text-gray-600 flex flex-col gap-1">
        الباسورد الحالي
        <input name="current" type="password" required autoComplete="current-password" className={field} dir="ltr" />
      </label>
      <label className="text-[12px] font-semibold text-gray-600 flex flex-col gap-1">
        الباسورد الجديد (8 حروف على الأقل)
        <input name="next" type="password" required minLength={8} autoComplete="new-password" className={field} dir="ltr" />
      </label>
      <label className="text-[12px] font-semibold text-gray-600 flex flex-col gap-1">
        أكّد الباسورد الجديد
        <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className={field} dir="ltr" />
      </label>
      {state.error && <p className="text-[12.5px] text-[var(--danger)]">{state.error}</p>}
      {state.ok && <p className="text-[12.5px] text-[var(--success)]">تم تغيير الباسورد ✓ استخدمه المرة الجاية وإنت بتدخل.</p>}
      <button
        disabled={pending}
        className="bg-[var(--navy)] text-white text-sm font-semibold rounded-lg px-4 py-2.5 disabled:opacity-60"
      >
        {pending ? "جاري الحفظ…" : "حفظ الباسورد الجديد"}
      </button>
    </form>
  );
}
