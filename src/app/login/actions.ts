"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loginIdToEmail } from "@/lib/loginId";

export async function signIn(_prevState: { error: string | null }, formData: FormData) {
  const email = loginIdToEmail(String(formData.get("email") ?? ""));
  const password = String(formData.get("password") ?? "");

  if (!email || email.startsWith("@") || !password) {
    return { error: "Enter your ID and password." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: "Incorrect ID or password." };
  }

  redirect("/dashboard");
}
