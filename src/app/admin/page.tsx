import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isAdminEmail } from "@/lib/admin";
import SetupNotice from "@/components/SetupNotice";
import AdminClient from "@/components/AdminClient";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  if (!isSupabaseConfigured) return <SetupNotice />;
  const supabase = await createClient();
  if (!supabase) return <SetupNotice />;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  if (!isAdminEmail(user.email)) {
    return (
      <section className="card" style={{ textAlign: "center" }}>
        <span className="pill red">Admin only</span>
        <h2 style={{ marginTop: 12 }}>Not authorized</h2>
        <p className="muted">
          This page is for the chapter admin who picks the game of the week.
          You are signed in as {user.email}.
        </p>
        <Link className="btn blue" href="/dashboard">Back to play</Link>
      </section>
    );
  }

  return <AdminClient />;
}
