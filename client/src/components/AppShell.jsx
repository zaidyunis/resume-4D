import { NavLink, Outlet } from "react-router-dom";

import { useAuth } from "../auth/AuthContext.jsx";

const NAV = [
  ["/create", "Create"],
  ["/resumes", "Resumes"],
  ["/settings", "Settings"],
];

function navClass({ isActive }) {
  return [
    "label-mono pb-1 transition-colors",
    isActive
      ? "text-[var(--accent)] border-b border-[var(--accent)]"
      : "text-neutral-500 hover:text-black border-b border-transparent",
  ].join(" ");
}

function AppShell() {
  const { user, signOut } = useAuth();

  return (
    <div className="min-h-screen bg-white text-black">
      <header className="border-b border-neutral-200">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-10">
            <NavLink to="/create" className="flex items-baseline gap-1.5">
              <span className="text-base font-semibold tracking-tight">Resume</span>
              <span className="font-mono text-base font-medium text-[var(--accent)]">
                4D
              </span>
            </NavLink>
            <nav className="flex items-center gap-6">
              {NAV.map(([to, label]) => (
                <NavLink key={to} to={to} className={navClass}>
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <span className="label-mono hidden sm:inline">{user?.email}</span>
            <button
              className="label-mono text-black underline underline-offset-4 hover:text-[var(--accent)]"
              type="button"
              onClick={() => signOut()}
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-14">
        <Outlet />
      </main>
    </div>
  );
}

export default AppShell;
