import type { ReactNode } from "react";
import { Platform, View } from "react-native";
import { ScrollView } from "../../ui/KeyboardAwareFields";
import { OperationalText as Text } from "../../ui/OperationalText";
import { SafeAreaView } from "react-native-safe-area-context";

import { ResponsivePage } from "../../components/ui/ResponsivePage";
import { compactUiMetrics as metrics, radius } from "../../theme/tokens";
import { AppRefreshControl } from "../../ui/AppRefreshControl";
import { Pressable } from "../../ui/Pressable";
import { useAppTheme } from "../../ui/app-theme";
import { GoAtletaIcon } from "../../ui/icon-registry";
import { useNativeSidebarController } from "../../ui/native-sidebar-controller";
import type { ResponsivePageVariant } from "../../ui/responsive-layout";
import { useResponsiveLayout } from "../../ui/use-responsive-layout";

export function FamilyScreenShell({
  title,
  variant = "dashboard",
  subtitle,
  headerContext,
  headerAction,
  children,
  refreshing = false,
  onRefresh,
}: {
  title: string;
  variant?: ResponsivePageVariant;
  subtitle?: string;
  headerContext?: ReactNode;
  headerAction?: ReactNode;
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void | Promise<void>;
}) {
  const { colors } = useAppTheme();
  const layout = useResponsiveLayout(variant);
  const { openMobileSidebar } = useNativeSidebarController();
  const showNativeMenu = Platform.OS !== "web" && !layout.usesWorkspaceShell;
  const compactHeader = Boolean(headerContext) && !layout.usesWorkspaceShell;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingTop: variant === "content" ? layout.gutter : metrics.gap,
          paddingBottom: layout.usesWorkspaceShell ? layout.density.pageGap : metrics.navigation.height + layout.density.pageGap,
        }}
        refreshControl={
          <AppRefreshControl
            enabled={Boolean(onRefresh)}
            refreshing={Boolean(onRefresh) && refreshing}
            onRefresh={() => {
              void onRefresh?.();
            }}
            tintColor={colors.text}
            colors={[colors.primaryBg]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <ResponsivePage
          variant={variant}
          gap={layout.density.pageGap}
        >
          <View
            style={{
              minHeight: 44,
              flexDirection: "row",
              alignItems: "center",
              gap: metrics.gap,
            }}
          >
            {showNativeMenu ? (
              <Pressable
                accessibilityLabel="Abrir menu principal"
                onPress={openMobileSidebar}
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: radius.full,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <GoAtletaIcon name="align" size={metrics.iconSize} color={colors.text} />
              </Pressable>
            ) : null}
            <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: metrics.gap }}>
              <View style={{ minWidth: 0, maxWidth: compactHeader ? "57%" : undefined, flexShrink: compactHeader ? 0 : 1, gap: 2 }}>
                <Text
                  numberOfLines={2}
                  style={{
                    color: colors.text,
                    fontSize: compactHeader ? metrics.titleFontSize : layout.density.pageTitleFontSize,
                    lineHeight: compactHeader ? metrics.titleLineHeight : layout.density.pageTitleLineHeight,
                    fontWeight: "800",
                  }}
                >
                  {title}
                </Text>
                {subtitle ? (
                  <Text numberOfLines={2} style={{ color: colors.muted, fontSize: metrics.metadataFontSize }}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>
              {headerContext ? <View style={{ minWidth: 0, flexShrink: 1, maxWidth: "50%" }}>{headerContext}</View> : null}
            </View>
            {headerAction}
          </View>
          {children}
        </ResponsivePage>
      </ScrollView>
    </SafeAreaView>
  );
}
