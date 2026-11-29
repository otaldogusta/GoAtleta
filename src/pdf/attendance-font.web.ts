import { Font } from "@react-pdf/renderer/lib/react-pdf.browser";

export const attendanceFontFamily = "Attendance Inter";

Font.register({
  family: attendanceFontFamily,
  fonts: [
    { src: "/scouting-live/fonts/Inter-Regular.ttf", fontWeight: 400 },
    { src: "/scouting-live/fonts/Inter-Bold.ttf", fontWeight: 700 },
  ],
});
