export default function AdminLoading() {
  return (
    <main className="space-y-5 py-6" dir="rtl" aria-busy="true" aria-live="polite">
      <div className="space-y-2">
        <div className="sk h-3 w-36 rounded" />
        <div className="sk h-8 w-64 rounded-xl" />
        <div className="sk h-4 w-80 max-w-full rounded" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((item) => <div key={item} className="sk h-28 rounded-2xl" />)}
      </div>
      <div className="space-y-3">
        {[0, 1, 2, 3].map((item) => <div key={item} className="sk h-24 rounded-2xl" />)}
      </div>
    </main>
  );
}
