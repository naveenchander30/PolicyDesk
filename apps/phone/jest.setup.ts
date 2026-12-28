// The first test in a file also loads the app, which takes seconds on a busy computer.
// This only ends a test that hangs. Waiting inside the app is tested with a fake clock.
jest.setTimeout(30_000);

jest.mock("react-native-gesture-handler", () => {
  const React = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return {
    GestureHandlerRootView: (props: { children: React.ReactNode }) =>
      React.createElement(View, null, props.children),
    Swipeable: (props: { children: React.ReactNode }) =>
      React.createElement(View, null, props.children),
  };
});

// The real provider shows nothing until the phone has told it how large the screen is.
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

jest.mock("@react-native-community/datetimepicker", () => {
  return () => null;
});
