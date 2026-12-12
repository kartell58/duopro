// ==UserScript==
// @name         DuoPro - Login com JWT
// @namespace    https://github.com/kartell58/duopro
// @version      1.0.0
// @description  Adiciona botão "Entrar com JWT" na tela de login do Duolingo.
// @author       kartell58
// @match        https://www.duolingo.com/*
// @match        https://duolingo.com/*
// @run-at       document-idle
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/kartell58/duopro/main/userscript/duopro-login-jwt.user.js
// @updateURL    https://raw.githubusercontent.com/kartell58/duopro/main/userscript/duopro-login-jwt.user.js
// ==/UserScript==

(() => {
  'use strict';

  const BTN_ID = 'duopro-login-jwt-btn';
  const STYLE_ID = 'duopro-login-jwt-style';

  function isLoginLikePage() {
    const p = location.pathname.toLowerCase();
    if (p === '/' || p === '' || p.startsWith('/log-in') || p.startsWith('/login')) return true;
    // SPA: login screen can render without route change
    return Boolean(document.querySelector('[data-test="have-account"], [data-test="sign-up-button"], [data-test="register-button"], a[href*="log-in"], a[href*="login"]'));
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${BTN_ID} {
        appearance: none;
        border: 2px solid #1cb0f6;
        background: #fff;
        color: #1cb0f6;
        font: 700 15px/1.2 din-round, "Nunito", "Segoe UI", sans-serif;
        border-radius: 16px;
        padding: 12px 16px;
        cursor: pointer;
        width: 100%;
        margin-top: 10px;
      }
      #${BTN_ID}:hover { background: #f0fbff; }
      #${BTN_ID}:active { transform: translateY(1px); }
      .duopro-jwt-wrap { width: 100%; max-width: 320px; margin: 10px auto 0; }
    `;
    document.head.appendChild(style);
  }

  function setJwtCookie(jwt) {
    const clean = String(jwt || '').trim().replace(/^Bearer\s+/i, '').replace(/^"|"$/g, '');
    if (!clean || clean.split('.').length < 3) throw new Error('JWT inválido.');
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    // clear possible existing cookie variants
    document.cookie = `jwt_token=; Max-Age=0; path=/; domain=.duolingo.com${secure}`;
    document.cookie = `jwt_token=; Max-Age=0; path=/${secure}`;
    // set (raw JWT; base64url chars are cookie-safe)
    document.cookie = `jwt_token=${clean}; Max-Age=${60 * 60 * 24 * 365 * 10}; path=/; domain=.duolingo.com; SameSite=Lax${secure}`;
    document.cookie = `jwt_token=${clean}; Max-Age=${60 * 60 * 24 * 365 * 10}; path=/; SameSite=Lax${secure}`;
    return clean;
  }

  function promptAndLogin() {
    const jwt = window.prompt('Cole o JWT da conta Duolingo:');
    if (jwt == null) return;
    try {
      setJwtCookie(jwt);
      location.assign('https://www.duolingo.com/learn');
    } catch (err) {
      window.alert(err.message || 'JWT inválido.');
    }
  }

  function makeButton() {
    const btn = document.createElement('button');
    btn.id = BTN_ID;
    btn.type = 'button';
    btn.textContent = 'ENTRAR COM JWT';
    btn.addEventListener('click', promptAndLogin);
    return btn;
  }

  function findAnchor() {
    // Prefer placing near login/register actions
    const selectors = [
      '[data-test="have-account"]',
      '[data-test="sign-up-button"]',
      '[data-test="register-button"]',
      '[data-test="login-button"]',
      'button[data-test="have-account"]',
      'a[href*="/log-in"]',
      'a[href*="/login"]',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function inject() {
    if (document.getElementById(BTN_ID)) return;
    if (!isLoginLikePage()) return;
    const anchor = findAnchor();
    if (!anchor) return;

    ensureStyle();
    const btn = makeButton();

    // try to place after the auth button block
    const container = anchor.closest('div') || anchor.parentElement;
    if (!container) return;

    const wrap = document.createElement('div');
    wrap.className = 'duopro-jwt-wrap';
    wrap.appendChild(btn);

    // avoid inserting inside links/buttons
    const target = container.parentElement || container;
    if (anchor.tagName === 'A' || anchor.tagName === 'BUTTON') {
      target.insertAdjacentElement('afterend', wrap);
    } else {
      container.insertAdjacentElement('afterend', wrap);
    }
  }

  // SPA-safe injection
  const run = () => { try { inject(); } catch {} };
  run();
  const obs = new MutationObserver(() => run());
  obs.observe(document.documentElement, { childList: true, subtree: true });
  setInterval(run, 1500);
})();
