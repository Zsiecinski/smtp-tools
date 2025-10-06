// Mailchimp Marketing API helpers (no external deps)

export function isMailchimpIntent({ host, provider, pass }) {
  const h = (host || "").toLowerCase();
  const prov = (provider || "").toLowerCase();
  const key = pass || "";
  
  // Only detect as Mailchimp intent for transactional keys or explicit provider
  // Marketing keys (ending in -usX) should be handled as regular SMTP
  return (
    h.includes("mailchimp.com") ||
    prov === "mailchimp"
  );
}

export function parseDcFromKey(apiKey) {
  if (!apiKey) return { ok: false, dc: null, error: "Missing API key" };
  const m = apiKey.match(/-us(\d+)$/);
  if (!m) return { ok: false, dc: null, error: "Could not find datacenter (-usX) in key." };
  const dc = `us${m[1]}`;
  return { ok: true, dc };
}

function getFetch() {
  if (typeof fetch === 'function') return fetch;
  // Polyfill via node:stream/web (Node 18+ has fetch; fallback only if needed)
  return globalThis.fetch;
}

export async function apiFetch(dc, path, apiKey, { timeoutMs = 8000 } = {}) {
  const f = getFetch();
  if (!f) throw new Error("fetch not available in this runtime");
  const url = `https://${dc}.api.mailchimp.com${path.startsWith('/') ? path : '/' + path}`;
  const auth = Buffer.from(`anystring:${apiKey || ''}`).toString('base64');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await f(url, {
      method: 'GET',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Accept': 'application/json'
      },
      signal: controller.signal
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const err = new Error(`Mailchimp API ${res.status}`);
      err.status = res.status;
      err.text = text;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function ping(apiKey) {
  const dcRes = parseDcFromKey(apiKey);
  if (!dcRes.ok) return { ok: false, dc: null, raw: null };
  try {
    const raw = await apiFetch(dcRes.dc, '/3.0/ping', apiKey);
    return { ok: true, dc: dcRes.dc, raw };
  } catch (e) {
    return { ok: false, dc: dcRes.dc, raw: null };
  }
}

export async function account(apiKey) {
  const dcRes = parseDcFromKey(apiKey);
  if (!dcRes.ok) return { ok: false, account: null };
  try {
    const data = await apiFetch(dcRes.dc, '/3.0/account', apiKey);
    return { ok: true, account: data };
  } catch (e) {
    // 401/403 or other errors treated as best-effort
    return { ok: false, account: null };
  }
}

export function summarizeFrom(fromEmail) {
  if (!fromEmail || !fromEmail.includes('@')) return { domain: null };
  const domain = fromEmail.split('@')[1];
  return { domain };
}

export function renderMailchimpBlocks({ from, dc, pingOk, errors = [], hints = [], fixes = [] }) {
  const blocks = [
    { type: 'section', text: { type: 'mrkdwn', text: `*SMTP Check Results* for \`mailchimp-api (${dc || 'unknown-dc'})\`` } }
  ];
  const v = [];
  if (errors.length) v.push(`*Input errors:*\n• ${errors.join('\n• ')}`);
  if (hints.length) v.push(`*Hints*\n• ${hints.join('\n• ')}`);
  if (v.length) blocks.push({ type: 'section', text: { type: 'mrkdwn', text: v.join('\n\n') } });
  // Add fix buttons if provided (structure compatible with fixes.js render)
  if (fixes.length) {
    const elements = fixes.slice(0, 5).map((f, i) => ({
      type: 'button',
      text: { type: 'plain_text', text: f.text, emoji: true },
      url: f.url,
      action_id: `fix_${i}`
    }));
    blocks.push({ type: 'actions', elements });
  }
  return blocks;
}


