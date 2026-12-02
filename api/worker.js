// Standalone portfolio example. This Worker has no production bindings or data.
export const TEAM_RETENTION_DAYS = 7;
const DAY_MS = 86_400_000;

export function retentionCutoff(now = Date.now()) {
  return new Date(now - TEAM_RETENTION_DAYS * DAY_MS).toISOString();
}

export function isExpired(lastActiveAt, now = Date.now()) {
  const date = Date.parse(lastActiveAt);
  return Number.isFinite(date) && date < Date.parse(retentionCutoff(now));
}

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname !== "/retention-policy") {
      return Response.json({ error: "Not found" }, { status: 404 });
    }
    if (request.method !== "GET") {
      return Response.json({ error: "Method not allowed" }, {
        status: 405,
        headers: { Allow: "GET" },
      });
    }
    return Response.json({ retentionDays: TEAM_RETENTION_DAYS, example: true });
  },
};
