import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { getBiometricsEnabled } from "../biometric-settings";
import {
    BiometricLockProvider,
    useBiometricLock,
    nextBiometricFailureState,
    shouldAllowBiometricLoginPrompt,
    shouldLockBiometricSession,
    shouldRelockOnForeground,
} from "../biometric-lock";

jest.mock("../biometric-settings", () => ({
  getBiometricsEnabled: jest.fn(async () => false),
  setBiometricsEnabled: jest.fn(async () => undefined),
}));

jest.mock("../biometrics", () => ({
  promptBiometrics: jest.fn(async () => false),
}));

describe("biometric-lock core", () => {
  test("starts locked only for native + session + enabled", () => {
    expect(
      shouldLockBiometricSession({
        isNative: true,
        sessionActive: true,
        isEnabled: true,
      })
    ).toBe(true);
    expect(
      shouldLockBiometricSession({
        isNative: true,
        sessionActive: false,
        isEnabled: true,
      })
    ).toBe(false);
    expect(
      shouldLockBiometricSession({
        isNative: false,
        sessionActive: true,
        isEnabled: true,
      })
    ).toBe(false);
  });

  test("success path is represented by no failure increments", () => {
    const firstFailure = nextBiometricFailureState(0);
    expect(firstFailure.failedAttempts).toBe(1);
    expect(firstFailure.forceRelogin).toBe(false);
  });

  test("third consecutive failure triggers force relogin", () => {
    const state1 = nextBiometricFailureState(0);
    const state2 = nextBiometricFailureState(state1.failedAttempts);
    const state3 = nextBiometricFailureState(state2.failedAttempts);
    expect(state3.failedAttempts).toBe(3);
    expect(state3.forceRelogin).toBe(true);
  });

  test("relocks when app returns from background or inactive", () => {
    expect(shouldRelockOnForeground("background", "active")).toBe(true);
    expect(shouldRelockOnForeground("inactive", "active")).toBe(true);
    expect(shouldRelockOnForeground("active", "active")).toBe(false);
  });

  test("allows biometric login prompt only on native with biometrics enabled", () => {
    expect(
      shouldAllowBiometricLoginPrompt({
        isNative: true,
        isEnabled: true,
      })
    ).toBe(true);
    expect(
      shouldAllowBiometricLoginPrompt({
        isNative: true,
        isEnabled: false,
      })
    ).toBe(false);
    expect(
      shouldAllowBiometricLoginPrompt({
        isNative: false,
        isEnabled: true,
      })
    ).toBe(false);
  });
});

test("a restored native session never exposes enabled biometrics as hydrated and unlocked", async () => {
  let resolvePreference!: (enabled: boolean) => void;
  jest.mocked(getBiometricsEnabled).mockImplementationOnce(() => new Promise(resolve => { resolvePreference = resolve; }));
  const states: { preferenceLoaded: boolean; isEnabled: boolean; isUnlocked: boolean }[] = [];
  function Probe() {
    const { preferenceLoaded, isEnabled, isUnlocked } = useBiometricLock();
    states.push({ preferenceLoaded, isEnabled, isUnlocked });
    return null;
  }
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(React.createElement(BiometricLockProvider, {
      sessionActive: true, onForceRelogin: jest.fn(), children: React.createElement(Probe),
    }));
  });
  try {
    expect(states.every(state => !state.preferenceLoaded)).toBe(true);
    await act(async () => { resolvePreference(true); });
    expect(states.at(-1)).toEqual({ preferenceLoaded: true, isEnabled: true, isUnlocked: false });
    expect(states.some(state => state.preferenceLoaded && (!state.isEnabled || state.isUnlocked))).toBe(false);
  } finally {
    act(() => tree.unmount());
  }
});
