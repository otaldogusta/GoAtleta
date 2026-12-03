import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Updates from "expo-updates";
import { createElement, type ReactNode } from "react";
import { AppState } from "react-native";

import { AppUpdateModal } from "../AppUpdateModal";

const modal = (canPrompt: boolean) => createElement(AppUpdateModal, { canPrompt });

jest.mock("expo-updates", () => ({ useUpdates: jest.fn(), reloadAsync: jest.fn() }));
jest.mock("../ModalSheet", () => ({
  ModalSheet: ({ children, visible }: { children: ReactNode; visible: boolean }) => visible ? children : null,
}));
jest.mock("../app-theme", () => ({ useAppTheme: () => ({ colors: {}, mode: "dark" }) }));

const initialAppState = AppState.currentState;

beforeEach(() => {
  AppState.currentState = "active";
  jest.mocked(Updates.reloadAsync).mockReset().mockResolvedValue(undefined);
  jest.mocked(Updates.useUpdates).mockReturnValue({ isUpdatePending: true } as ReturnType<typeof Updates.useUpdates>);
});

afterEach(() => {
  AppState.currentState = initialAppState;
  jest.restoreAllMocks();
});

it("waits for a downloaded update and an eligible screen", () => {
  const { rerender } = render(modal(false));
  expect(screen.queryByText("Atualização pronta")).toBeNull();
  jest.mocked(Updates.useUpdates).mockReturnValue({ isUpdatePending: false } as ReturnType<typeof Updates.useUpdates>);
  rerender(modal(true));
  expect(screen.queryByText("Atualização pronta")).toBeNull();
  expect(Updates.reloadAsync).not.toHaveBeenCalled();
});

it("defers the restart for the current session", () => {
  const { rerender } = render(modal(true));
  fireEvent.press(screen.getByText("Agora não"));
  rerender(modal(false));
  rerender(modal(true));
  expect(screen.queryByText("Atualização pronta")).toBeNull();
  expect(Updates.reloadAsync).not.toHaveBeenCalled();
});

it("lets the user retry after a failed restart", async () => {
  jest.mocked(Updates.reloadAsync).mockRejectedValueOnce(new Error("restart failed"));
  render(modal(true));
  fireEvent.press(screen.getByText("Reiniciar agora"));
  await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
  fireEvent.press(screen.getByText("Reiniciar agora"));
  expect(Updates.reloadAsync).toHaveBeenCalledTimes(2);
});
