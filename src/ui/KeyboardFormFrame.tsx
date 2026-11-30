import { useEffect, useRef, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";

const frameStyle = { flex: 1, minHeight: 0 };
const keyboardGap = 12;
const minimumKeyboardHeight = 100;
const editableField = [
  "input:not([readonly]):not([disabled]):not([type=button]):not([type=checkbox]):not([type=radio])",
  "textarea:not([readonly]):not([disabled])",
].join(", ");

export function KeyboardFormFrame({ children }: { children: ReactNode }) {
  const frameRef = useRef<View>(null);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const frame = frameRef.current as unknown as HTMLElement | null;
    const viewport = window.visualViewport;
    if (!frame || !viewport) return;

    let frameId = 0;
    const updateFrame = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(() => {
        const field = document.activeElement;
        const focusedField = field?.matches(editableField) && frame.contains(field) ? field : null;
        // Compare heights at the same scale so pinch zoom alone does not look like a keyboard.
        const keyboardHeight = document.documentElement.clientHeight - viewport.height * viewport.scale;
        if (keyboardHeight < minimumKeyboardHeight || (!focusedField && !frame.style.maxHeight)) {
          frame.style.removeProperty("max-height");
          return;
        }

        const visibleBottom = viewport.offsetTop + viewport.height - keyboardGap;
        const frameTop = frame.getBoundingClientRect().top;
        frame.style.maxHeight = `${Math.max(0, Math.floor(visibleBottom - frameTop))}px`;
        focusedField?.parentElement?.scrollIntoView({ block: "nearest" });
      });
    };

    viewport.addEventListener("resize", updateFrame);
    viewport.addEventListener("scroll", updateFrame);
    frame.addEventListener("focusin", updateFrame);
    frame.addEventListener("focusout", updateFrame);
    updateFrame();
    return () => {
      cancelAnimationFrame(frameId);
      viewport.removeEventListener("resize", updateFrame);
      viewport.removeEventListener("scroll", updateFrame);
      frame.removeEventListener("focusin", updateFrame);
      frame.removeEventListener("focusout", updateFrame);
      frame.style.removeProperty("max-height");
    };
  }, []);

  if (Platform.OS === "web") return <View ref={frameRef} style={frameStyle}>{children}</View>;
  return (
    <KeyboardAvoidingView style={frameStyle} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      {children}
    </KeyboardAvoidingView>
  );
}
