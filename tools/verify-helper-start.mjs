const baseUrl = process.env.COMPANION_URL || "http://127.0.0.1:43110";

const start = await fetch(`${baseUrl}/api/helper/start`, { method: "POST" });
const startPayload = await start.json().catch(() => ({}));
if (!start.ok || !startPayload.ok) throw new Error(startPayload.error || `helper start HTTP ${start.status}`);

const health = await fetch(`${baseUrl}/api/helper/health`);
const payload = await health.json().catch(() => ({}));
if (!health.ok || !payload.ok || !payload.asrModelReady || !payload.paired) {
  throw new Error(`helper health failed: ${JSON.stringify(payload)}`);
}

console.log(`helper ready: ${payload.asrModel} · ${payload.computeBackend} · paired=${payload.paired}`);
