import { useState } from "react";
import { View, type StyleProp, type TextStyle } from "react-native";
import { TextInput } from "../../../ui/KeyboardAwareFields";
import { supabasePost } from "../../../db/client";
import { compactUiMetrics as metrics } from "../../../theme/tokens";
import { useAppTheme } from "../../../ui/app-theme";
import { GoAtletaIcon } from "../../../ui/icon-registry";
import { OperationalText as Text } from "../../../ui/OperationalText";
import { Pressable } from "../../../ui/Pressable";
import { maskCpf } from "../../../utils/cpf";

export function PrimaryGuardianCpfField({ studentId, last4, canReveal, fieldStyle }: {
  studentId: string;
  last4?: string | null;
  canReveal: boolean;
  fieldStyle: StyleProp<TextStyle>;
}) {
  const { colors } = useAppTheme();
  const [revealed, setRevealed] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const showControl = canReveal && Boolean(last4);
  const masked = last4 ? `•••.•••.*${last4.slice(0, 2)}-${last4.slice(2)}` : "";

  async function toggle() {
    if (revealed) {
      setRevealed("");
      return;
    }
    setBusy(true);
    setError(false);
    try {
      const cpf = await supabasePost<string>("/rpc/reveal_primary_guardian_cpf", { p_student_id: studentId });
      if (!/^\d{11}$/.test(cpf) || !cpf.endsWith(last4 ?? "")) throw new Error("CPF indisponível");
      setRevealed(maskCpf(cpf));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, minWidth: 140, gap: 4 }}>
      <Text style={{ color: colors.muted, fontSize: 11 }}>CPF do responsável principal</Text>
      <View>
        <TextInput editable={false} accessibilityLabel="CPF do responsável principal"
          value={showControl && revealed ? revealed : masked}
          style={[fieldStyle, showControl && { paddingRight: metrics.touchTarget }]} />
        {showControl ? (
          <Pressable accessibilityRole="button" accessibilityLabel={revealed ? "Ocultar CPF do responsável" : "Revelar CPF do responsável"}
            disabled={busy} accessibilityState={{ busy, disabled: busy }} onPress={() => void toggle()}
            suppressWebHoverFeedback disableWebPressScale
            style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: metrics.touchTarget, alignItems: "center", justifyContent: "center" }}>
            {(state) => <GoAtletaIcon name={revealed ? "eyeOff" : "view"} size={18}
              color={"hovered" in state && state.hovered ? colors.text : colors.muted} />}
          </Pressable>
        ) : null}
      </View>
      {error ? <Text accessibilityRole="alert" style={{ color: colors.dangerText, fontSize: 11 }}>CPF completo indisponível.</Text> : null}
    </View>
  );
}
