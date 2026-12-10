const REMOTE_VERSION_URL = 'https://raw.githubusercontent.com/huilang-me/CF-Server-Monitor/refs/heads/main/version.json';
const AGENT_RELEASE_URL = 'https://api.github.com/repos/huilang-me/cfsm-agent/releases/latest';
const REMOTE_VERSION_TTL = 10 * 60 * 1000;
const REMOTE_VERSION_FAILURE_TTL = 30 * 1000;
const REMOTE_VERSION_FETCH_TIMEOUT_MS = 2000;

let cachedRemoteVersion = null;
let cachedRemoteVersionAt = 0;
let cachedRemoteVersionFailureAt = 0;
let remoteVersionPromise = null;

const REMOTE_VERSION_COLD_WAIT_MS = 600;

function refreshRemoteVersion() {
  if (remoteVersionPromise) return remoteVersionPromise;
  remoteVersionPromise = fetchRemoteVersion(Date.now()).finally(() => {
    remoteVersionPromise = null;
  });
  return remoteVersionPromise;
}

// Stale-while-revalidate: a config response must never wait on GitHub.
// With any cached value we return it immediately and refresh in the
// background; on a cold isolate we wait at most REMOTE_VERSION_COLD_WAIT_MS
// and let the refresh finish via ctx.waitUntil when available.
export async function getRemoteVersion(ctx) {
  const now = Date.now();
  if (cachedRemoteVersion && now - cachedRemoteVersionAt < REMOTE_VERSION_TTL) {
    return cachedRemoteVersion;
  }
  if (cachedRemoteVersion) {
    if (now - cachedRemoteVersionFailureAt >= REMOTE_VERSION_FAILURE_TTL) {
      const refresh = refreshRemoteVersion();
      if (ctx?.waitUntil) ctx.waitUntil(refresh);
    }
    return cachedRemoteVersion;
  }
  if (cachedRemoteVersionFailureAt && now - cachedRemoteVersionFailureAt < REMOTE_VERSION_FAILURE_TTL) {
    return null;
  }
  const refresh = refreshRemoteVersion();
  if (ctx?.waitUntil) ctx.waitUntil(refresh);
  return Promise.race([
    refresh,
    new Promise((resolve) => setTimeout(() => resolve(cachedRemoteVersion), REMOTE_VERSION_COLD_WAIT_MS))
  ]);
}

async function fetchRemoteVersion(now) {
  try {
    const [versionRes, releaseRes] = await Promise.allSettled([
      fetchWithTimeout(REMOTE_VERSION_URL, { headers: { Accept: 'application/json' } }),
      fetchWithTimeout(AGENT_RELEASE_URL, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'CF-Server-Monitor' } })
    ]);

    let workers;
    let agent;

    if (versionRes.status === 'fulfilled' && versionRes.value.ok) {
      const data = await versionRes.value.json();
      workers = typeof data.workers === 'string' ? data.workers : '';
    }

    if (releaseRes.status === 'fulfilled' && releaseRes.value.ok) {
      const release = await releaseRes.value.json();
      const tag = typeof release.tag_name === 'string' ? release.tag_name.trim() : '';
      if (tag) {
        agent = tag;
      }
    }

    if (workers === undefined && agent === undefined) {
      cachedRemoteVersionFailureAt = Date.now();
      return cachedRemoteVersion;
    }

    cachedRemoteVersion = {
      workers: workers !== undefined ? workers : (cachedRemoteVersion?.workers || ''),
      agent: agent !== undefined ? agent : (cachedRemoteVersion?.agent || '')
    };
    cachedRemoteVersionAt = now;
    cachedRemoteVersionFailureAt = 0;
    return cachedRemoteVersion;
  } catch (_) {
    cachedRemoteVersionFailureAt = Date.now();
    return cachedRemoteVersion;
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = REMOTE_VERSION_FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}
