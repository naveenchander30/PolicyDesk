import { runInThisContext } from "node:vm";
import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";
import { DateField, isDay, readDay } from "./date-field";

// The date picker library is the real one, for both kinds of phone. Only the system's own dialog and
// wheel, which it opens, are replaced here.

const mockDialog = jest.fn();

jest.mock("@react-native-community/datetimepicker/src/picker", () => {
  const { createElement } = jest.requireActual("react");
  const Wheel = (props: object) => createElement("Wheel", { ...props, testID: "wheel" });
  return { __esModule: true, default: Object.assign(Wheel, { date: { open: (options: object) => mockDialog(options) } }) };
});

// The library also looks for Google's newer dialogs, which this app does not open.
jest.mock("@react-native-community/datetimepicker/src/materialdatepicker", () => ({}));
jest.mock("@react-native-community/datetimepicker/src/materialtimepicker", () => ({}));

jest.mock("@react-native-community/datetimepicker", () => {
  const library = "@react-native-community/datetimepicker/src";
  return {
    __esModule: true,
    default: jest.requireActual(`${library}/datetimepicker.ios`).default,
    DateTimePickerAndroid: jest.requireActual(`${library}/DateTimePickerAndroid.android`).DateTimePickerAndroid,
  };
});

// Tests get a copy of the environment, but the clock follows the time zone of the real one.
const { env } = runInThisContext("process") as NodeJS.Process;
const ownTimeZone = env.TZ;

function Field({ start = "", optional = false }: { start?: string; optional?: boolean }) {
  const [day, setDay] = useState(start);
  return <DateField label="Due date" value={day} onChange={setDay} optional={optional} />;
}

const field = () => screen.getByRole("button", { name: /^Due date: / });
const wheel = () => screen.queryByTestId("wheel");

/** The moment at which a phone's own clock shows this day, at the time of `like`. */
function sameTimeOn(like: number, year: number, month: number, date: number): number {
  const moment = new Date(like);
  moment.setFullYear(year, month - 1, date);
  return moment.getTime();
}

describe.each([
  ["Asia/Kolkata", -330],
  ["America/New_York", 300],
])("date field in %s", (timeZone, offset) => {
  beforeEach(() => {
    env.TZ = timeZone;
    mockDialog.mockReset();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (ownTimeZone === undefined) delete env.TZ;
    else env.TZ = ownTimeZone;
  });

  it("really runs in that time zone", () => {
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(offset);
  });

  it("saves the day picked on Android, and closes after OK", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    render(<Field start="2026-12-31" />);

    mockDialog.mockImplementation(async ({ value }) => {
      expect(new Date(value).toDateString()).toBe("Thu Dec 31 2026");
      return { action: "dateSetAction", timestamp: sameTimeOn(value, 2027, 1, 1), utcOffset: 0 };
    });
    await act(async () => fireEvent.press(field()));
    expect(field().props.accessibilityLabel).toBe("Due date: 1 Jan 2027");

    screen.rerender(<Field start="2026-12-31" />);
    expect(mockDialog).toHaveBeenCalledTimes(1);
  });

  it("keeps the day after Cancel on Android", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    mockDialog.mockResolvedValue({ action: "dismissedAction", timestamp: 0, utcOffset: 0 });
    render(<Field start="2026-12-31" />);
    await act(async () => fireEvent.press(field()));
    expect(field().props.accessibilityLabel).toBe("Due date: 31 Dec 2026");
    expect(mockDialog).toHaveBeenCalledTimes(1);
  });

  it("saves the day picked on iPhone, and keeps the wheel until Done", () => {
    jest.replaceProperty(Platform, "OS", "ios");
    render(<Field start="2026-12-31" />);
    fireEvent.press(field());

    for (const [date, shown] of [[1, "1 Jan 2027"], [2, "2 Jan 2027"]] as const) {
      const timestamp = sameTimeOn(wheel()?.props.date, 2027, 1, date);
      fireEvent(wheel()!, "change", { nativeEvent: { timestamp } });
      expect(field().props.accessibilityLabel).toBe(`Due date: ${shown}`);
      expect(wheel()).toBeTruthy();
    }

    fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(wheel()).toBeNull();
  });

  it("starts the iPhone wheel on today in India and takes that day if it is not turned", () => {
    jest.replaceProperty(Platform, "OS", "ios");
    jest.useFakeTimers({ now: new Date("2026-12-22T20:00:00Z") });
    render(<Field />);
    expect(field().props.accessibilityLabel).toBe("Due date: not chosen");
    fireEvent.press(field());
    expect(field().props.accessibilityLabel).toBe("Due date: 23 Dec 2026");
    expect(new Date(wheel()?.props.date).toDateString()).toBe("Wed Dec 23 2026");
    jest.useRealTimers();
  });
});

describe("date field", () => {
  afterEach(() => jest.restoreAllMocks());

  it("can be cleared only when it is optional", () => {
    render(<Field start="2026-12-31" />);
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
    screen.unmount();

    render(<Field start="2026-12-31" optional />);
    fireEvent.press(screen.getByRole("button", { name: "Clear" }));
    expect(field().props.accessibilityLabel).toBe("Due date: not chosen");
  });

  it("is typed in a browser, the way dates are written in India", () => {
    jest.replaceProperty(Platform, "OS", "web");
    const onChange = jest.fn();
    render(<DateField label="Due date" value="" onChange={onChange} />);
    expect(screen.getByPlaceholderText("dd/mm/yyyy")).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText("Due date"), "3/1/2027");
    expect(onChange).toHaveBeenLastCalledWith("2027-01-03");
    screen.unmount();

    render(<Field start="2026-12-28" />);
    const text = () => screen.getByLabelText("Due date").props.value;
    expect(text()).toBe("28/12/2026");
    expect(screen.getByText("28 Dec 2026")).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText("Due date"), "31/12/202");
    expect(text()).toBe("31/12/202");
    expect(screen.getByText("Write the date as dd/mm/yyyy, like 31/12/2026.")).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText("Due date"), "31 dec 2026");
    expect(text()).toBe("31 dec 2026");
    expect(screen.getByText("31 Dec 2026")).toBeTruthy();
  });

  it.each([
    ["28/12/2026", "2026-12-28"],
    ["5-1-2027", "2027-01-05"],
    ["5.1.2027", "2027-01-05"],
    [" 28 Dec 2026 ", "2026-12-28"],
    ["1 january 2027", "2027-01-01"],
    ["2026-12-28", "2026-12-28"],
    // The day comes first, so this is not the last day of December.
    ["12/31/2026", null],
    ["30/2/2026", null],
    ["28/12/26", null],
    ["28 xyz 2026", null],
    ["28", null],
    ["", null],
  ])("reads %p as %p", (typed, day) => {
    expect(readDay(typed)).toBe(day);
  });

  it.each([
    ["2026-02-28", true],
    ["2028-02-29", true],
    ["2026-02-30", false],
    ["2026-13-01", false],
    ["31-12-2026", false],
    ["2026-1-5", false],
    ["", false],
  ])("%p is a complete date: %p", (text, expected) => {
    expect(isDay(text)).toBe(expected);
  });
});
