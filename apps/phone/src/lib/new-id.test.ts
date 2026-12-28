import { Platform } from "react-native";
import { newId } from "./new-id";

const VERSION_4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("newId", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([Platform.OS, "web"] as const)("makes a different valid id each time on %s", (os) => {
    jest.replaceProperty(Platform, "OS", os);
    const ids = Array.from({ length: 1000 }, newId);
    expect(ids.filter((id) => !VERSION_4.test(id))).toEqual([]);
    expect(new Set(ids).size).toBe(1000);
  });
});
