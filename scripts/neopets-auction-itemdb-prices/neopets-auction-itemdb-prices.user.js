// ==UserScript==
// @name         Neopets: Auctions & Auction Genie - itemDB Prices
// @namespace    https://github.com/t-moedano/scriptnautas
// @version      1.0.0
// @description  Exibe o valor médio do itemDB diretamente na tabela de Leilões (Auctions) e Auction Genie do Neopets, destacando oportunidades abaixo do preço de mercado.
// @author       t-moedano
// @match        *://*.neopets.com/auctions.phtml*
// @match        *://*.neopets.com/genie.phtml*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=neopets.com
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// @connect      itemdb.com.br
// @run-at       document-end
// @updateURL    https://raw.githubusercontent.com/t-moedano/scriptnautas/main/scripts/neopets-auction-itemdb-prices/neopets-auction-itemdb-prices.user.js
// @downloadURL  https://raw.githubusercontent.com/t-moedano/scriptnautas/main/scripts/neopets-auction-itemdb-prices/neopets-auction-itemdb-prices.user.js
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

  async function fetchItemdbPrice(itemName, cache, force = false) {
    const slug = toSlug(itemName);
    if (!slug) return { slug: '', price: null, status: 'not_found' };

    const cached = cache[slug];
    if (!force && cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      return { slug, price: cached.price, status: cached.status || 'ok' };
    }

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
    }
  }

  function injectStyles() {
    if (document.getElementById('itemdb-auction-styles')) return;
    const style = document.createElement('style');
    style.id = 'itemdb-auction-styles';
    style.textContent = `
      .itemdb-col-cell {
        font-size: 12px;
        line-height: 1.35;
        text-align: center;
      }
      .itemdb-badge {
        display: inline-block;
        padding: 4px 8px;
        border-radius: 8px;
        font-weight: 700;
        text-decoration: none;
        white-space: nowrap;
        border: 1px solid rgba(0,0,0,0.12);
      }
      .itemdb-deal {
        background: #dcfce7;
        color: #166534;
        border-color: #86efac;
      }
      .itemdb-fair {
        background: #fef3c7;
        color: #92400e;
        border-color: #fcd34d;
      }
      .itemdb-over {
        background: #fee2e2;
        color: #991b1b;
        border-color: #fca5a5;
      }
      .itemdb-muted {
        background: #f3f4f6;
        color: #4b5563;
        border-color: #d1d5db;
      }
      .itemdb-diff {
        display: block;
        font-size: 11px;
        margin-top: 2px;
        font-weight: 700;
      }
      .itemdb-toolbar-btn {
        padding: 8px 12px;
        border-radius: 10px;
        border: 1px solid #c18000;
        background: #fff8e1;
        color: #593b00;
        font-weight: 700;
        font-size: 12px;
        cursor: pointer;
      }
      .itemdb-toolbar-btn:hover {
        background: #fde68a;
      }
      @media (max-width: 640px) {
        #ah2_main table.ah2_list td[data-label="itemDB"] {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          grid-column: 3;
        }
        #ah2_main table.ah2_list td[data-label="itemDB"]::before {
          content: "itemDB";
          font-weight: bold;
          color: #888;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function renderCell(cell, itemName, currentPrice, result) {
    const slug = result.slug || toSlug(itemName);
    const href = `https://itemdb.com.br/item/${encodeURIComponent(slug)}`;

    if (result.status === 'loading') {
      cell.innerHTML = `<span class="itemdb-badge itemdb-muted">...</span>`;
      return;
    }

    if (result.price === null) {
      const label = result.status === 'no_price' ? 'Sem preço' : 'N/D';
      cell.innerHTML = `<a class="itemdb-badge itemdb-muted" href="${href}" target="_blank" rel="noreferrer">${label}</a>`;
      return;
    }

    let cls = 'itemdb-fair';
    let diffHtml = '';
    if (currentPrice !== null && result.price > 0) {
      const pctDiff = Math.round(((currentPrice - result.price) / result.price) * 100);
      if (pctDiff <= -15) {
        cls = 'itemdb-deal';
        diffHtml = `<span class="itemdb-diff" style="color:#15803d;">${pctDiff}% abaixo</span>`;
      } else if (pctDiff >= 10) {
        cls = 'itemdb-over';
        diffHtml = `<span class="itemdb-diff" style="color:#b91c1c;">+${pctDiff}% acima</span>`;
      } else {
        const sign = pctDiff > 0 ? '+' : '';
        diffHtml = `<span class="itemdb-diff" style="color:#92400e;">${sign}${pctDiff}%</span>`;
      }
    }

    cell.innerHTML = `
      <a class="itemdb-badge ${cls}" href="${href}" target="_blank" rel="noreferrer" title="Ver no itemDB">
        ${formatNp(result.price)}
      </a>
      ${diffHtml}
    `;
  }

  async function processAuctionTable(force = false) {
    const table = document.querySelector('#ah2_main table.ah2_list');
    if (!table) return;

    injectStyles();

    const headerRow = table.querySelector('thead tr');
    if (headerRow && !headerRow.querySelector('.itemdb-col-th')) {
      const th = document.createElement('th');
      th.className = 'itemdb-col-th';
      th.textContent = 'itemDB';
      const lastTh = headerRow.lastElementChild;
      headerRow.insertBefore(th, lastTh);
    }

    const rows = Array.from(table.querySelectorAll('tbody tr.ah2_row'));
    if (rows.length === 0) return;

    const tasks = rows.map((row) => {
      const nameLink = row.querySelector('td:nth-child(3) a');
      const itemName = nameLink ? nameLink.textContent.trim() : '';
      const priceTd = row.querySelector('td[data-label="Current Price"]');
      const currentPrice = priceTd ? parseNp(priceTd.textContent) : null;

      let cell = row.querySelector('td.itemdb-col-cell');
      if (!cell) {
        cell = document.createElement('td');
        cell.className = 'itemdb-col-cell';
        cell.setAttribute('data-label', 'itemDB');
        const lastTd = row.lastElementChild;
        row.insertBefore(cell, lastTd);
      }

      renderCell(cell, itemName, currentPrice, { status: 'loading' });
      return { cell, itemName, currentPrice };
    });

    const cache = loadCache();
    let idx = 0;

    async function worker() {
      while (idx < tasks.length) {
        const cur = tasks[idx++];
        if (!cur.itemName) {
          renderCell(cur.cell, '', cur.currentPrice, { price: null, status: 'error' });
          continue;
        }
        const res = await fetchItemdbPrice(cur.itemName, cache, force);
        renderCell(cur.cell, cur.itemName, cur.currentPrice, res);
      }
    }

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, tasks.length) }, worker));
    saveCache(cache);
  }

  function addToolbarButton() {
    const toolbar = document.querySelector('#ah2_main .ah2_toolbar');
    if (!toolbar || toolbar.querySelector('.itemdb-toolbar-btn')) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'itemdb-toolbar-btn';
    btn.textContent = '🔄 Atualizar itemDB';
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = '⏳ Atualizando...';
      await processAuctionTable(true);
      btn.disabled = false;
      btn.textContent = '🔄 Atualizar itemDB';
    });
    toolbar.appendChild(btn);
  }

  addToolbarButton();
  processAuctionTable(false);
})();
