import * as ImagePicker from "expo-image-picker";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, View, useWindowDimensions } from "react-native";

import { getSessionIdentity, isSessionIdentityCurrent } from "../../../auth/session";
import { compactUiMetrics, spacing } from "../../../theme/tokens";
import { Button } from "../../../ui/Button";
import { ScrollView } from "../../../ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../../ui/OperationalText";
import { Pressable } from "../../../ui/Pressable";
import { useAppTheme } from "../../../ui/app-theme";
import type { AttendancePhotoStatus, EmbeddedAttendanceStatus } from "../../attendance/use-embedded-class-attendance";
import { ProfileImageSheet, ProfileImageSources } from "../../profiles/ProfileImageSheet";
import { combineAttendancePages, type AttendancePageRead, type AttendancePdfScanResult } from "../application/attendance-pdf-import";
import { AttendancePhotoError, type AttendancePhotoCode } from "../application/attendance-photo";
import { pickAttendancePdf } from "../application/pick-attendance-pdf";
import type { AttendancePhotoDay } from "../application/read-attendance-photo";
import AttendancePdfScan from "./AttendancePdfScan";

type Roster = readonly { id: string; name: string }[];
type ScannedSheet = { roster: Roster; dates: AttendancePhotoDay[]; pageIndices: number[]; pageCount: number };
type PdfJob = { data: string; onComplete: (result: AttendancePdfScanResult) => Promise<void> };
type Props = {
  className: string;
  currentDate: string;
  today: string;
  paused: ReadonlyMap<string, string>;
  attendanceLoading: boolean;
  photoReady: boolean;
  statusById: Readonly<Record<string, EmbeddedAttendanceStatus>>;
  onReadRoster: (code: AttendancePhotoCode) => Promise<Roster>;
  onOpenDate: (date: string) => boolean;
  onApply: (date: string, marks: readonly AttendancePhotoStatus[], isReviewCurrent: () => boolean) => Promise<number | null>;
  onClose: () => void;
};

const labelDate = (date: string) => date.split("-").reverse().join("/");

function reviewPhotoDay(day: AttendancePhotoDay, roster: Roster, statusById: Props["statusById"]) {
  const changes: AttendancePhotoStatus[] = [];
  const uncertain: string[] = [];
  const conflicts: string[] = [];
  let present = 0;
  let absent = 0;
  day.marks.forEach((mark, index) => {
    const student = roster[index];
    if (mark === "uncertain") uncertain.push(student.name);
    if (mark !== "C" && mark !== "F") return;
    const status = mark === "C" ? "presente" : "faltou";
    if (status === "presente") present++;
    else absent++;
    const current = statusById[student.id];
    if (!current) changes.push({ studentId: student.id, status });
    else if (current !== status) conflicts.push(student.name);
  });
  return { changes, uncertain, conflicts, present, absent };
}

