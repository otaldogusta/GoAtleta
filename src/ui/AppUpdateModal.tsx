import * as Updates from "expo-updates";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState, View } from "react-native";

import { Button } from "./Button";
import { ModalSheet } from "./ModalSheet";
import { OperationalText as Text } from "./OperationalText";
import { useAppTheme } from "./app-theme";
import { useModalCardStyle } from "./use-modal-card-style";

function subscribeToAppState(listener: () => void) {
  const subscription = AppState.addEventListener("change", listener);
  return () => subscription.remove();
}

const isForeground = () => AppState.currentState === "active";

export function AppUpdateModal({ canPrompt }: { canPrompt: boolean }) {
  const { isUpdatePending } = Updates.useUpdates();
  const { colors } = useAppTheme();
  const cardStyle = useModalCardStyle({ maxWidth: 440, padding: 20, gap: 12 });
  const foreground = useSyncExternalStore(subscribeToAppState, isForeground);
  const [dismissed, setDismissed] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [failed, setFailed] = useState(false);
  const restartInProgress = useRef(false);

  const visible = canPrompt && foreground && isUpdatePending && !dismissed;
  const visibleRef = useRef(false);
  useLayoutEffect(() => {
    visibleRef.current = visible;
    return () => { visibleRef.current = false; };
  }, [visible]);
  const dismiss = () => {
    if (!restartInProgress.current) setDismissed(true);
  };
  const restart = async () => {
    if (!visibleRef.current || !isForeground() || restartInProgress.current) return;
    restartInProgress.current = true;
    setRestarting(true);
    setFailed(false);
    try {
      await Updates.reloadAsync();
    } catch {
      restartInProgress.current = false;
      setRestarting(false);
      setFailed(true);
    }
  };

  return (
    <ModalSheet visible={visible} position="center" cardStyle={cardStyle}
      dialogLabel="Atualização pronta" onClose={dismiss}>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 17, fontWeight: "900" }}>
        Atualização pronta
      </Text>
      <Text style={{ color: colors.muted }}>
        A nova versão já foi baixada. Reinicie o Go Atleta para aplicar.
      </Text>
      {failed ? (
        <Text accessibilityRole="alert" style={{ color: colors.muted }}>
          Não foi possível reiniciar. Tente de novo ou aplique na próxima abertura.
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 8 }}>
        <Button label="Agora não" variant="outline" disabled={restarting} onPress={dismiss} />
        <Button label="Reiniciar agora" loading={restarting} loadingLabel="Reiniciando…" onPress={() => void restart()} />
      </View>
    </ModalSheet>
  );
}
