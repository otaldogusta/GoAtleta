import { useEffect, useState, type ReactNode } from "react";
import { AppState, Platform, View } from "react-native";
import { ScrollView } from "../ui/KeyboardAwareFields";
import type { PendingWriteOrigin } from "../db/pending-write-identity";

import { getCachedAttendanceEditor } from "../db/students";
import { useEmbeddedClassAttendance } from "../screens/attendance/use-embedded-class-attendance";
import { ClassAttendanceWorkspacePanel } from "../screens/classes/components/ClassAttendanceWorkspacePanel";
import { spacing } from "../theme/tokens";
import { OperationalText as Text } from "../ui/OperationalText";
import { useAppTheme } from "../ui/app-theme";
import { useResponsiveLayout } from "../ui/use-responsive-layout";

type Snapshot = NonNullable<Awaited<ReturnType<typeof getCachedAttendanceEditor>>>;
const unavailable = () => undefined;

function LocalAttendance({ classId, snapshot, expiresAt }: { classId: string; snapshot: Snapshot; expiresAt: number }) {
  const { colors } = useAppTheme();
  const { isMobile, density } = useResponsiveLayout();
  const dateLabel = snapshot.date.split("-").reverse().join("/");
  const attendance = useEmbeddedClassAttendance({ classId, date: snapshot.date, enabled: true, localSnapshot: snapshot, localExpiresAt: expiresAt });

  useEffect(() => {
    if (!attendance.hasChanges || attendance.isDraftDurable || Platform.OS !== "web" ||
      typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    const preventLoss = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [attendance.hasChanges, attendance.isDraftDurable]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} keyboardShouldPersistTaps="handled">
      <View style={{ width: "100%", maxWidth: 860, alignSelf: "center", padding: spacing.md, gap: spacing.md }}>
        <View style={{ gap: spacing.xs }}>
          <Text accessibilityRole="header" style={{ color: colors.text, fontSize: density.pageTitleFontSize, fontWeight: "700" }}>Chamada</Text>
          <Text style={{ color: colors.muted }}>{dateLabel} · Sem conexão</Text>
        </View>
        <ClassAttendanceWorkspacePanel
          {...attendance}
          colors={colors}
          compact={isMobile}
          mobile={isMobile}
          dense={false}
          dateLabel={dateLabel}
          localDraftOnly
          allowLocalDetails={Platform.OS === "android"}
          draftStatus="Rascunho salvo neste dispositivo. Sincroniza ao reconectar."
          draftStatusVisible={attendance.hasChanges && attendance.isDraftDurable}
          onPrevious={unavailable}
          onNext={unavailable}
          onOpenCalendar={unavailable}
          onOpenReport={unavailable}
          onSetStatus={(studentId, status) => {
            if (Date.now() < expiresAt * 1000) attendance.setStudentStatus(studentId, status);
          }}
          onSetDetails={(studentId, details) => {
            if (Platform.OS === "android" && Date.now() < expiresAt * 1000) attendance.setStudentDetails(studentId, details);
          }}
          onSave={unavailable}
        />
      </View>
    </ScrollView>
  );
}

export default function OfflineAttendanceEditor({ classId, date, expiresAt, expectedOrigin, fallback }: {
  classId: string;
  date?: string;
  expiresAt: number;
  expectedOrigin?: PendingWriteOrigin;
  fallback: ReactNode;
}) {
  const [loaded, setLoaded] = useState<{ classId: string; date?: string; expiresAt: number; snapshot: Snapshot } | null>(null);

  useEffect(() => {
    let active = true;
    const remainingMs = expiresAt * 1000 - Date.now();
    if (!Number.isFinite(remainingMs) || remainingMs <= 0) return;

    const expire = () => {
      active = false;
      setLoaded(null);
    };
    const checkExpiry = () => {
      if (Date.now() >= expiresAt * 1000) expire();
    };
    const expiry = setTimeout(expire, remainingMs);
    // Suspended tabs can resume before their timers run.
    const web = Platform.OS === "web" && typeof document !== "undefined" && typeof window !== "undefined";
    if (web) {
      document.addEventListener("visibilitychange", checkExpiry);
      window.addEventListener("pageshow", checkExpiry);
    }
    const foreground = web ? undefined : AppState.addEventListener("change", checkExpiry);
    void getCachedAttendanceEditor(classId, date).then((cached) => {
      if (active && cached && Date.now() < expiresAt * 1000 && (!expectedOrigin ||
        (cached.origin.userId === expectedOrigin.userId && cached.origin.organizationId === expectedOrigin.organizationId))) {
        setLoaded({ classId, date, expiresAt, snapshot: cached });
      }
    }).catch(() => undefined);

    return () => {
      active = false;
      clearTimeout(expiry);
      if (web) {
        document.removeEventListener("visibilitychange", checkExpiry);
        window.removeEventListener("pageshow", checkExpiry);
      }
      foreground?.remove();
    };
  }, [classId, date, expiresAt, expectedOrigin]);

  if (!loaded || loaded.classId !== classId || loaded.date !== date || loaded.expiresAt !== expiresAt ||
    (expectedOrigin && (loaded.snapshot.origin.userId !== expectedOrigin.userId ||
      loaded.snapshot.origin.organizationId !== expectedOrigin.organizationId))) {
    return <>{fallback}</>;
  }
  return <LocalAttendance classId={classId} snapshot={loaded.snapshot} expiresAt={expiresAt} />;
}
