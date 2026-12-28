import AuthForm from "@/components/AuthForm";
import SetupNotice from "@/components/SetupNotice";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export default function LoginPage() {
  return (
    <>
      {!isSupabaseConfigured && <SetupNotice />}
      <AuthForm mode="login" />
    </>
  );
}
