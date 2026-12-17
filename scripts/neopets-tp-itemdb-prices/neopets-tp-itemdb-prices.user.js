// ==UserScript==
// @name         Neopets: Trading Post - itemDB Prices
// @namespace    https://github.com/t-moedano/scriptnautas
// @version      1.0.0
// @description  Exibe o valor médio do itemDB em cada item dos lotes do Trading Post e compara o total do lote com o Instant Buy.
// @author       t-moedano
// @match        *://*.neopets.com/island/tradingpost.phtml*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=neopets.com
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// @connect      itemdb.com.br
// @run-at       document-end
// @updateURL    https://raw.githubusercontent.com/t-moedano/scriptnautas/main/scripts/neopets-tp-itemdb-prices/neopets-tp-itemdb-prices.user.js
// @downloadURL  https://raw.githubusercontent.com/t-moedano/scriptnautas/main/scripts/neopets-tp-itemdb-prices/neopets-tp-itemdb-prices.user.js
// @supportURL   https://github.com/t-moedano/scriptnautas/issues
// @homepageURL  https://github.com/t-moedano/scriptnautas
// ==/UserScript==

(function () {
  'use strict';

  const CACHE_KEY = 'neopets_auction_itemdb_cache_v1';
  const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
  const CONCURRENCY = 4;

  function loadCache() {
    try {
      const raw =
        typeof GM_getValue === 'function'
          ? GM_getValue(CACHE_KEY, '{}')
          : window.localStorage.getItem(CACHE_KEY) || '{}';
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveCache(cache) {
    try {
      const serialized = JSON.stringify(cache);
      if (typeof GM_setValue === 'function') GM_setValue(CACHE_KEY, serialized);
      else window.localStorage.setItem(CACHE_KEY, serialized);
    } catch {}
  }

  function toSlug(name) {
    return String(name || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function parseNp(text) {
    const digits = String(text || '').replace(/[^\d]/g, '');
    return digits ? Number(digits) : null;
  }

  function formatNp(n) {
    return `${Number(n).toLocaleString('en-US')} NP`;
  }

  function gmGetText(url) {
    if (typeof GM_xmlhttpRequest !== 'function') {
      return fetch(url).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.text();
      });
    }
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        timeout: 15000,
        onload: (res) => {
          if (res.status >= 200 && res.status < 300) resolve(res.responseText);
          else reject(new Error(`HTTP ${res.status}`));
        },
        onerror: () => reject(new Error('Network error')),
        ontimeout: () => reject(new Error('Timeout')),
      });
    });
  }

  const inFlight = new Map();

  async function fetchItemdbPrice(itemName, cache) {
    const slug = toSlug(itemName);
    if (!slug) return { slug: '', price: null, status: 'not_found' };

    const cached = cache[slug];
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      return { slug, price: cached.price, status: cached.status || 'ok' };
    }

    if (inFlight.has(slug)) {
      return inFlight.get(slug);
    }

    const promise = (async () => {
      const url = `https://itemdb.com.br/item/${encodeURIComponent(slug)}`;
      try {
        const html = await gmGetText(url);
        const match = html.match(/\*\*Price:\*\*\s*([\d,]+)\s*NP/i);
        const price = match ? Number(match[1].replace(/,/g, '')) : null;
        const status = price !== null && !Number.isNaN(price) ? 'ok' : 'no_price';
        cache[slug] = { price, status, ts: Date.now() };
        return { slug, price, status };
      } catch {
        return { slug, price: null, status: 'error' };
      } finally {
        inFlight.delete(slug);
      }
    })();

    inFlight.set(slug, promise);
    return promise;
  }

  function injectStyles() {
    if (document.getElementById('itemdb-tp-styles')) return;
    const style = document.createElement('style');
    style.id = 'itemdb-tp-styles';
    style.textContent = `
      .itemdb-tp-badge {
        display: inline-block;
        margin-top: 2px;
        padding: 1px 6px;
        border-radius: 6px;
        font-size: 11px;
        font-weight: 700;
        text-decoration: none;
        background: #fef3c7;
        color: #92400e;
        border: 1px solid #fcd34d;
        width: fit-content;
      }
      .itemdb-tp-badge:hover {
        filter: brightness(0.96);
      }
      .itemdb-tp-badge.muted {
        background: #f3f4f6;
        color: #6b7280;
        border-color: #d1d5db;
      }
      .itemdb-tp-total {
        margin-top: 6px;
        padding: 6px 8px;
        border-radius: 7px;
        font-size: 12px;
        font-weight: 700;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 6px;
      }
      .itemdb-tp-total.deal {
        background: #dcfce7;
        color: #166534;
        border: 1px solid #86efac;
      }
      .itemdb-tp-total.fair {
        background: #fef3c7;
        color: #92400e;
        border: 1px solid #fcd34d;
      }
      .itemdb-tp-total.over {
        background: #fee2e2;
        color: #991b1b;
        border: 1px solid #fca5a5;
      }
    `;
    document.head.appendChild(style);
  }

  let running = false;
  let rerunQueued = false;

  async function scanTradingPost() {
    if (running) {
      rerunQueued = true;
      return;
    }
    running = true;

    try {
      injectStyles();
      const nameNodes = Array.from(document.querySelectorAll('#tp_app__2025 p.item-name-text'));
      const pending = [];
      const cache = loadCache();

      for (const p of nameNodes) {
        const itemName = p.textContent.trim();
        if (!itemName) continue;
        if (p.dataset.itemdbName === itemName && p.parentElement?.querySelector('.itemdb-tp-badge')) {
          continue;
        }
        p.dataset.itemdbName = itemName;

        let badge = p.parentElement?.querySelector('.itemdb-tp-badge');
        if (!badge) {
          badge = document.createElement('a');
          badge.className = 'itemdb-tp-badge muted';
          badge.target = '_blank';
          badge.rel = 'noreferrer';
          p.insertAdjacentElement('afterend', badge);
        }
        badge.textContent = 'itemDB: ...';
        badge.href = `https://itemdb.com.br/item/${encodeURIComponent(toSlug(itemName))}`;
        pending.push({ p, badge, itemName });
      }

      if (pending.length > 0) {
        let idx = 0;
        async function worker() {
          while (idx < pending.length) {
            const cur = pending[idx++];
            const res = await fetchItemdbPrice(cur.itemName, cache);
            if (res.price !== null) {
              cur.badge.className = 'itemdb-tp-badge';
              cur.badge.textContent = `itemDB: ${formatNp(res.price)}`;
              cur.badge.dataset.price = String(res.price);
            } else {
              cur.badge.className = 'itemdb-tp-badge muted';
              cur.badge.textContent = res.status === 'no_price' ? 'itemDB: Sem preço' : 'itemDB: N/D';
              cur.badge.dataset.price = '';
            }
          }
        }
        await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pending.length) }, worker));
        saveCache(cache);
      }

      updateLotTotals();
    } finally {
      running = false;
      if (rerunQueued) {
        rerunQueued = false;
        setTimeout(scanTradingPost, 200);
      }
    }
  }

  function updateLotTotals() {
    const lotFrames = document.querySelectorAll('#tp_app__2025 .tp-border-frame');
    for (const frame of lotFrames) {
      const whiteBox = frame.querySelector('.rounded-\\[12px\\].bg-white');
      if (!whiteBox) continue;

      const badges = Array.from(whiteBox.querySelectorAll('.itemdb-tp-badge'));
      if (badges.length === 0) continue;

      let total = 0;
      let pricedCount = 0;
      for (const b of badges) {
        const val = Number(b.dataset.price);
        if (!val || Number.isNaN(val)) continue;
        // Check item quantity badge (.item-count) in the same row
        const row = b.closest('.flex.gap-4');
        const countEl = row ? row.querySelector('.item-count') : null;
        const qty = countEl ? Math.max(1, Number(countEl.textContent.trim()) || 1) : 1;
        total += val * qty;
        pricedCount++;
      }

      if (pricedCount === 0) continue;

      const hasMore = whiteBox.textContent.includes('and more...');
      const instantBuyBox = whiteBox.querySelector('.bg-\\[\\#CBCCEA\\]');
      const instantBuyNp = instantBuyBox ? parseNp(instantBuyBox.textContent) : null;

      let cls = 'fair';
      let diffLabel = '';
      if (instantBuyNp && total > 0 && !hasMore) {
        const pct = Math.round(((instantBuyNp - total) / total) * 100);
        if (pct <= -15) {
          cls = 'deal';
          diffLabel = `${pct}%`;
        } else if (pct >= 10) {
          cls = 'over';
          diffLabel = `+${pct}%`;
        } else {
          diffLabel = `${pct > 0 ? '+' : ''}${pct}%`;
        }
      }

      let summary = whiteBox.querySelector('.itemdb-tp-total');
      if (!summary) {
        summary = document.createElement('div');
        if (instantBuyBox && instantBuyBox.parentElement) {
          instantBuyBox.parentElement.appendChild(summary);
        } else {
          whiteBox.appendChild(summary);
        }
      }

      summary.className = `itemdb-tp-total ${cls}`;
      const prefix = hasMore ? 'itemDB (4 itens)' : 'itemDB Total';
      summary.innerHTML = `
        <span>${prefix}: ${formatNp(total)}</span>
        ${diffLabel ? `<span>${diffLabel}</span>` : ''}
      `;
    }
  }

  let debounceTimer = null;
  function scheduleScan() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(scanTradingPost, 300);
  }

  const target = document.getElementById('tp_app__2025') || document.body;
  const observer = new MutationObserver(scheduleScan);
  observer.observe(target, { childList: true, subtree: true });

  scheduleScan();
})();
