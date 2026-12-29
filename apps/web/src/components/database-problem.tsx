import { Brand } from "@/components/brand";
import { OpenRing } from "@/components/open-ring";
import { TryAgainButton } from "@/components/try-again-button";

const HELP = "https://github.com/naveenchander30/PolicyDesk/blob/main/docs/setup.md";

/** In place of every page while the tables are not there, because each of them would only fail. */
export function DatabaseProblem({ state }: { state: "missing" | "old" }) {
  return (
    <main className="app-main database-problem">
      <p className="brand"><Brand /></p>
      <div className="empty-state problem">
        <OpenRing />
        <h1>{state === "missing" ? "The database has no tables yet" : "The database is older than this PolicyDesk"}</h1>
        <p role="alert">
          {state === "missing"
            ? "You are signed in, but the place for clients and payments is not made yet."
            : "Your records are safe. This version keeps more than the database has room for, so the database needs an update."}
        </p>
        <p>
          On the computer with the PolicyDesk folder, run <code>npm run setup</code>.{" "}
          {state === "missing" ? "It makes the tables." : "It offers to save a copy, then adds what is missing and keeps every record."}{" "}
          Without a terminal, paste one file into Supabase: <a href={HELP}>how to do it</a>.
        </p>
        <TryAgainButton />
      </div>
    </main>
  );
}
