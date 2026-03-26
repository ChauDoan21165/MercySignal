export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  return (
    <div className="mx-auto max-w-xl px-6 py-16">
      <h1 className="text-xl font-semibold text-slate-900">Sign-in error</h1>
      <p className="mt-2 text-slate-600">Reason: <span className="font-mono">{reason ?? "unknown"}</span></p>
      <p className="mt-6 text-slate-600">Try again from <span className="font-mono">/auth/login</span>.</p>
    </div>
  );
}