export default function AttendancePhotoModal({
  className, currentDate, today, paused, attendanceLoading, photoReady, statusById,
  onReadRoster, onOpenDate, onApply, onClose,
}: Props) {
  const { colors } = useAppTheme();
  const { height } = useWindowDimensions();
  const [sheet, setSheet] = useState<ScannedSheet | null>(null);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState<"import" | "apply" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pdfJob, setPdfJob] = useState<PdfJob | null>(null);
  const sequence = useRef(0);
  const inProgress = useRef<"import" | "apply" | null>(null);
  const cancelPdf = useRef<(() => void) | null>(null);
  useEffect(() => () => {
    sequence.current++;
    cancelPdf.current?.();
  }, []);

  const pickSheet = async (source: "camera" | "library" | "pdf") => {
    if (inProgress.current) return;
    inProgress.current = "import";
    setBusy("import");
    setError(null);
    const token = ++sequence.current;
    const identity = getSessionIdentity();
    const isCurrent = () => token === sequence.current && isSessionIdentityCurrent(identity);
    let picked: ImagePicker.ImagePickerAsset | undefined;
    try {
      let pages: AttendancePageRead[];
      if (source === "pdf") {
        // On web, open the chooser during the user's click.
        const data = await pickAttendancePdf(isCurrent);
        if (!data || !isCurrent()) return;
        const result = await new Promise<AttendancePdfScanResult | null>(resolve => {
          const finish = (outcome: AttendancePdfScanResult | null) => {
            clearTimeout(timeout);
            resolve(outcome);
          };
          const timeout = setTimeout(() => finish({ error: "A leitura do PDF demorou demais. Tente um arquivo menor." }), 60_000);
          cancelPdf.current = () => finish(null);
          setPdfJob({ data, onComplete: async outcome => { finish(outcome); } });
        });
        if (!result || !isCurrent()) return;
        setPdfJob(null);
        if ("error" in result) throw new AttendancePhotoError(result.error);
        pages = result.pages;
      } else {
        if (source === "camera" && Platform.OS !== "web" && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
          throw new AttendancePhotoError("Permita o acesso à câmera ou escolha a foto na galeria.");
        }
        if (!isCurrent()) return;
        const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: false, quality: 1 };
        const result = source === "camera"
          ? await ImagePicker.launchCameraAsync({ ...options, cameraType: ImagePicker.CameraType.back })
          : await ImagePicker.launchImageLibraryAsync(options);
        picked = result.assets?.[0];
        if (!isCurrent() || !picked) return;
        const [{ loadAttendancePhotoPixels }, { readAttendancePhoto }] = await Promise.all([
          import("../application/attendance-photo-pixels"), import("../application/read-attendance-photo"),
        ]);
        const pixels = await loadAttendancePhotoPixels(picked);
        if (!isCurrent()) return;
        pages = [readAttendancePhoto(pixels)];
      }
      const read = combineAttendancePages(pages);
      const roster = await onReadRoster(read.code);
      if (!isCurrent()) return;
      setSelected("");
      setSheet({
        roster: read.rosterIndices.map(index => roster[index]),
        dates: read.dates,
        pageIndices: read.pageIndices,
        pageCount: read.pageCount,
      });
    } catch (cause) {
      const message = source === "pdf" ? "Não foi possível abrir o PDF selecionado." :
        "Não foi possível ler a foto. Tente uma foto nítida da folha inteira.";
      if (isCurrent()) setError(cause instanceof AttendancePhotoError ? cause.message : message);
    } finally {
      if (Platform.OS === "web" && picked?.uri.startsWith("blob:")) URL.revokeObjectURL(picked.uri);
      inProgress.current = null;
      cancelPdf.current = null;
      if (isCurrent()) {
        setPdfJob(null);
        setBusy(null);
      }
    }
  };

  const day = sheet?.dates.find(item => item.date === selected);
  const ready = selected === currentDate && photoReady && !paused.has(selected);
  const review = day && sheet ? reviewPhotoDay(day, sheet.roster, ready ? statusById : {}) : null;
  const reviewCurrent = useRef({ ready, selected });
  useLayoutEffect(() => { reviewCurrent.current = { ready, selected }; }, [ready, selected]);

  const apply = async () => {
    if (!selected || !review?.changes.length || !ready || inProgress.current) return;
    inProgress.current = "apply";
    setBusy("apply");
    setError(null);
    const token = ++sequence.current;
    const identity = getSessionIdentity();
    const isMounted = () => token === sequence.current && isSessionIdentityCurrent(identity);
    try {
      const result = await onApply(selected, review.changes, () => isMounted() &&
        reviewCurrent.current.ready && reviewCurrent.current.selected === selected);
      if (!isMounted()) return;
      if (result === null) setError("Confira a data e o estado da chamada antes de preencher.");
      else onClose();
    } catch {
      if (isMounted()) setError("Não foi possível preencher a chamada. Confira a conexão e tente novamente.");
    } finally {
      inProgress.current = null;
      if (isMounted()) setBusy(null);
    }
  };

  return (
    <ProfileImageSheet title="Importar chamada" closeLabel="Fechar importação" visible
      onClose={() => { if (inProgress.current !== "apply") onClose(); }} busy={busy === "apply"}>
      {pdfJob ? (
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={{ position: "absolute", top: 0, left: 0, width: 1, height: 1, opacity: 0 }}>
          <AttendancePdfScan data={pdfJob.data} onComplete={pdfJob.onComplete}
            dom={{ useExpoDOMWebView: false, scrollEnabled: false, onError: () => {
              void pdfJob.onComplete({ error: "Não foi possível iniciar a leitura do PDF." });
            } }} />
        </View>
      ) : null}
      <ScrollView style={{ flexGrow: 0, maxHeight: height * 0.65 }} contentContainerStyle={{ gap: spacing.sm, paddingTop: spacing.sm }}
        keyboardShouldPersistTaps="handled" nestedScrollEnabled>
        {!sheet ? (
          <>
            <Text style={{ color: colors.muted }}>Use a folha de Exportar chamada → PDF com QR. Escolha o arquivo PDF ou fotografe a folha inteira.</Text>
            <ProfileImageSources disabled={Boolean(busy)} onSelect={source => void pickSheet(source)}
              extraSource={{ label: "Arquivo PDF", icon: "document", onPress: () => void pickSheet("pdf") }} />
          </>
        ) : (
          <>
            <Text style={{ color: colors.text, fontWeight: "700" }}>{className}</Text>
            {sheet.pageCount > 1 ? <Text style={{ color: colors.muted }}>
              {sheet.pageIndices.length === 1 ? `Página ${sheet.pageIndices[0] + 1} de ${sheet.pageCount}` :
                `${sheet.pageIndices.length} páginas lidas`}
            </Text> : null}
            <Text style={{ color: colors.muted }}>Escolha a data anotada na folha.</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }} accessibilityRole="radiogroup" accessibilityLabel="Datas impressas na folha">
              {sheet.dates.map(({ date }) => {
                const checked = date === selected;
                const disabled = Boolean(busy || date > today || paused.has(date));
                return (
                  <Pressable key={date} accessibilityRole="radio" accessibilityLabel={labelDate(date)}
                    aria-checked={checked} accessibilityState={{ checked, disabled }} disabled={disabled}
                    onPress={() => {
                      if (!onOpenDate(date)) {
                        setError("Salve ou descarte as alterações da chamada aberta antes de mudar a data.");
                        return;
                      }
                      setError(null);
                      setSelected(date);
                    }}
                    style={{
                      minHeight: compactUiMetrics.touchTarget, justifyContent: "center", borderWidth: 1,
                      paddingHorizontal: spacing.sm, borderRadius: 8, opacity: disabled ? 0.55 : 1,
                      backgroundColor: checked ? colors.primaryBg : colors.secondaryBg,
                      borderColor: checked ? colors.primaryBg : colors.border,
                    }}>
                    <Text style={{ color: checked ? colors.primaryText : colors.text, fontWeight: "700" }}>{labelDate(date)}</Text>
                  </Pressable>
                );
              })}
            </View>
            {!sheet.dates.some(({ date }) => date <= today && !paused.has(date)) ? (
              <Text style={{ color: colors.muted }}>A folha não tem datas disponíveis para chamada.</Text>
            ) : null}
            {review && day ? (
              <>
                <Text style={{ color: colors.text, fontWeight: "700" }} accessibilityLiveRegion="polite">
                  {review.present} {review.present === 1 ? "presença" : "presenças"} · {review.absent} {review.absent === 1 ? "falta" : "faltas"}
                </Text>
                {review.uncertain.length ? <Text style={{ color: colors.warningText }}>Confira na folha as marcações de {review.uncertain.join(", ")}.</Text> : null}
                {day.freeRows.length ? <Text style={{ color: colors.warningText }}>
                  {day.freeRows.length === 1 ? `Confira a linha experimental ${day.freeRows[0]}.` :
                    `Confira as linhas experimentais ${day.freeRows.join(", ")}.`}
                </Text> : null}
                {review.conflicts.length ? <Text style={{ color: colors.warningText }}>Marcações mantidas na chamada para {review.conflicts.join(", ")}. Confira na folha.</Text> : null}
                {ready ? (
                  <Text style={{ color: colors.muted }}>
                    {review.changes.length ? "Confira o preenchimento na chamada e toque em Salvar chamada." : "Nenhuma marcação nova para preencher nesta data."}
                  </Text>
                ) : (
                  <Text style={{ color: colors.muted }} accessibilityLiveRegion="polite">
                    {attendanceLoading || selected !== currentDate ? "Carregando a chamada da data selecionada…" : "A chamada precisa estar carregada e online para preencher."}
                  </Text>
                )}
                <Button label="Preencher chamada" onPress={() => void apply()} disabled={!ready || !review.changes.length}
                  loading={busy === "apply"} loadingLabel="Preenchendo…" />
              </>
            ) : null}
            <Button variant="outline" label="Importar outra folha" disabled={Boolean(busy)} onPress={() => { setSelected(""); setSheet(null); setError(null); }} />
          </>
        )}
        {busy === "import" ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
            <ActivityIndicator color={colors.muted} />
            <Text accessibilityLiveRegion="polite" style={{ color: colors.muted }}>Lendo a folha…</Text>
          </View>
        ) : null}
        {error ? <Text accessibilityRole="alert" style={{ color: colors.dangerText }}>{error}</Text> : null}
      </ScrollView>
    </ProfileImageSheet>
  );
}
