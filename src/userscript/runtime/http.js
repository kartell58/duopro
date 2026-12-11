/**
 * Small JSON request helper for userscript actions.
 *
 * Same-origin Duolingo endpoints work with normal fetch(). Cross-origin
 * endpoints (goals-api, achievements-api) need GM_xmlhttpRequest because the
 * page's CORS policy blocks them; the header grants it.
 */

function gmRequest(url, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    if (typeof GM_xmlhttpRequest !== 'function') {
      reject(new Error('GM_xmlhttpRequest indisponível (atualize o userscript/header)'));
      return;
    }
    GM_xmlhttpRequest({
      method,
      url,
      headers,
      data: body,
      timeout: 30000,
      onload: (response) => {
        const text = response.responseText || '';
        let json = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = null;
        }
        resolve({ status: response.status, ok: response.status >= 200 && response.status < 300, json, text });
      },
      onerror: () => reject(new Error(`erro de rede: ${method} ${url}`)),
      ontimeout: () => reject(new Error(`timeout: ${method} ${url}`)),
    });
  });
}

export async function requestJson(url, { method = 'GET', jwt, body, headers = {}, preferGm = false } = {}) {
  const finalHeaders = {
    accept: 'application/json',
    ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
    ...headers,
  };
  const payload = body !== undefined ? JSON.stringify(body) : undefined;

  if (preferGm && typeof GM_xmlhttpRequest === 'function') {
    return gmRequest(url, { method, headers: finalHeaders, body: payload });
  }

  const response = await fetch(url, {
    method,
    headers: finalHeaders,
    body: payload,
    credentials: 'include',
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: response.status, ok: response.ok, json, text };
}

export function unwrap(result, what) {
  if (result.ok) return result.json;
  const detail = result.json?.message || result.json?.error || result.json?.detail || (result.text || '').slice(0, 160) || result.status;
  throw new Error(`${what}: ${detail}`);
}
