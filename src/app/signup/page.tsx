import AuthForm from "@/components/AuthForm";
import SetupNotice from "@/components/SetupNotice";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export default function SignupPage() {
  return (
    <>
      {!isSupabaseConfigured && <SetupNotice />}
      <AuthForm mode="signup" />
    </>
  );
}
