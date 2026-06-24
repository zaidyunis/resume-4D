import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";

import { useAuth } from "../auth/AuthContext.jsx";
import { isSupabaseConfigured } from "../lib/supabase.js";

function SignupPage() {
  const { session, signUp } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (session) {
    return <Navigate to="/" replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const { data, error: signUpError } = await signUp(email, password);
      if (signUpError) {
        setError(signUpError.message);
        return;
      }
      // If email confirmation is enabled, there is no active session yet.
      if (data.session) {
        navigate("/", { replace: true });
      } else {
        setNotice("Check your email to confirm your account, then sign in.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-6">
      <div className="w-full max-w-sm">
        <h1 className="text-xl font-semibold tracking-tight text-black">
          Resume Tailor
        </h1>
        <p className="mt-2 text-sm text-neutral-500">Create an account.</p>

        {!isSupabaseConfigured ? (
          <p className="mt-6 border border-neutral-300 px-3 py-2 text-sm text-neutral-700">
            Supabase is not configured. Add VITE_SUPABASE_URL and
            VITE_SUPABASE_ANON_KEY to client/.env.
          </p>
        ) : null}

        <form className="mt-8 flex flex-col gap-4" onSubmit={handleSubmit}>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-black">Email</span>
            <input
              className="border border-neutral-300 px-3 py-2 text-sm text-black outline-none focus:border-black"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-black">Password</span>
            <input
              className="border border-neutral-300 px-3 py-2 text-sm text-black outline-none focus:border-black"
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>

          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          {notice ? <p className="text-sm text-neutral-700">{notice}</p> : null}

          <button
            className="mt-2 bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            type="submit"
            disabled={submitting}
          >
            {submitting ? "Creating account..." : "Sign up"}
          </button>
        </form>

        <p className="mt-6 text-sm text-neutral-500">
          Already have an account?{" "}
          <Link className="text-black underline underline-offset-2" to="/login">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}

export default SignupPage;
