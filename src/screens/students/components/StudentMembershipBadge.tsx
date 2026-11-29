import { View } from "react-native";
import type { Student } from "../../../core/models";
import { useAppTheme } from "../../../ui/app-theme";
import { OperationalText as Text } from "../../../ui/OperationalText";
import { getStudentMembershipStatusLabel } from "../application/student-operational-status";

export function StudentMembershipBadge({ status }: { status: Student["membershipStatus"] }) {
  const { colors } = useAppTheme();
  const inactive = status === "inactive";

  return (
    <View style={{
      alignSelf: "flex-start",
      borderRadius: 999,
      borderWidth: 1,
      borderColor: inactive ? colors.border : colors.successBg,
      paddingHorizontal: 8,
      paddingVertical: 3,
    }}>
      <Text style={{ color: inactive ? colors.muted : colors.successText, fontSize: 10, fontWeight: "800" }}>
        {getStudentMembershipStatusLabel(status)}
      </Text>
    </View>
  );
}
