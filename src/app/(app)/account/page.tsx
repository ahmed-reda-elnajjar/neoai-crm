import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { emailToLoginId } from "@/lib/loginId";
import { ChangePasswordForm } from "@/components/ChangePasswordForm";

export default async function AccountPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <div className="p-5 md:p-8 flex flex-col gap-5 max-w-[460px]" dir="rtl">
      {!session.isOwner && (
        <Link href="/inbox" className="text-[12.5px] text-[var(--accent)] font-semibold">
          → رجوع للـ Inbox
        </Link>
      )}
      <div>
        <h1 className="text-xl font-bold text-[var(--navy)]">حسابي</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          {session.name} · الـ ID بتاعك: <span className="font-semibold" dir="ltr">{emailToLoginId(user?.email)}</span>
        </p>
      </div>
      <ChangePasswordForm />
    </div>
  );
}
