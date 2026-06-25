import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useAuth } from "../auth/AuthContext.jsx";
import AuthLayout from "../components/AuthLayout.jsx";

function ResetPasswordPage() {
  const { session, loading, updatePassword, signOut } = useAuth();
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [ready, setReady] = useState(false);

  // Supabase processes the recovery link asynchronously and then establishes a
  // session. Wait until auth has settled before deciding the link is invalid.
  useEffect(() => {
    if (!loading) setReady(true);
  }, [loading]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const { error: updateError } = await updatePassword(password);
      if (updateError) {
        setError(updateError.message);
        return;
      }
      await signOut();
      navigate("/login", { replace: true });
    } finally {
      setSubmitting(false);
    }
  }

  if (ready && !session) {
    return (
      <AuthLayout
        title="Reset password"
        subtitle="This reset link is invalid or has expired."
        footer={
          <Link className="text-black underline underline-offset-4" to="/forgot-password">
            Request a new link
          </Link>
        }
      >
        <p className="mt-8 border border-neutral-300 px-3 py-2 text-sm text-neutral-700">
          Open this page from the link in your password reset email.
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Set a new password" subtitle="Choose a strong password.">
      <form className="mt-8 flex flex-col gap-4" onSubmit={handleSubmit}>
        <label className="flex flex-col gap-2">
          <span className="label-mono">New password</span>
          <input
            className="field"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label className="flex flex-col gap-2">
          <span className="label-mono">Confirm new password</span>
          <input
            className="field"
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </label>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}

        <button className="btn-primary mt-2" type="submit" disabled={submitting}>
          {submitting ? "Updating..." : "Update password"}
        </button>
      </form>
    </AuthLayout>
  );
}

export default ResetPasswordPage;
