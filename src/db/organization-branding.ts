import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../api/config";
import { assertSessionIdentity, getSessionIdentity, getValidAccessToken, SessionIdentityChangedError } from "../auth/session";
import { createProfileRequestId } from "../core/profile-request-id";
import { supabasePost } from "./client";
import { organizationScope } from "./organization-profile";

export type OrganizationImageKind = "avatar" | "cover";
type OrganizationImageFolder = OrganizationImageKind | "unit-cover";
export type OrganizationImage = { uri: string; mimeType?: string | null; width: number; height: number };
export type OrganizationBranding = {
  avatarUrl: string | null; coverUrl: string | null; hasAvatar: boolean; hasCover: boolean; revision: number;
};
type BrandingRow = { avatar_path: string | null; cover_path: string | null; revision: number };
type Scope = { identity: ReturnType<typeof getSessionIdentity>; assertCurrent: () => void };

const storage = SUPABASE_URL.replace(/\/$/, "") + "/storage/v1";
const bucket = "organization-branding";
const maxImageBytes = 2 * 1024 * 1024;
export const emptyOrganizationBranding: OrganizationBranding = {
  avatarUrl: null, coverUrl: null, hasAvatar: false, hasCover: false, revision: 0,
};

export function isOrganizationBrandingUnavailable(error: unknown) {
  return error instanceof Error && /\bPGRST202\b/.test(error.message);
}

async function storageHeaders(scope: Scope, contentType: string) {
  scope.assertCurrent();
  const token = await getValidAccessToken();
  scope.assertCurrent();
  return { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, "Content-Type": contentType };
}

async function signImage(path: string | null, organizationId: string, kind: OrganizationImageFolder, scope: Scope) {
  if (!path) return null;
  const [org, folder, file, extra] = path.split("/");
  const filePattern = kind === "unit-cover" ? /^[a-z\d_-]+\.jpg$/i : /^[a-z\d_-]+\.(jpe?g|png)$/i;
  if (org !== organizationId || folder !== kind || extra !== undefined ||
    !filePattern.test(file ?? "")) return null;

  const endpoint = `${storage}/object/sign/${bucket}/${path}`;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: await storageHeaders(scope, "application/json"),
      body: JSON.stringify({ expiresIn: 3600 }),
    });
    if (!response.ok) return null;
    const body = await response.json() as { signedURL?: string; signedUrl?: string };
    const value = body.signedURL ?? body.signedUrl;
    if (typeof value !== "string") return null;
    const url = new URL(value.startsWith("/object/") ? storage + value : value, endpoint);
    const expected = new URL(endpoint);
    return url.origin === expected.origin && url.pathname === expected.pathname && url.searchParams.has("token")
      ? url.href : null;
  } catch {
    return null;
  }
}

export function resolveOrganizationUnitCover(path: string, organizationId: string, scope: Scope) {
  return signImage(path, organizationId, "unit-cover", scope);
}

async function resolveBranding(row: BrandingRow | null, organizationId: string, scope: Scope): Promise<OrganizationBranding> {
  scope.assertCurrent();
  if (!row) return emptyOrganizationBranding;
  if (!Number.isInteger(row.revision) || row.revision < 0 ||
    (row.avatar_path !== null && typeof row.avatar_path !== "string") ||
    (row.cover_path !== null && typeof row.cover_path !== "string")) {
    throw new Error("Não foi possível confirmar as imagens da instituição.");
  }
  const [avatarUrl, coverUrl] = await Promise.all([
    signImage(row.avatar_path, organizationId, "avatar", scope),
    signImage(row.cover_path, organizationId, "cover", scope),
  ]);
  scope.assertCurrent();
  return { avatarUrl, coverUrl, hasAvatar: Boolean(row.avatar_path), hasCover: Boolean(row.cover_path), revision: row.revision };
}

export async function getOrganizationBranding(organizationId: string): Promise<OrganizationBranding> {
  const identity = getSessionIdentity();
  const assertCurrent = () => {
    if (!identity.userId) throw new SessionIdentityChangedError();
    assertSessionIdentity(identity);
  };
  assertCurrent();
  const row = await supabasePost<BrandingRow | null>("/rpc/get_organization_branding",
    { p_organization_id: organizationId }, undefined, identity, assertCurrent);
  return resolveBranding(row, organizationId, { identity, assertCurrent });
}

async function uploadImage(organizationId: string, kind: OrganizationImageFolder, image: OrganizationImage, scope: Scope) {
  const isPng = kind === "avatar" && image.mimeType === "image/png";
  const contentType = isPng ? "image/png" : "image/jpeg";
  const blob = await prepareImage(image, kind === "avatar" ? 512 : 1600, isPng);
  if (blob.size > maxImageBytes) throw new Error("Escolha uma imagem de até 2 MB.");
  if (!blob.size) throw new Error("Não foi possível processar a imagem.");

  const path = `${organizationId}/${kind}/${createProfileRequestId()}.${contentType === "image/png" ? "png" : "jpg"}`;
  const upload = await fetch(`${storage}/object/${bucket}/${path}`, {
    method: "POST",
    headers: await storageHeaders(scope, contentType),
    body: blob,
  });
  if (!upload.ok) throw new Error("Não foi possível enviar a imagem. Tente novamente.");
  return path;
}

export function uploadOrganizationUnitCover(organizationId: string, image: OrganizationImage, scope: Scope) {
  return uploadImage(organizationId, "unit-cover", image, scope);
}

async function prepareImage(image: OrganizationImage, maxEdge: number, png: boolean) {
  try {
    const { ImageManipulator, SaveFormat } = await import("expo-image-manipulator");
    const context = ImageManipulator.manipulate(image.uri);
    try {
      if (Math.max(image.width, image.height) > maxEdge) {
        context.resize(image.width >= image.height ? { width: maxEdge } : { height: maxEdge });
      }
      const rendered = await context.renderAsync();
      try {
        const result = await rendered.saveAsync({ format: png ? SaveFormat.PNG : SaveFormat.JPEG, compress: 0.84 });
        try {
          const response = await fetch(result.uri);
          if (!response.ok) throw new Error();
          return await response.blob();
        } finally {
          if (result.uri.startsWith("blob:")) URL.revokeObjectURL?.(result.uri);
        }
      } finally {
        rendered.release();
      }
    } finally {
      context.release();
    }
  } catch {
    throw new Error("Não foi possível processar a imagem. Tente uma foto JPG ou PNG.");
  }
}

export async function saveOrganizationBranding(organizationId: string, kind: OrganizationImageKind,
  image: OrganizationImage | null, revision: number): Promise<OrganizationBranding> {
  const scope = await organizationScope(organizationId);
  const path = image ? await uploadImage(organizationId, kind, image, scope) : null;
  scope.assertCurrent();
  const row = await supabasePost<BrandingRow>("/rpc/save_organization_branding", {
    p_organization_id: organizationId, p_kind: kind, p_path: path, p_expected_revision: revision,
  }, undefined, scope.identity, scope.assertCurrent);
  return resolveBranding(row, organizationId, scope);
}
