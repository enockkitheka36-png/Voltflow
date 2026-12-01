import { normalizeOrganisationRole } from "./accessControl.js";

const profiles = Object.freeze({
  manager: { kind: "internal", title: "Team workspace", description: "Coordinate projects, engineering, commercial work and delivery." },
  engineer: { kind: "internal", title: "Engineering & design", description: "Plan, design, check and prepare one consistent project version." },
  sales: { kind: "internal", title: "Commercial workspace", description: "Prepare project proposals and coordinate client handovers." },
  technician: { kind: "field", title: "Field workspace", description: "Assigned site work, installation tasks and evidence capture." },
  client: { kind: "client", title: "Client workspace", description: "Review the issued project packages explicitly shared with your account." },
  bank: { kind: "financier", title: "Financier workspace", description: "Review invited funding packages, their assumptions and issued design basis." },
});

export const PRESENTATION_PREVIEWS = Object.freeze([
  { mode: "engineer", label: "⚙ Engineer & design" },
  { mode: "client", label: "👤 Client preview" },
  { mode: "technician", label: "🔧 Field preview" },
  { mode: "bank", label: "🏦 Finance preview" },
]);

export function getWorkspaceProfile(role) {
  const normalized = normalizeOrganisationRole(role);
  return normalized ? { ...profiles[normalized], role: normalized } : null;
}

export function getWorkspaceRoute(role) {
  return getWorkspaceProfile(role)?.kind || "blocked";
}

export function getProjectSharingSupport(repository) {
  try {
    const support = repository?.sharingSupport;
    return support?.available === true
      ? { available: true, message: "Only issued versions shared by the project team are listed. Access is checked by the server." }
      : { available: false, message: typeof support?.message === "string" ? support.message.slice(0, 400) : "External project sharing is not enabled in this workspace." };
  } catch {
    return { available: false, message: "Project-sharing availability could not be confirmed." };
  }
}

export function getSharedWorkspaceState({ role, support, loading = false, error = null, versions = [] } = {}) {
  if (!["client", "financier"].includes(getWorkspaceRoute(role))) return "blocked";
  if (support?.available !== true) return "unavailable";
  if (loading) return "loading";
  if (error || !Array.isArray(versions)) return "error";
  return versions.length ? "ready" : "empty";
}
