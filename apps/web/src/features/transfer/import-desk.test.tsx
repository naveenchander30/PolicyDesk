import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TEXTS } from "@policydesk/shared/texts";
import { ToastProvider } from "@/components/toast-context";
import { ImportDesk } from "./import-desk";
import { addedInWords, columnName, workInWords } from "./import-words";
import { type ImportChoices, type ImportPreview, previewImport } from "./import.server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const HEADINGS = "Party Name,Mob No,Class,Policy No,Prem,Mode,FUP";
const GOOD = "Asha Rao,98765 43210,Motor,POL-1,12000,Yly,05/01/2027";
const BAD = "Imran Khan,98765 43211,Health,POL-2,abc,Mly,06/01/2027";

type Sent = { method: string; path: string; options: ImportChoices & { id?: string; fingerprint?: string; accept?: unknown } };
let sent: Sent[];
let answers: ((options: Sent["options"]) => Response | undefined)[];

let layouts: object[];
const earlier = { select: () => earlier, is: () => earlier, order: () => earlier, limit: async () => ({ data: [{ file_name: "last year.csv", layouts }], error: null }) };

/** Previews are worked out by the real code, against a book without anything in it. */
const emptyBook = {
  rpc: async () => ({ data: "state", error: null }),
  from: (table: string) => table === "imports" ? earlier : ({ select: () => ({ order: () => ({ range: () => ({ overrideTypes: async () => ({ data: [], count: 0, error: null }) }) }) }) })
} as never;

beforeEach(() => {
  sent = [];
  answers = [];
  layouts = [];
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-key");
  vi.stubGlobal("fetch", async (path: string, init: { method: string; body: FormData | string }) => {
    const { body } = init;
    const options = JSON.parse(typeof body === "string" ? body : String(body.get("options")));
    sent.push({ method: init.method, path, options });
    const answer = answers.shift()?.(options);
    if (answer) return answer;
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText((body as FormData).get("file") as File);
    });
    return Response.json(await previewImport(emptyBook, new TextEncoder().encode(text), options));
  });
});

