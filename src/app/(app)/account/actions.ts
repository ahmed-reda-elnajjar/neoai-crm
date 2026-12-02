"use server";

import { createClient } from "@/lib/supabase/server";
import { MIN_PASSWORD } from "@/lib/loginId";

type State = { error: string | null; ok: boolean };

export async function changePassword(_prev: State, formData: FormData): Promise<State> {
  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("next") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (next.length < MIN_PASSWORD) return { error: `الباسورد الجديد لازم ${MIN_PASSWORD} حروف على الأقل.`, ok: false };
  if (next !== confirm) return { error: "الباسورد الجديد والتأكيد مش زي بعض.", ok: false };
  if (next === current) return { error: "اختار باسورد مختلف عن القديم.", ok: false };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { error: "سجّل دخول الأول.", ok: false };

  // Confirm the current password before changing it.
  const { error: checkError } = await supabase.auth.signInWithPassword({ email: user.email, password: current });
  if (checkError) return { error: "الباسورد الحالي غلط.", ok: false };

  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return { error: error.message, ok: false };
  return { error: null, ok: true };
}
