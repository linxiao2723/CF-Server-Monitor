// Read-only D1 access through a replica session when available.
//
// D1 read replication serves reads from a replica near the Worker isolate
// instead of always crossing to the primary region, which is often the
// dominant cost of /api/config-adjacent reads and dashboard queries.
// 'first-unconstrained' allows the first query to hit any replica; the
// session then stays consistent for subsequent reads in the request.
// Metrics/history reads tolerate the sub-second replication lag; settings
// and writes keep using env.DB (primary) so admin changes apply instantly.
export function readDb(env) {
  try {
    if (env?.DB && typeof env.DB.withSession === 'function') {
      return env.DB.withSession('first-unconstrained');
    }
  } catch (_) {
    // Fall through to the primary binding.
  }
  return env.DB;
}
