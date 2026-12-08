export async function networkRequest(path, body) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(path, body === undefined ? {
      cache: "no-store", signal: controller.signal,
    } : {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), cache: "no-store", signal: controller.signal,
    });
    if (!response.ok) throw new Error(await response.text() || `Server returned ${response.status}`);
    return await response.json();
  } finally {
    window.clearTimeout(timeout);
  }
}
