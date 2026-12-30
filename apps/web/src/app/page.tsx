import Link from "next/link";
import { Brand } from "@/components/brand";

export default function HomePage() {
  return (
    <main className="public-page stage">
      <p className="brand">
        <Brand />
      </p>
      <div>
        <h1>Track premium payments without losing the client context.</h1>
        <p>Sign in to manage clients, policies, due dates, and payment follow-up.</p>
        <Link href="/login" className="button">Log in</Link>
      </div>
      <p>Built for independent insurance agents. <Link href="/privacy">Privacy policy</Link></p>
    </main>
  );
}
