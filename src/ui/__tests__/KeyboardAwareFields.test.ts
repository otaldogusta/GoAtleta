import { render } from "@testing-library/react-native";
import { createElement, useEffect } from "react";
import { Platform, Text } from "react-native";

it("keeps the Android scroll content mounted when gestures temporarily disable scrolling", () => {
  jest.replaceProperty(Platform, "OS", "android");
  try {
    const { ScrollView } = jest.requireActual<typeof import("../KeyboardAwareFields")>("../KeyboardAwareFields");
    const onMount = jest.fn();
    const onUnmount = jest.fn();
    function Content() {
      useEffect(() => {
        onMount();
        return onUnmount;
      }, []);
      return createElement(Text, null, "Campo");
    }

    const content = createElement(Content);
    const screen = render(createElement(ScrollView, null, content));
    screen.rerender(createElement(ScrollView, { scrollEnabled: false }, content));
    screen.rerender(createElement(ScrollView, { scrollEnabled: true }, content));
    expect(screen.getByText("Campo")).toBeTruthy();
    expect(onMount).toHaveBeenCalledTimes(1);
    expect(onUnmount).not.toHaveBeenCalled();
  } finally {
    jest.restoreAllMocks();
  }
});
