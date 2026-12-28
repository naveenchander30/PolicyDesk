import { TryAgainButton } from "./try-again-button";

/** A search that failed must not look like one that found nothing. */
export function SearchProblem() {
  return <p className="field-error" role="alert">The search did not work. <TryAgainButton /></p>;
}
