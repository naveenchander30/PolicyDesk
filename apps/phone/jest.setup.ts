// The first test in a file also loads the app, which takes seconds on a busy computer.
// This only ends a test that hangs. Waiting inside the app is tested with a fake clock.
jest.setTimeout(30_000);

jest.mock("@expo/vector-icons", () => {
  const React = jest.requireActual("react");
  const { Text } = jest.requireActual("react-native");
  return {
    MaterialCommunityIcons: (props: { name?: string; size?: number; color?: string }) =>
      React.createElement(Text, null, props.name || "icon"),
    Ionicons: (props: { name?: string; size?: number; color?: string }) =>
      React.createElement(Text, null, props.name || "icon"),
  };
});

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

jest.mock("@react-native-community/datetimepicker", () => {
  return () => null;
});
