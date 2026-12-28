export default function SetupNotice() {
  return (
    <div className="notice">
      <strong>Setup needed:</strong> Supabase environment variables are not set yet, so
      sign-up and gameplay are disabled. Copy <code className="mono">.env.example</code> to{" "}
      <code className="mono">.env.local</code>, add your Supabase URL and keys, run the SQL
      migration, and restart. Full steps are in the README.
    </div>
  );
}
