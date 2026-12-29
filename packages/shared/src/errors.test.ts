import { describe, expect, it } from "vitest";
import { errorMessage } from "./errors";

describe("errorMessage", () => {
  it("explains a lost connection", () => {
    expect(errorMessage(new TypeError("Failed to fetch"))).toMatch(/could not reach the server/i);
    expect(errorMessage({ message: "TypeError: fetch failed", code: "" })).toMatch(/could not reach the server/i);
  });

  it("replaces database wording with plain words", () => {
    const error = {
      code: "23514",
      message: 'new row for relation "payments" violates check constraint "payments_amount_due_positive"'
    };
    expect(errorMessage(error)).toBe("One of the values is not allowed. Check the amounts and dates.");
  });

  it("does not show the reply of a server that is down", () => {
    expect(errorMessage({ message: "{}", status: 503 })).toMatch(/not responding/i);
    expect(errorMessage({ message: "<!DOCTYPE html><title>521: Web server is down</title>" })).toMatch(/not responding/i);
  });

  it("does not claim that a failed request is being retried", () => {
    const error = { code: "PGRST001", message: "Database connection error. Retrying the connection." };
    expect(errorMessage(error)).toMatch(/not responding/i);
  });

  it("asks for a new sign-in when the session has ended", () => {
    expect(errorMessage({ code: "PGRST303", message: "JWT expired" })).toBe("Your session has ended. Sign in again.");
    expect(errorMessage({ code: "PGRST301", message: "No suitable key or wrong key type" })).toBe(
      "Your session has ended. Sign in again."
    );
  });

  it("keeps a message that is already readable", () => {
    expect(errorMessage(new Error("Invalid login credentials"))).toBe("Invalid login credentials");
    expect(errorMessage({ message: "Invalid login credentials" })).toBe("Invalid login credentials");
  });

  it("has something to say when there is no message", () => {
    expect(errorMessage(undefined)).toBe("Something went wrong. Please try again.");
    expect(errorMessage({})).toBe("Something went wrong. Please try again.");
  });

  it("never shows the database's own words about a record that is there already", () => {
    const error = (index: string) => ({ code: "23505", message: `duplicate key value violates unique constraint "${index}"` });
    expect(errorMessage(error("idx_policies_renews"))).toBe("This policy was renewed already. Open it to see the policy that follows.");
    expect(errorMessage(error("idx_insurers_name"))).toBe("There is already a record like this. Load the page again to see it.");
  });
});
