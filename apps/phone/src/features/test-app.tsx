import { act, fireEvent, render, screen } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ScreenStackItem } from "react-native-screens";
import type { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import AppNavigator from "@/navigation/app-navigator";

// Runs the real screens, navigator and Supabase library in a test. Only the network, the clock, the
// phone's storage and the system's date picker are replaced. Import this before any screen.

type PickerProps = Pick<Parameters<typeof DateTimePickerAndroid.open>[0], "onValueChange">;
let mockPicker: PickerProps;

jest.mock("@/lib/env", () => ({
  getSupabaseEnv: () => ({ url: "https://project.supabase.co", anonKey: "public-key", address: "https://desk.example" }),
}));

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("@react-native-community/datetimepicker", () => ({
  __esModule: true,
  default: (props: PickerProps) => {
    mockPicker = props;
    return null;
  },
  DateTimePickerAndroid: {
    open: (props: PickerProps) => {
      mockPicker = props;
    },
  },
}));

type Row = Record<string, unknown>;
type Sent = { method: string; table: string; params: Record<string, string>; body?: Row };
type Failure = { on: string; status: number; body: Row };

/** The rows of each table. A joined record is part of its row, such as `policies` in a payment. */
export let tables: Record<string, Row[]>;
/** Every request that was sent, oldest first. */
export let sent: Sent[];
/** What the functions of the database answer, by name. */
export let functions: Record<string, (input: Row) => unknown>;
let failures: Failure[];
let lost: string[];

export const sentWith = (method: string) => sent.filter((request) => request.method === method);

/** Makes requests such as "GET payments" fail until `repair` is called. */
export function breakDown(on: string, message = "The database is being repaired.", code = "XX000") {
  failures.push({ on, status: 500, body: { code, message } });
}

/** Makes requests such as "POST payments" reach the server, but not its answer, until `repair` is called. */
export function loseAnswers(on: string) {
  lost.push(on);
}

export function repair() {
  failures = [];
  lost = [];
}

/** Makes every request from now on take this long. */
export function answerAfter(seconds: number) {
  globalThis.fetch = async (...request) => {
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
    return fakeServer(...request);
  };
}

/** Leaves every request from now on without an answer. Returns how many of them were given up. */
export function neverAnswer() {
  const given = { up: 0 };
  globalThis.fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        given.up++;
        reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
      });
    });
  return given;
}

export function answer() {
  globalThis.fetch = fakeServer;
}

const OPERATORS: Record<string, (value: unknown, wanted: string) => boolean> = {
  eq: (value, wanted) => String(value) === wanted,
  neq: (value, wanted) => String(value) !== wanted,
  lt: (value, wanted) => value != null && String(value) < wanted,
  gt: (value, wanted) => value != null && String(value) > wanted,
  gte: (value, wanted) => value != null && String(value) >= wanted,
  is: (value) => value == null,
  in: (value, wanted) => wanted.slice(1, -1).split(",").includes(String(value)),
};

/** "(a.eq.1,and(b.eq.2,c.eq.3))" as "a.eq.1" and "and(b.eq.2,c.eq.3)". */
const partsOf = (list: string) => list.slice(1, -1).match(/\w+\([^)]*\)|[^,]+/g) ?? [];

const meetsPart = (row: Row, part: string) => {
  const dot = part.indexOf(".");
  return meets(row, part.slice(0, dot), part.slice(dot + 1));
};

function meets(row: Row, column: string, condition: string): boolean {
  if (column === "or") {
    return partsOf(condition).some((part) => {
      if (part.startsWith("and(")) return partsOf(part.slice(3)).every((each) => meetsPart(row, each));
      return meetsPart(row, part);
    });
  }
  if (condition.startsWith("not.")) return !meets(row, column, condition.slice(4));
  const dot = condition.indexOf(".");
  return OPERATORS[condition.slice(0, dot)](row[column], condition.slice(dot + 1));
}

/** Applies a condition on joined records, such as "policies.payments.status", which leaves the row itself there. */
function narrowed(row: Row, [table, ...rest]: string[], condition: string): Row {
  const joined = (row[table] ?? []) as Row[];
  if (rest.length === 1) return { ...row, [table]: joined.filter((record) => meets(record, rest[0], condition)) };
  return { ...row, [table]: joined.map((record) => narrowed(record, rest, condition)) };
}

function inOrder(rows: Row[], order = ""): Row[] {
  const keys = order.split(",").filter(Boolean).map((key) => key.split("."));
  return [...rows].sort((a, b) => {
    for (const [column, direction, nulls] of keys) {
      const [x, y] = [a[column], b[column]];
      if (x === y) continue;
      if (x == null || y == null) return (x == null) === (nulls === "nullsfirst") ? -1 : 1;
      return (x < y) === (direction === "desc") ? 1 : -1;
    }
    return 0;
  });
}

/** Joined records are part of an answer only when the request asked for them. */
function selected(rows: Row[], select: string): unknown {
  return JSON.parse(JSON.stringify(rows), (key, value) => {
    const isJoined = value !== null && typeof value === "object" && key in tables;
    return isJoined && !new RegExp(`\\b${key}(!\\w+)?\\(`).test(select) ? undefined : value;
  });
}

const SETTINGS = /^(select|columns|limit|offset)$|order$/;

async function fakeServer(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const response = await answerTo(input, init);
  const { method, table } = sent[sent.length - 1];
  if (lost.includes(`${method} ${table}`)) throw new TypeError("Network request failed");
  return response;
}

