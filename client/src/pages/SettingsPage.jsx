import { useState } from "react";

import { useAuth } from "../auth/AuthContext.jsx";
import ContentManager from "../components/ContentManager.jsx";

function SettingsPage() {
  const { user, updatePassword } = useAuth();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pwError, setPwError] = useState("");
  const [pwNotice, setPwNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handlePasswordChange(event) {
    event.preventDefault();
    setPwError("");
    setPwNotice("");

    if (password.length < 8) {
      setPwError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setPwError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await updatePassword(password);
      if (error) {
        setPwError(error.message);
        return;
      }
      setPwNotice("Password updated.");
      setPassword("");
      setConfirm("");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-14">
      <div className="flex flex-col gap-3">
        <p className="label-mono">Configuration</p>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      </div>

      <section className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold tracking-tight">Content pool</h2>
          <p className="text-sm text-neutral-600">
            Add or remove the source material Resume 4D draws on.
          </p>
        </div>
        <ContentManager showList allowClear />
      </section>

      <section className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold tracking-tight">Account</h2>
          <p className="label-mono">{user?.email}</p>
        </div>

        <form className="flex max-w-sm flex-col gap-4" onSubmit={handlePasswordChange}>
          <label className="flex flex-col gap-2">
            <span className="label-mono">New password</span>
            <input
              className="field"
              type="password"
              autoComplete="new-password"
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
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </label>

          {pwError ? <p className="text-sm text-red-600">{pwError}</p> : null}
          {pwNotice ? (
            <p className="text-sm text-[var(--accent)]">{pwNotice}</p>
          ) : null}

          <button className="btn-primary self-start" type="submit" disabled={submitting}>
            {submitting ? "Updating..." : "Update password"}
          </button>
        </form>
      </section>
    </div>
  );
}

export default SettingsPage;
