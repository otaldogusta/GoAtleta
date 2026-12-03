"use dom";

import type { DOMProps } from "expo/dom";
import { useEffect, useEffectEvent } from "react";

import type { AttendancePdfScanResult } from "../application/attendance-pdf-import";
import { AttendancePhotoError } from "../application/attendance-photo";

export default function AttendancePdfScan({ data, onComplete }: {
  data: string;
  onComplete: (result: AttendancePdfScanResult) => Promise<void>;
  dom: DOMProps;
}) {
  const sendResult = useEffectEvent(onComplete);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      let result: AttendancePdfScanResult;
      try {
        const { readAttendancePdf } = await import("../application/read-attendance-pdf");
        if (signal.aborted) return;
        const bytes = Uint8Array.from(atob(data), byte => byte.charCodeAt(0));
        result = { pages: await readAttendancePdf(bytes, signal) };
      } catch (cause) {
        result = { error: cause instanceof AttendancePhotoError ? cause.message : "Não foi possível ler este PDF. Tente exportar a folha novamente." };
      }
      if (!signal.aborted) await sendResult(result);
    })();
    return () => controller.abort();
  }, [data]);

  return null;
}
