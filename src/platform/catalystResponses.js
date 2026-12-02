import { normalizeOrganisationRole } from "./accessControl.js";
import { PlatformError, PLATFORM_ERROR_CODES } from "./errors.js";

export function assertCatalystResponse(response, code, message) {
  if (!response || typeof response !== "object" || Array.isArray(response)) {
    throw new PlatformError(code, message);
  }
  const status = Number(response.status);
  if (Number.isFinite(status) && status >= 400) {
    const errorCode = status === 401 ? PLATFORM_ERROR_CODES.UNAUTHENTICATED
      : status === 403 ? PLATFORM_ERROR_CODES.FORBIDDEN
        : status === 404 ? PLATFORM_ERROR_CODES.NOT_FOUND
          : status === 409 ? PLATFORM_ERROR_CODES.CONFLICT : code;
    throw new PlatformError(errorCode, message, { details: { status } });
  }
  if (response.success === false) throw new PlatformError(code, message);
  return response;
}

export function catalystRows(response, message) {
  assertCatalystResponse(response, PLATFORM_ERROR_CODES.INTERNAL_ERROR, message);
  if (!Array.isArray(response.content)) {
    throw new PlatformError(PLATFORM_ERROR_CODES.INTERNAL_ERROR, message);
  }
  return response.content;
}

export function catalystRow(response, message, expectedId = null) {
  assertCatalystResponse(response, PLATFORM_ERROR_CODES.INTERNAL_ERROR, message);
  const content = Array.isArray(response.content) ? response.content[0] : response.content || response;
  if (!content || typeof content !== "object" || Array.isArray(content) || !content.ROWID
    || (expectedId != null && String(content.ROWID) !== String(expectedId))) {
    throw new PlatformError(PLATFORM_ERROR_CODES.INTERNAL_ERROR, message);
  }
  return content;
}

export async function readCatalystPages(table, message) {
  const rows = [];
  const seenTokens = new Set();
  let nextToken;
  do {
    const response = await table.getPagedRows({ next_token: nextToken, max_rows: 200 });
    rows.push(...catalystRows(response, message));
    if (response.more_records != null && typeof response.more_records !== "boolean") {
      throw new PlatformError(PLATFORM_ERROR_CODES.INTERNAL_ERROR, message);
    }
    if (!response.more_records) break;
    nextToken = response.next_token;
    if (typeof nextToken !== "string" || !nextToken.trim() || seenTokens.has(nextToken)) {
      throw new PlatformError(PLATFORM_ERROR_CODES.INTERNAL_ERROR, message);
    }
    seenTokens.add(nextToken);
  } while (true);
  return rows;
}

function identityId(value) {
  if (typeof value === "number") return Number.isSafeInteger(value) && value > 0 ? String(value) : null;
  return typeof value === "string" && /^[1-9]\d{0,254}$/.test(value) ? value : null;
}

// The deployment's Catalyst org. Catalyst's isUserAuthenticated() returns the
// signed-in user's details (user_id, zuid, is_confirmed, role_details, email_id)
// but does NOT include an org_id OR a `status` field — those appear only in the
// project-users admin listing, not in the user session. Requiring either one
// rejected every genuinely signed-in user and bounced them straight back to the
// sign-in screen (an infinite login loop). org_id is derived with a fallback to
// this deployment's org; see catalystIdentity for how status/confirmation are
// handled. The identity fields the response does carry (user_id, zuid) are
// enforced.
const DEFAULT_ORG_ID = "941921258";

export function catalystIdentity(response) {
  assertCatalystResponse(response, PLATFORM_ERROR_CODES.UNAUTHENTICATED, "Your Catalyst session could not be confirmed. Sign in again.");
  const user = response.content || response;
  const userId = identityId(user.user_id || user.userId);
  const zuid = identityId(user.zuid);
  // isUserAuthenticated() carries no `status` field (only the admin user listing
  // does), and carries is_confirmed instead. Treat a resolved identity
  // (user_id + zuid) as authenticated; reject an explicitly unconfirmed user; and
  // reject an explicit non-ACTIVE status ONLY when one is present (admin-listing
  // shape), tolerating its absence (the real session shape). Requiring
  // status === "ACTIVE" here caused the sign-in loop for real users.
  const unconfirmed = user.is_confirmed === false;
  const inactiveStatus = user.status != null && user.status !== "ACTIVE";
  if (!userId || !zuid || unconfirmed || inactiveStatus) {
    throw new PlatformError(PLATFORM_ERROR_CODES.UNAUTHENTICATED, "Your Catalyst session could not be confirmed. Sign in again.");
  }
  const orgId = identityId(user.org_id || user.orgId || user.zgid) || DEFAULT_ORG_ID;
  const roleName = user.role_details?.role_name || user.role_name || user.role;
  const roleKey = typeof roleName === "string" ? roleName.trim().toLowerCase() : "";
  const role = roleKey === "app administrator" ? "manager"
    : roleKey === "app user" ? "engineer" : normalizeOrganisationRole(roleKey);
  const emailValue = user.email_id || user.email;
  const email = typeof emailValue === "string" ? emailValue : null;
  const displayName = [user.first_name, user.last_name].filter((value) => typeof value === "string" && value.trim()).join(" ")
    || email || "Voltflow user";
  return { userId, orgId, zuid: zuid || userId, role, displayName, email };
}
