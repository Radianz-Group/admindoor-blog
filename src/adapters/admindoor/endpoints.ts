/** Admindoor's public API origin. */
export const ADMINDOOR_ORIGIN = "https://app.admindoor.com";

/** Blog content endpoint for a project: `{origin}/api/v1/{projectId}/content/blog`. */
export function getAdmindoorBlogApiUrl(projectId: string): string {
  const id = projectId.trim();
  if (!id) {
    throw new Error("[admindoor-blog] The Admindoor project ID is empty.");
  }
  return `${ADMINDOOR_ORIGIN}/api/v1/${encodeURIComponent(id)}/content/blog`;
}
