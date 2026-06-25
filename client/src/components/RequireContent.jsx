import { Navigate } from "react-router-dom";

import { useData } from "../data/DataContext.jsx";

function Loading() {
  return (
    <p className="label-mono text-neutral-500">Loading workspace...</p>
  );
}

// Gate for the main app pages: a user with no source content is sent to the
// first-run onboarding upload step.
export function RequireContent({ children }) {
  const { loaded, hasContent } = useData();
  if (!loaded) return <Loading />;
  if (!hasContent) return <Navigate to="/onboarding" replace />;
  return children;
}

// Gate for onboarding: once content exists there is no first-run step to show.
export function OnboardingGate({ children }) {
  const { loaded, hasContent } = useData();
  if (!loaded) return <Loading />;
  if (hasContent) return <Navigate to="/create" replace />;
  return children;
}
