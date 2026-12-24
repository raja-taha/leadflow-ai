import Link from "next/link";

const navItems = ["Overview"];

export default function DashboardPage() {
  return (
    <main className="min-h-screen md:flex">
      <aside className="border-b border-slate-200 bg-white px-5 py-5 md:min-h-screen md:w-64 md:border-b-0 md:border-r">
        <Link
          className="text-lg font-bold tracking-tight text-slate-900"
          href="/"
        >
          LeadFlow <span className="text-indigo-600">AI</span>
        </Link>
        <nav
          aria-label="Main navigation"
          className="mt-7 flex gap-2 md:flex-col"
        >
          {navItems.map((item, index) => (
            <Link
              aria-current={index === 0 ? "page" : undefined}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${
                index === 0
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
              href="/"
              key={item}
            >
              {item}
            </Link>
          ))}
        </nav>
      </aside>

      <section className="flex-1 px-5 py-8 sm:px-8 md:px-10">
        <header className="mx-auto max-w-5xl">
          <p className="text-sm font-medium text-indigo-700">
            Your agency workspace
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
            Welcome to LeadFlow AI
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
            Your workspace is ready. This foundation keeps integrations on the
            server and provides a place to build your agency&apos;s workflows.
          </p>
        </header>

        <div className="mx-auto mt-8 grid max-w-5xl gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Workspace</p>
            <h2 className="mt-2 text-lg font-semibold text-slate-900">
              A clean starting point
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Core application structure is in place, ready for your product
              requirements.
            </p>
          </article>
          <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Integrations</p>
            <h2 className="mt-2 text-lg font-semibold text-slate-900">
              Server-side by default
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Supabase and OpenAI clients are available to server code without
              exposing credentials to the browser.
            </p>
          </article>
          <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:col-span-2 lg:col-span-1">
            <p className="text-sm font-medium text-slate-500">Next step</p>
            <h2 className="mt-2 text-lg font-semibold text-slate-900">
              Shape your workspace
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Configure the required environment variables to connect your
              development services.
            </p>
          </article>
        </div>
      </section>
    </main>
  );
}
