import type { ComponentProps } from "react";
import { useAppTheme } from "./app-theme";
import { GoAtletaIcon } from "./icon-registry";
import { Pressable } from "./Pressable";

type Props = Pick<ComponentProps<typeof Pressable>, "accessibilityLabel" | "disabled" | "onPress" | "style"> & {
  visible: boolean;
  outline?: boolean;
};

export function PasswordVisibilityButton({ visible, outline = false, ...props }: Props) {
  const { colors } = useAppTheme();
  const icons = outline ? { shown: "eyeOff", hidden: "view" } as const
    : { shown: "eyeOffSolid", hidden: "viewSolid" } as const;
  return (
    <Pressable accessibilityRole="button" suppressWebHoverFeedback
      accessibilityLabel={visible ? "Ocultar senha" : "Mostrar senha"} {...props}>
      {(state) => (
        <GoAtletaIcon name={visible ? icons.shown : icons.hidden} size={18}
          color={"hovered" in state && state.hovered ? colors.primaryBg : colors.muted} />
      )}
    </Pressable>
  );
}
