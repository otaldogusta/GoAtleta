import { createContext, forwardRef, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";
import {
  Keyboard, KeyboardAvoidingView, Platform, ScrollView as NativeScrollView, TextInput as NativeTextInput, View,
  type ReactNativeElement, type ScrollViewProps, type TextInputProps, type ViewProps,
} from "react-native";
import { fieldScrollOffset } from "./keyboard-field-scroll";

type Field = {
  input: NativeTextInput;
  box: View | NativeTextInput;
};

type FormScroll = {
  setFocus: (field: Field | null, input: NativeTextInput) => void;
};

const ScrollContext = createContext<FormScroll | null>(null);
const BoxContext = createContext<RefObject<View | null> | null>(null);

export function KeyboardFieldBox(props: ViewProps) {
  const box = useRef<View>(null);
  if (Platform.OS !== "android") return <View {...props} />;
  return (
    <View {...props} ref={box} collapsable={false}>
      <BoxContext.Provider value={box}>{props.children}</BoxContext.Provider>
    </View>
  );
}

const AndroidTextInput = forwardRef<NativeTextInput, TextInputProps>(function AndroidTextInput(
  { onFocus, onBlur, ...props }, forwardedRef,
) {
  const scope = useContext(ScrollContext);
  const box = useContext(BoxContext);
  const input = useRef<NativeTextInput | null>(null);
  const setInput = useCallback((instance: NativeTextInput | null) => {
    input.current = instance;
    if (typeof forwardedRef === "function") return forwardedRef(instance);
    if (forwardedRef) forwardedRef.current = instance;
  }, [forwardedRef]);

  return (
    <NativeTextInput
      {...props}
      ref={setInput}
      onFocus={event => {
        const instance = input.current;
        if (instance && props.showSoftInputOnFocus !== false) {
          scope?.setFocus({ input: instance, box: box?.current ?? instance }, instance);
        }
        onFocus?.(event);
      }}
      onBlur={event => {
        if (input.current) scope?.setFocus(null, input.current);
        onBlur?.(event);
      }}
    />
  );
});

const AndroidScrollView = forwardRef<NativeScrollView, ScrollViewProps>(function AndroidScrollView(
  { children, onLayout, ...props }, forwardedRef,
) {
  const parentScope = useContext(ScrollContext);
  const scroll = useRef<NativeScrollView | null>(null);
  const focused = useRef<Field | null>(null);
  const frame = useRef(0);
  const keyboard = useRef<ReturnType<typeof Keyboard.addListener> | null>(null);
  const canScroll = !props.horizontal && props.scrollEnabled !== false;
  const setScroll = useCallback((instance: NativeScrollView | null) => {
    scroll.current = instance;
    if (typeof forwardedRef === "function") return forwardedRef(instance);
    if (forwardedRef) forwardedRef.current = instance;
  }, [forwardedRef]);

  const reveal = useCallback(() => {
    if (!focused.current) return;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const field = focused.current;
      const scrollView = scroll.current;
      const viewport = scrollView?.getNativeScrollRef() as ReactNativeElement | null | undefined;
      if (!field || !scrollView || !viewport ||
          NativeTextInput.State.currentlyFocusedInput() !== field.input ||
          !viewport.contains(field.box)) return;
      const visibleArea = viewport.getBoundingClientRect();
      const box = field.box.getBoundingClientRect();
      if (visibleArea.height <= 0 || box.height <= 0) return;
      const offset = viewport.scrollTop;
      const gap = field.box === field.input ? 20 : 8;
      const next = fieldScrollOffset(box.top - visibleArea.top + offset, box.height, offset, visibleArea.height, gap);
      if (next !== offset) scrollView.scrollTo({ y: next, animated: false });
    });
  }, []);

  const clearFocus = useCallback(() => {
    keyboard.current?.remove();
    keyboard.current = null;
    cancelAnimationFrame(frame.current);
    focused.current = null;
  }, []);
  useEffect(() => clearFocus, [canScroll, clearFocus]);

  const scope = useMemo<FormScroll>(() => ({
    setFocus: (field, input) => {
      if (!field) {
        if (focused.current?.input === input) clearFocus();
        return;
      }
      focused.current = field;
      keyboard.current ??= Keyboard.addListener("keyboardDidShow", reveal);
      reveal();
    },
  }), [clearFocus, reveal]);

  const body = (
    <NativeScrollView
      {...props}
      ref={setScroll}
      onLayout={event => {
        onLayout?.(event);
        reveal();
      }}
    >
      {children}
    </NativeScrollView>
  );

  return (
    <ScrollContext.Provider value={canScroll ? scope : parentScope}>
      {body}
    </ScrollContext.Provider>
  );
});

// Keep the original host components and their refs on web and iOS.
export type TextInput = NativeTextInput;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- Keep the React Native type and component under one import.
export const TextInput = Platform.OS === "android" ? AndroidTextInput : NativeTextInput;
export type ScrollView = NativeScrollView;
// eslint-disable-next-line @typescript-eslint/no-redeclare -- Keep the React Native type and component under one import.
export const ScrollView = Platform.OS === "android" ? AndroidScrollView : NativeScrollView;

export function AndroidModalKeyboardFrame({ children }: { children: ReactNode }) {
  if (Platform.OS !== "android") return <>{children}</>;
  return (
    <ScrollContext.Provider value={null}>
      <KeyboardAvoidingView behavior="height" style={{ flex: 1 }}>
        {children}
      </KeyboardAvoidingView>
    </ScrollContext.Provider>
  );
}

export function AndroidFormScroll({ children, contentContainerStyle }: Pick<ScrollViewProps, "children" | "contentContainerStyle">) {
  if (Platform.OS !== "android") return <>{children}</>;
  return (
    <ScrollView
      style={{ flexGrow: 0, flexShrink: 1, minHeight: 0 }}
      contentContainerStyle={contentContainerStyle}
      keyboardShouldPersistTaps="handled"
      nestedScrollEnabled
    >
      {children}
    </ScrollView>
  );
}

export function renderKeyboardAwareListScroll(props: ScrollViewProps) {
  return <ScrollView {...props} />;
}
