import { afterEach } from "vitest";

// The database runs inside the test process and never pauses by itself. On a busy computer a whole file of tests can
// take more than a minute, and the test runner would give up waiting for an answer from it.
afterEach(() => new Promise<void>((resume) => setTimeout(resume, 0)));
