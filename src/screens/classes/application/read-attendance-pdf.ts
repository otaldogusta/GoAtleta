import { AnnotationMode, getDocument, PasswordException, VerbosityLevel } from "pdfjs-dist/legacy/build/pdf.mjs";
// PDF.js registers its local worker handler in the browser or the app's DOM WebView.
import "pdfjs-dist/legacy/build/pdf.worker.min.mjs";

import { attendancePdfMaxBytes, type AttendancePageRead } from "./attendance-pdf-import";
import { AttendancePhotoError, attendancePhotoMaxDimension } from "./attendance-photo";
import { readAttendancePhoto } from "./read-attendance-photo";

const maxPages = 32;
const maxImagePixels = attendancePhotoMaxDimension ** 2;

function checkCancellation(signal: AbortSignal | undefined) {
  if (signal?.aborted) throw new DOMException("Importação cancelada.", "AbortError");
}

export async function readAttendancePdf(data: Uint8Array, signal?: AbortSignal): Promise<AttendancePageRead[]> {
  checkCancellation(signal);
  if (data.byteLength === 0) throw new AttendancePhotoError("O PDF está vazio.");
  if (data.byteLength > attendancePdfMaxBytes) throw new AttendancePhotoError("Escolha um PDF de até 20 MB.");

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  if (!context) throw new AttendancePhotoError("Não foi possível preparar a leitura do PDF neste dispositivo.");

  // The application only rasterizes page appearances. PDF viewer and scripting APIs are unused.
  const loadingTask = getDocument({
    data,
    enableXfa: false,
    disableWorkerRendering: true,
    useWorkerFetch: false,
    useWasm: false,
    maxImageSize: maxImagePixels,
    canvasMaxAreaInBytes: maxImagePixels * 4,
    stopAtErrors: true,
    verbosity: VerbosityLevel.ERRORS,
  });
  let destruction: Promise<void> | undefined;
  const destroy = () => destruction ??= loadingTask.destroy().catch(() => {});
  signal?.addEventListener("abort", destroy, { once: true });
  let pageNumber = 0;

  try {
    const pdf = await loadingTask.promise;
    checkCancellation(signal);
    if (pdf.numPages < 1 || pdf.numPages > maxPages) {
      throw new AttendancePhotoError(`Escolha um PDF com até ${maxPages} páginas.`);
    }

    const pages: AttendancePageRead[] = [];
    for (pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      try {
        checkCancellation(signal);
        const size = page.getViewport({ scale: 1 });
        const scale = attendancePhotoMaxDimension / Math.max(size.width, size.height);
        const viewport = page.getViewport({ scale });
        const width = Math.floor(viewport.width);
        const height = Math.floor(viewport.height);
        if (!Number.isFinite(width) || !Number.isFinite(height) || Math.min(width, height) < 384) {
          throw new AttendancePhotoError(`A página ${pageNumber} tem um tamanho incompatível com a folha de chamada.`);
        }

        canvas.width = width;
        canvas.height = height;
        await page.render({ canvas, canvasContext: context, viewport, annotationMode: AnnotationMode.ENABLE }).promise;
        checkCancellation(signal);
        const pixels = context.getImageData(0, 0, width, height).data;
        try {
          pages.push(readAttendancePhoto({ width, height, data: pixels }));
        } catch (error) {
          if (!(error instanceof AttendancePhotoError)) throw error;
          throw new AttendancePhotoError(`Não foi possível ler a folha na página ${pageNumber}. Gere o arquivo em Exportar chamada → PDF com QR.`);
        }
      } finally {
        page.cleanup();
      }
    }
    return pages;
  } catch (error) {
    checkCancellation(signal);
    if (error instanceof AttendancePhotoError) throw error;
    if (error instanceof PasswordException) {
      throw new AttendancePhotoError("O PDF está protegido por senha. Escolha uma cópia sem senha.");
    }
    throw new AttendancePhotoError(pageNumber
      ? `Não foi possível ler a página ${pageNumber} do PDF. Gere uma nova folha em Exportar chamada → PDF com QR.`
      : "Não foi possível abrir o PDF. Escolha um arquivo válido do Go Atleta.");
  } finally {
    signal?.removeEventListener("abort", destroy);
    canvas.width = 0;
    canvas.height = 0;
    await destroy();
  }
}
