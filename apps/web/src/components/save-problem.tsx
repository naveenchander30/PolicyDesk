import { errorMessage } from "@policydesk/shared/errors";
import { ChangedMeanwhile } from "@policydesk/shared/safe-save";
import { TEXTS } from "@policydesk/shared/texts";

type SaveProblemProps<Row> = {
  /** Whatever saving has thrown. Null shows nothing. */
  error: unknown;
  /** Puts what was changed elsewhere into the form. */
  onLoad: (change: ChangedMeanwhile<Row>) => void;
};

/** Why a form was not saved. When somebody else was faster, there is a button that brings their changes into the form. */
export function SaveProblem<Row>({ error, onLoad }: SaveProblemProps<Row>) {
  if (!error) return null;
  return (
    <p className="field-error" role="alert">
      {errorMessage(error)}{" "}
      {error instanceof ChangedMeanwhile && (
        <button type="button" className="quiet-button" onClick={() => onLoad(error)}>{TEXTS.saving.load}</button>
      )}
    </p>
  );
}
