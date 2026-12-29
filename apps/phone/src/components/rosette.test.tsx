import { AccessibilityInfo } from "react-native";
import { act, render, screen } from "@testing-library/react-native";
import { G, Path } from "react-native-svg";
import { EmptyRing, Rosette } from "./rosette";

const facts = { years: 3, ring: "paid", daysLate: 0 } as const;
const lines = () => screen.UNSAFE_getAllByType(Path);
const isBeingDrawn = () => screen.UNSAFE_getAllByType(G).some(({ props }) => props.strokeDasharray);

// The phone's own setting is asked for when the app starts, so it is remembered from the import above.
const setReducedMotion: (value: boolean) => void = (AccessibilityInfo.addEventListener as jest.Mock).mock.calls.find(
  ([event]) => event === "reduceMotionChanged",
)[1];

describe("Rosette", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    setReducedMotion(false);
    jest.useRealTimers();
  });

  it("has one band for each year and one ring around them", () => {
    render(<Rosette facts={facts} typeName="Motor" size={280} />);
    const three = lines().length;
    screen.rerender(<Rosette facts={{ ...facts, years: 4 }} typeName="Motor" size={280} />);
    expect(lines().length).toBeGreaterThan(three);
  });

  it("has a seed in the middle before the first paid year, small and large, but not where there is no policy", () => {
    const seedWidth = 12;
    for (const size of [52, 280]) {
      render(<Rosette facts={{ years: 0, ring: "upcoming", daysLate: 0 }} typeName="Motor" size={size} />);
      expect(lines().map(({ props }) => props.strokeWidth)).toContain(seedWidth);
      screen.unmount();
    }
    render(<EmptyRing size={104} />);
    expect(lines()).toHaveLength(1);
    expect(lines()[0].props.strokeWidth).toBeLessThan(seedWidth);
  });

  it("is finished at once in a list, and draws itself once where it is opened", () => {
    render(<Rosette facts={facts} typeName="Motor" size={52} />);
    expect(isBeingDrawn()).toBe(false);
    screen.unmount();

    render(<Rosette facts={facts} typeName="Motor" size={280} draws />);
    expect(isBeingDrawn()).toBe(true);
    act(() => jest.advanceTimersByTime(1100));
    expect(isBeingDrawn()).toBe(false);
  });

  it("is finished from the start for somebody who asked for less movement", () => {
    setReducedMotion(true);
    render(<Rosette facts={facts} typeName="Motor" size={280} draws />);
    expect(isBeingDrawn()).toBe(false);
  });
});
