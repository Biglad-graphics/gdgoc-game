import AuthForm from "@/components/AuthForm";
import SetupNotice from "@/components/SetupNotice";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export default function ResetPasswordPage() {
  return (
    <>
      {!isSupabaseConfigured && <SetupNotice />}
      <AuthForm mode="reset" />
    </>
  );
}
