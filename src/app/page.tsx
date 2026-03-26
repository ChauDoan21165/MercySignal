import Link from "next/link";

export default function Home() {
  return (
    <main style={{ padding: 24 }}>
      <h1>Mercy Signal</h1>
      <p>
        Go to <Link href="/decisions">/decisions</Link>
      </p>
    </main>
  );
}
