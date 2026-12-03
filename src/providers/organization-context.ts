import { createContext, useContext } from "react";

import type { OrganizationProfile } from "../db/organization-profile";
import type { OrganizationUnitProfile, OrganizationUnitProfileFields, OrganizationUnitProfileSaveOptions } from "../db/organization-unit-profile";
import type { MemberPermissionKey } from "../api/members";
import type { DevProfilePreview } from "../dev/profile-preview";

export type Organization = {
  id: string;
  name: string;
  role_level: number;
  created_at: string;
  timezone?: string | null;
};

export type OrganizationContextValue = {
  organizations: Organization[];
  activeOrganizationId: string | null;
  activeOrganization: Organization | null;
  attendanceRecoveryMembership?: "unavailable" | "authorized" | "denied";
  attendancePermissionDenied?: boolean;
  isLoading: boolean;
  setActiveOrganizationId: (orgId: string | null, isStillRequested?: () => boolean) => Promise<void>;
  fetchOrganizations: () => Promise<void>;
  createOrganization: (name: string) => Promise<string>;
  canRenameActiveOrganization: boolean;
  updateOrganizationProfile: (organizationId: string, profile: OrganizationProfile, expected: OrganizationProfile) => Promise<OrganizationProfile>;
  updateOrganizationUnitProfile: (organizationId: string, unitName: string, profile: OrganizationUnitProfileFields,
    expectedRevision: number | null, options: OrganizationUnitProfileSaveOptions & { organizationName: string }) => Promise<OrganizationUnitProfile>;
  renameOrganization: (organizationId: string, name: string) => Promise<string>;
  devProfilePreview: DevProfilePreview;
  setDevProfilePreview: (preview: DevProfilePreview) => Promise<void>;
  memberPermissions: Partial<Record<MemberPermissionKey, boolean>>;
  permissionsLoading: boolean;
  refreshMemberPermissions: () => Promise<void>;
};

export const OrganizationContext = createContext<OrganizationContextValue | null>(null);

export function useOrganization() {
  const context = useContext(OrganizationContext);
  if (!context) {
    throw new Error("useOrganization must be used within OrganizationProvider");
  }
  return context;
}

export function useOptionalOrganization() {
  return useContext(OrganizationContext);
}