async function choose(...lines: string[]) {
  render(<ToastProvider><ImportDesk isNew><p>Earlier</p></ImportDesk></ToastProvider>);
  const file = new File([lines.join("\n")], "book.csv");
  // jsdom has no arrayBuffer() for the parts of a file.
  file.slice = () => ({ arrayBuffer: async () => new ArrayBuffer(1) }) as Blob;
  fireEvent.change(screen.getByLabelText(/Choose your Excel or CSV file/), { target: { files: [file] } });
  await screen.findByRole("heading", { name: "Check book.csv" });
  return file;
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const press = (name: string | RegExp) => userEvent.click(button(name));

describe("ImportDesk", () => {
  it("offers an empty file with the right headings to someone without one", () => {
    render(<ToastProvider><ImportDesk isNew>{null}</ImportDesk></ToastProvider>);
    expect(screen.getByRole("link", { name: /empty one/ })).toHaveAttribute("href", "/api/export");
  });

  it("says which earlier file it is read like", async () => {
    layouts = [{ headings: ["who", "reach"], kind: "clients", columns: { clientName: 0, phone: 1 }, monthFirst: false }];
    await choose("Who,Reach", "Asha Rao,98765 43210");
    expect(screen.getByText(/^Read like/)).toHaveTextContent("Read like last year.csv, which had the same headings. You can change that here.");
    expect(button("Add 1 client")).toBeEnabled();
  });

  it("shows which columns it worked out itself, so that they get checked", async () => {
    await choose("Custmer Name,Moblie Nmbr,Kind of Policy,Premum Amt", "Asha Rao,98765 43210,Motor,12500", "Imran Khan,91234 56780,Health,18200");
    expect(screen.getByText(/^PolicyDesk worked these out/)).toHaveTextContent(
      "Client name (Custmer Name), Phone (Moblie Nmbr), Insurance type (Kind of Policy) and Premium (Premum Amt)."
    );
    expect(screen.getByLabelText("Premium")).toBeVisible();
    expect(button(/^Add 2 clients, 2 policies/)).toBeEnabled();
  });

  it("shows what comes, adds it, and takes it back", async () => {
    await choose(HEADINGS, GOOD);
    expect(screen.getByText("Asha Rao")).toBeInTheDocument();
    expect(screen.getByText(/premium ₹12,000/)).toHaveTextContent("due date 5 Jan 2027");
    expect(screen.getByText("Motor", { selector: "b" })).toBeInTheDocument();
    // What else the page has makes room for the check.
    expect(screen.queryByText("Earlier")).not.toBeInTheDocument();

    answers = [() => Response.json({ added: { insurers: 0, insurance_types: 1, clients: 1, policies: 1, payments: 0 } })];
    await press("Add 1 client, 1 policy and 1 insurance type");
    expect(await screen.findByText("Added 1 client, 1 policy and 1 insurance type from book.csv.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See Today" })).toHaveAttribute("href", "/today");
    expect(screen.getByRole("heading", { name: "Your book is in PolicyDesk" })).toHaveFocus();

    answers = [() => new Response(null, { status: 204 })];
    await press("Undo the import of book.csv");
    expect(await screen.findByText("Everything from book.csv was removed.")).toBeInTheDocument();
    expect(sent.at(-1)).toMatchObject({ method: "DELETE", options: { accept: null } });
  });

  it("shows rows with problems first, and leaves them out on request", async () => {
    await choose(HEADINGS, GOOD, BAD);
    expect(screen.getByRole("listitem")).toHaveTextContent(/row 3.*Imran Khan.*Premium: "abc" is not an amount/);
    expect(button(/^Add/)).toBeDisabled();

    await press("Leave out this row");
    await waitFor(() => expect(button(/^Add 1 client/)).toBeEnabled());
    expect(sent.at(-1)!.options.leaveOut).toEqual(["0:3"]);

    await press("Left out 1");
    await press("Take row 3 back in");
    expect(await screen.findByText(/"abc" is not an amount/)).toBeInTheDocument();
  });

  it("asks which column it is when none fits, with an example from each", async () => {
    await choose("Party Name,Whom,Class,Policy No", "Asha Rao,98765 43210,Motor,POL-1");
    expect(screen.getByText(/A new one needs a phone number/)).toBeInTheDocument();

    await userEvent.click(screen.getByText("3 columns recognised"));
    const phone = screen.getByLabelText("Phone");
    expect(within(phone).getByRole("option", { name: "Whom (98765 43210)" })).toBeInTheDocument();
    await userEvent.selectOptions(phone, "Whom (98765 43210)");

    await waitFor(() => expect(button(/^Add 1 client/)).toBeEnabled());
    expect(sent.at(-1)!.options.sheets![0].columns).toEqual({ clientName: 0, phone: 1, insuranceType: 2, policyNumber: 3 });
  });

  it("names the columns that are left out, also while it asks for another one", async () => {
    await choose("Party Name,Mob No,Took what,Policy No,Prem,Slip", "Asha Rao,98765 43210,Blue,POL-1,12000,2027-01-05");
    await userEvent.selectOptions(screen.getByLabelText(/^This file has/), "policies");
    expect(await screen.findByText("Which column is insurance type?")).toBeInTheDocument();
    expect(screen.getByText("Took what and Slip")).toBeInTheDocument();
    // Excel keeps dates as numbers, which would be shown the way computers write them.
    expect(within(screen.getByLabelText("Due date")).getByRole("option", { name: "Slip (5 Jan 2027)" })).toBeInTheDocument();
  });

  it("keeps asking about a column that several fit, also after another one was chosen", async () => {
    await choose("Name,Mobile,Phone,E-Mail,Remarks", "Asha Rao,98765 43210,080 1234,a@example.test,none");
    expect(screen.getByText("Which column is phone?")).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Email"), "Not in this file");
    await waitFor(() => expect(sent).toHaveLength(2));
    await waitFor(() => expect(screen.getByLabelText("Phone")).toBeEnabled());
    expect(screen.getByText("Which column is phone?")).toBeInTheDocument();
    expect(button(/^(Add|Nothing)/)).toBeDisabled();

    await userEvent.selectOptions(screen.getByLabelText("Phone"), "Mobile (98765 43210)");
    await waitFor(() => expect(button("Add 1 client")).toBeEnabled());
  });

  it("asks whether Excel's dates are right when it only understood some of them", async () => {
    const swapped = TEXTS.import.dateMaybeSwapped.replace("{day}", "5 Mar 2027");
    const show = (excelDates: string | null) => async (options: Sent["options"]) => {
      const lines = new TextEncoder().encode([HEADINGS, GOOD].join("\n"));
      const preview = await previewImport(emptyBook, lines, { ...options, leaveOut: [] });
      return Response.json({
        ...preview,
        sheets: preview.sheets.map((sheet) => ({ ...sheet, excelDates })),
        rows: preview.rows.map((row) => (excelDates ? row : { ...row, status: "problem", problems: [{ field: "dueDate", text: swapped, maybeSwapped: { shown: "2027-03-05", swapped: "2027-05-03" } }] }))
      });
    };
    answers = [show(null) as never, show("swapped") as never];
    await choose(HEADINGS, GOOD);
    expect(screen.getByText(/^Due date: Excel shows 5 Mar 2027 here/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Leave out this row" })).not.toBeInTheDocument();
    expect(screen.getByText("First say above whether Excel swapped day and month.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "It should be 3 May 2027" }));

    await waitFor(() => expect(screen.getByRole("radio", { name: "Yes, swap them back" })).toBeChecked());
    expect(sent.at(-1)!.options.sheets![0].excelDates).toBe("swapped");
    // The answer goes along with every later request.
    await userEvent.click(screen.getByRole("radio", { name: /Month first/, hidden: true }));
    await waitFor(() => expect(sent.at(-1)!.options.sheets![0]).toMatchObject({ monthFirst: true, excelDates: "swapped" }));
  });

  it("matches the columns anew when the sheet is something else", async () => {
    await choose(HEADINGS, GOOD);
    await userEvent.selectOptions(screen.getByLabelText("This file has"), "Clients");

    await waitFor(() => expect(button("Add 1 client")).toBeEnabled());
    expect(sent.at(-1)!.options.sheets![0]).not.toHaveProperty("columns");
  });

  it("says why a file cannot be read, and lets another be chosen", async () => {
    answers = [() => Response.json({ error: "This is not an Excel (.xlsx) or CSV file." }, { status: 422 })];
    render(<ToastProvider><ImportDesk isNew={false}>{null}</ImportDesk></ToastProvider>);
    const file = new File(["x"], "photo.jpg");
    file.slice = () => ({ arrayBuffer: async () => new ArrayBuffer(1) }) as Blob;
    fireEvent.change(screen.getByLabelText(/Choose your Excel or CSV file/), { target: { files: [file] } });

    expect(await screen.findByText(/This is not an Excel/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Choose your Excel or CSV file/)).toBeEnabled();
  });

  it("uses the same id when the answer got lost, and a new one after a new preview", async () => {
    await choose(HEADINGS, GOOD);
    answers = [
      () => { throw new TypeError("Failed to fetch"); },
      () => Response.json({ error: "Something changed since the preview.", preview: { ...lastPreview!, fingerprint: "new" } }, { status: 409 }),
      () => Response.json({ added: { insurers: 0, insurance_types: 0, clients: 1, policies: 1, payments: 0 } })
    ];
    const lastPreview: ImportPreview = await previewImport(emptyBook, new TextEncoder().encode([HEADINGS, GOOD].join("\n")), {});

    await press(/^Add/);
    expect(await screen.findByText(/nothing is added twice/)).toBeInTheDocument();
    await press(/^Add/);
    expect(await screen.findByText("Something changed since the preview.")).toBeInTheDocument();
    await press(/^Add/);
    await screen.findByText(/^Added 1 client and 1 policy/);

    const [first, second, third] = sent.slice(-3).map(({ options }) => options);
    expect(second.id).toBe(first.id);
    expect(third.id).not.toBe(first.id);
    expect(third.fingerprint).toBe("new");
  });

  it("notices that the file was saved again since it was chosen", async () => {
    const file = await choose(HEADINGS, BAD);
    file.slice = () => ({ arrayBuffer: () => Promise.reject(new DOMException("", "NotReadableError")) }) as unknown as Blob;
    await press("Leave out this row");

    expect(await screen.findByText(/book.csv was changed since you chose it. Choose it again./)).toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });

  it("shows what would be lost before it takes an import back that was worked with", async () => {
    await choose(HEADINGS, GOOD);
    const lost = { changed_clients: 0, changed_policies: 0, changed_payments: 2, added_policies: 0, added_payments: 1, reminders: 0, permissions: 0 };
    answers = [
      () => Response.json({ added: { insurers: 0, insurance_types: 0, clients: 1, policies: 0, payments: 0 } }),
      () => Response.json({ error: "You have worked with these records since.", lost }, { status: 409 }),
      () => new Response(null, { status: 204 })
    ];
    await press(/^Add/);
    await press(/^Undo the import/);
    expect((await screen.findAllByRole("listitem")).map((line) => line.textContent)).toEqual(["2 payments were changed", "1 payment was added"]);

    await press("Remove it all anyway");
    await screen.findByText("Everything from book.csv was removed.");
    expect(sent.at(-1)!.options.accept).toEqual(lost);
  });
});

describe("the words of an import", () => {
  it("leaves out what is zero, and counts like people do", () => {
    expect(addedInWords({ clients: 1200, policies: 0, payments: 1, insurance_types: 0, insurers: 0 })).toBe("1,200 clients and 1 payment");
    expect(workInWords({ changed_clients: 1 } as never)).toEqual(["1 client was changed"]);
  });

  it("names a column without a heading by its letter", () => {
    expect([0, 25, 26, 701, 702].map((column) => columnName({ headings: [] }, column))).toEqual([
      "Column A", "Column Z", "Column AA", "Column ZZ", "Column AAA"
    ]);
  });
});
