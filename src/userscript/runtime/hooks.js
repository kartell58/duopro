import { patchUserPayload, shortenSession, shortenStory } from '../core/patch.js';
import { log, pageWindow, state } from './state.js';

const pageXHR = pageWindow.XMLHttpRequest || XMLHttpRequest;
const PageResponse = pageWindow.Response || Response;
const PageRequest = pageWindow.Request || Request;

const USER_RE = /https?:\/\/(?:[a-z0-9-]+\.)?duolingo\.[a-z]{2,6}(?:\.[a-z]{2})?\/\d{4}-\d{2}-\d{2}\/users\//i;
const STORY_RE = /https?:\/\/stories\.duolingo\.com\/api2\/stories\//i;
const SESSION_RE = /\/\d{4}-\d{2}-\d{2}\/sessions(?:[/?#]|$)/;

function pendingPatches(url, method) {
  const kinds = [];
  if (state.settings.superUnlock && method === 'GET' && USER_RE.test(url) && !url.includes('/shop-items')) {
    kinds.push('user');
  }
  if (state.settings.storyShortener && method === 'GET' && STORY_RE.test(url)) {
    kinds.push('story');
  }
  if (state.settings.lessonShortener && method === 'POST' && SESSION_RE.test(url)) {
    kinds.push('session');
  }
  return kinds;
}

function applyPatch(kind, data) {
  if (kind === 'user') return patchUserPayload(data);
  if (kind === 'story') return shortenStory(data);
  if (kind === 'session') return shortenSession(data);
  return data;
}

function patchJson(text, kinds) {
  let data = JSON.parse(text);
  for (const kind of kinds) data = applyPatch(kind, data);
  return JSON.stringify(data);
}

export function installHooks() {
  try {
    installFetchHook();
  } catch (error) {
    console.error('[DuoPRO] falha no hook fetch:', error);
  }
  try {
    installXhrHook();
  } catch (error) {
    console.error('[DuoPRO] falha no hook xhr:', error);
  }
}

function installFetchHook() {
  const nativeFetch = pageWindow.fetch;
  if (typeof nativeFetch !== 'function' || nativeFetch.__duopro) return;

  const hooked = async function (resource, init) {
    const request = typeof PageRequest !== 'undefined' && resource instanceof PageRequest ? resource : null;
    const url = request ? request.url : String(resource?.url || resource);
    const method = String(init?.method || request?.method || 'GET').toUpperCase();
    const kinds = pendingPatches(url, method);
    const response = await nativeFetch.apply(this, arguments);
    if (!kinds.length) return response;

    try {
      const patched = patchJson(await response.clone().text(), kinds);
      log(`hook ${kinds.join('+')}: resposta modificada`);
      return new PageResponse(patched, {
        status: response.status,
        statusText: response.statusText,
        headers: { 'content-type': 'application/json' },
      });
    } catch (error) {
      log(`hook ${kinds.join('+')} falhou: ${error.message}`, 'warn');
      return response;
    }
  };

  hooked.__duopro = true;
  pageWindow.fetch = hooked;
}

function installXhrHook() {
  const proto = pageXHR && pageXHR.prototype;
  if (!proto || proto.__duopro) return;

  const nativeOpen = proto.open;
  const nativeSend = proto.send;

  proto.open = function (method, url, ...rest) {
    this.__duoproRequest = { method: String(method || 'GET').toUpperCase(), url: String(url) };
    return nativeOpen.call(this, method, url, ...rest);
  };

  proto.send = function (...args) {
    const info = this.__duoproRequest;
    const kinds = info ? pendingPatches(info.url, info.method) : [];

    if (kinds.length) {
      this.addEventListener('readystatechange', function () {
        if (this.readyState !== 4 || this.status < 200 || this.status >= 300) return;
        try {
          const patched = patchJson(this.responseText, kinds);
          Object.defineProperty(this, 'responseText', { configurable: true, value: patched });
          Object.defineProperty(this, 'response', { configurable: true, value: patched });
          log(`hook xhr ${kinds.join('+')}: resposta modificada`);
        } catch (error) {
          log(`hook xhr falhou: ${error.message}`, 'warn');
        }
      });
    }

    return nativeSend.apply(this, args);
  };

  proto.__duopro = true;
}
