export default function Loading() {
  return (
    <div role="status" aria-busy="true" className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="h-8 w-48 rounded-lg bg-emerald-100" />
      <div className="h-32 rounded-2xl border bg-white" />
      <div className="h-52 rounded-2xl bg-slate-100" />
    </div>
  );
}
