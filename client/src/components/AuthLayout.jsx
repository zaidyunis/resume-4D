function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-6">
      <div className="w-full max-w-sm">
        <div className="flex items-baseline gap-1.5">
          <span className="text-xl font-semibold tracking-tight text-black">
            Resume
          </span>
          <span className="font-mono text-xl font-medium text-[var(--accent)]">
            4D
          </span>
        </div>
        <h1 className="mt-8 text-lg font-semibold tracking-tight text-black">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-2 text-sm text-neutral-500">{subtitle}</p>
        ) : null}

        {children}

        {footer ? <div className="mt-6 text-sm text-neutral-500">{footer}</div> : null}
      </div>
    </main>
  );
}

export default AuthLayout;