/** Answers like the data API of a Supabase project, including its limit of 1,000 rows. */
async function answerTo(input: RequestInfo | URL, init: RequestInit): Promise<Response> {
  const url = new URL(String(input));
  const reply = (status: number, body: unknown, headers = {}) =>
    new Response(JSON.stringify(body), { status, headers });

  const isFunction = url.pathname.includes("/rpc/");
  const method = isFunction ? "RPC" : (init.method ?? "GET");
  const table = url.pathname.split("/").pop() ?? "";
  const { select = "*", order, limit = "1000", offset = "0", ...params } = Object.fromEntries(url.searchParams);
  const body = init.body ? JSON.parse(String(init.body)) : undefined;
  sent.push({ method, table, params, body });

  const failure = failures.find(({ on }) => on === `${method} ${table}`);
  if (failure) return reply(failure.status, failure.body);

  if (isFunction) return reply(200, functions[table](body ?? {}));

  if (method === "POST") {
    if (tables[table].some((row) => row.id === body.id)) {
      return reply(409, { code: "23505", message: `duplicate key value violates unique constraint "${table}_pkey"` });
    }
    const joined = (name: string, id: unknown) => tables[name].find((row) => row.id === id);
    tables[table].push({
      ...body,
      clients: joined("clients", body.client_id),
      insurance_types: joined("insurance_types", body.insurance_type_id),
      policies: joined("policies", body.policy_id),
    });
    return new Response(null, { status: 201 });
  }

  // A column can have two conditions, such as the first and the last day of a month.
  const all = [...url.searchParams].filter(([name]) => !SETTINGS.test(name));
  const conditions = all.filter(([name]) => !name.includes("."));
  const joinedConditions = all.filter(([name]) => name.includes("."));
  const found = tables[table].filter((row) => conditions.every(([column, value]) => meets(row, column, value)));

  // A payment always belongs to a policy, and a policy to a client, also where a test leaves them out.
  if (table === "payments") {
    for (const row of found) row.policies = { client_id: "c1", clients: {}, insurance_types: { name: "Motor" }, payments: [], ...(row.policies as Row) };
  }

  if (table === "clients") for (const row of found) row.policies ??= [];

  if (method === "DELETE") {
    tables[table] = tables[table].filter((row) => !found.includes(row));
    return reply(200, found);
  }

  if (method === "PATCH") {
    found.forEach((row) => Object.assign(row, body));
    return reply(200, selected(found, select));
  }

  const first = Number(offset);
  const rows = inOrder(found, order)
    .slice(first, first + Math.min(Number(limit), 1000))
    .map((row) => joinedConditions.reduce((left, [path, condition]) => narrowed(left, path.split("."), condition), row));
  return reply(200, selected(rows, select), { "content-range": `${first}-${first + rows.length}/${found.length}` });
}

/** What the phone has stored for an agent who is signed in. */
const SESSION = {
  access_token: "access",
  refresh_token: "refresh",
  token_type: "bearer",
  expires_at: Date.parse("2030-01-01T00:00:00Z") / 1000,
  user: { id: "agent-1" },
};

/** Call this in `describe`. It is 1:30 at night on 23 December 2026 in India, still the 22nd elsewhere. */
export function useTestApp() {
  // The first test of a file also compiles the whole app, which is slow on a busy computer.
  jest.setTimeout(60_000);

  beforeEach(async () => {
    await AsyncStorage.setItem("sb-project-auth-token", JSON.stringify(SESSION));
    jest.useFakeTimers({ now: new Date("2026-12-22T20:00:00Z") });
    globalThis.fetch = fakeServer;
    tables = { clients: [], policies: [], payments: [], insurance_types: [], payment_history: [] };
    functions = { ensure_instalments: () => 0, open_renewals: () => [], message_pulse: () => ({ version: "0", unread: 0, chat: null }) };
    sent = [];
    failures = [];
    lost = [];
  });

  afterEach(() => {
    screen.unmount();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });
}

export const pass = (seconds: number) => act(() => jest.advanceTimersByTimeAsync(seconds * 1000));

export async function openApp() {
  render(<AppNavigator />);
  await pass(1);
}

/** Presses what the agent sees on the screen that is open now, and waits for what follows. */
export async function press(name: string | RegExp) {
  const buttons = screen.queryAllByRole("button", { name });
  const target = buttons.at(-1) ?? screen.getAllByText(name).at(-1);
  if (!target) throw new Error(`There is nothing to press called ${name}`);
  fireEvent.press(target);
  await pass(1);
}

export async function openTab(name: string) {
  // The tabs come last on the screen, after a header that can have the same words.
  const label = screen.getAllByText(name).at(-1);
  if (!label) throw new Error(`There is no tab called ${name}`);
  fireEvent.press(label);
  await pass(1);
}

/** Presses the arrow in the header, which the phone draws itself, of the last tab that was opened. */
export async function goBack() {
  const open = screen.UNSAFE_getAllByType(ScreenStackItem).filter(({ props }) => !props["aria-hidden"]);
  act(() => open.at(-1)?.props.onHeaderBackButtonClicked());
  await pass(1);
}

export function type(label: string, text: string) {
  fireEvent.changeText(screen.getByLabelText(label), text);
}

export async function pickDay(label: string, day: string) {
  await press(new RegExp(`^${label}: `));
  const [year, month, date] = day.split("-").map(Number);
  act(() => mockPicker.onValueChange?.({ nativeEvent: { timestamp: 0, utcOffset: 0 } }, new Date(year, month - 1, date, 12)));
}
