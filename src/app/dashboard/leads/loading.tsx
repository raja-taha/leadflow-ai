export default function LeadsLoading() {
  return (
    <section
      aria-label="Loading leads"
      aria-live="polite"
      className="mx-auto max-w-7xl"
    >
      <div className="h-9 w-48 animate-pulse rounded bg-slate-200" />
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, index) => (
          <div
            className="h-24 animate-pulse rounded-xl bg-slate-200"
            key={index}
          />
        ))}
      </div>
      <div className="mt-6 h-16 animate-pulse rounded-xl bg-slate-200" />
      <div className="mt-6 h-72 animate-pulse rounded-xl bg-slate-200" />
    </section>
  );
}
