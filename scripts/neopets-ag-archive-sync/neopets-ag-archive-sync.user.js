// ==UserScript==
// @name         Neopets: Cosmo AG Archive Sync
// @namespace    https://github.com/t-moedano/scriptnautas
// @version      1.3.1
// @description  Coleta automaticamente as páginas novas da Art Gallery do Neopets (título, artista, data, imagem e dHash) e envia direto ao Cosmo AG Archive.
// @author       t-moedano
// @match        *://*.neopets.com/art/gallery.phtml*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=neopets.com
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @connect      *
// @run-at       document-end
// @updateURL    https://raw.githubusercontent.com/t-moedano/scriptnautas/main/scripts/neopets-ag-archive-sync/neopets-ag-archive-sync.user.js
// @downloadURL  https://raw.githubusercontent.com/t-moedano/scriptnautas/main/scripts/neopets-ag-archive-sync/neopets-ag-archive-sync.user.js
// @supportURL   https://github.com/t-moedano/scriptnautas/issues
// @homepageURL  https://github.com/t-moedano/scriptnautas
// ==/UserScript==

(function () {
  'use strict';

  const DEFAULT_SITE_URL = 'https://cosmo-ag-archive.vercel.app';
  const STORAGE_KEY_URL = 'cosmo_ag_site_url';
  const REQUEST_DELAY_MS = 350;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function readStorage(key, fallback) {
    try {
      if (typeof GM_getValue === 'function') return GM_getValue(key, fallback);
    } catch {}
    try {
      const val = window.localStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      if (typeof GM_setValue === 'function') GM_setValue(key, value);
    } catch {}
    try {
      window.localStorage.setItem(key, value);
    } catch {}
  }

  async function copyText(text) {
    if (typeof GM_setClipboard === 'function') {
      GM_setClipboard(text, 'text');
      return;
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
    }
  }

  function getSiteUrl() {
    const saved = readStorage(STORAGE_KEY_URL, DEFAULT_SITE_URL);
    return String(saved || DEFAULT_SITE_URL).replace(/\/+$/, '');
  }

  async function gmRequest(method, url, body = null) {
    if (typeof GM_xmlhttpRequest !== 'function') {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      if (res.ok) {
        try {
          return JSON.parse(text);
        } catch {
          return text;
        }
      }
      let msg = `HTTP ${res.status}`;
      try {
        const parsed = JSON.parse(text);
        if (parsed?.error) msg = parsed.error;
      } catch {}
      throw new Error(msg);
    }

    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method,
        url,
        headers: body ? { 'Content-Type': 'application/json' } : {},
        data: body ? JSON.stringify(body) : undefined,
        timeout: 20000,
        onload: (res) => {
          if (res.status >= 200 && res.status < 300) {
            try {
              resolve(JSON.parse(res.responseText));
            } catch {
              resolve(res.responseText);
            }
          } else {
            let msg = `HTTP ${res.status}`;
            try {
              const parsed = JSON.parse(res.responseText);
              if (parsed?.error) msg = parsed.error;
            } catch {}
            reject(new Error(msg));
          }
        },
        onerror: () => reject(new Error('Falha de rede ao conectar no site.')),
        ontimeout: () => reject(new Error('Tempo limite excedido.')),
      });
    });
  }

  async function fetchLatestArchivedPage(siteUrl) {
    try {
      const meta = await gmRequest('GET', `${siteUrl}/api/contribute`);
      if (meta && typeof meta.latestPage === 'number') {
        return meta.latestPage;
      }
    } catch {
      // Fallback to static archive.json if /api/contribute is unavailable
      try {
        const archive = await gmRequest('GET', `${siteUrl}/data/archive.json`);
        if (archive && typeof archive.latestPage === 'number') {
          return archive.latestPage;
        }
      } catch {}
    }
    return null;
  }

  function detectLatestNeopetsPage(doc) {
    let maxPage = 0;
    const links = doc.querySelectorAll('a[href*="gallery.phtml?place="]');
    for (const a of links) {
      const m = a.getAttribute('href')?.match(/place=(\d+)/);
      if (m) {
        const n = Number(m[1]);
        if (n > maxPage) maxPage = n;
      }
    }
    const urlMatch = window.location.search.match(/place=(\d+)/);
    if (urlMatch) {
      const n = Number(urlMatch[1]);
      if (n > maxPage) maxPage = n;
    }
    return maxPage;
  }

  function parseGalleryDocument(doc, pageNum) {
    const entries = [];
    const anchors = doc.querySelectorAll('a[onclick*="openWin("]');

    for (const a of anchors) {
      const onclick = a.getAttribute('onclick') || '';
      const fileMatch = onclick.match(/openWin\([^,]+,\s*[^,]+,\s*['"]([^'"]+)['"]\s*\)/);
      if (!fileMatch) continue;
      const filename = fileMatch[1].trim();

      const td = a.closest('td');
      if (!td) continue;

      let artist = '';
      const userLink = td.querySelector('a[onclick*="userlookup.phtml?user="], a[href*="userlookup.phtml?user="]');
      if (userLink) {
        artist = userLink.textContent.trim();
      }
      if (!artist) continue;

      let title = '';
      const strong = td.querySelector('strong');
      if (strong) {
        const firstLine = strong.innerHTML.split(/<br\s*\/?>/i)[0] || '';
        const tmp = doc.createElement('div');
        tmp.innerHTML = firstLine;
        title = tmp.textContent.trim();
      }

      entries.push(title ? [pageNum, filename, artist, title] : [pageNum, filename, artist]);
    }
    return entries;
  }

  async function computeDHashFromProxy(siteUrl, filename) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          // 1) 256-bit dHash (17x16) em fundo branco
          const c1 = document.createElement('canvas');
          c1.width = 17;
          c1.height = 16;
          const ctx1 = c1.getContext('2d');
          ctx1.fillStyle = '#ffffff';
          ctx1.fillRect(0, 0, 17, 16);
          ctx1.drawImage(img, 0, 0, 17, 16);
          const { data } = ctx1.getImageData(0, 0, 17, 16);

          const gray = new Float32Array(272);
          for (let i = 0; i < 272; i++) {
            const idx = i * 4;
            gray[i] = data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
          }

          let bits = 0n;
          for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
              const left = gray[y * 17 + x];
              const right = gray[y * 17 + x + 1];
              bits = (bits << 1n) | (left > right ? 1n : 0n);
            }
          }

          // 2) Assinatura de cor RGB 2x2 (24 chars hex)
          const c2 = document.createElement('canvas');
          c2.width = 2;
          c2.height = 2;
          const ctx2 = c2.getContext('2d');
          ctx2.fillStyle = '#ffffff';
          ctx2.fillRect(0, 0, 2, 2);
          ctx2.drawImage(img, 0, 0, 2, 2);
          const rgba2 = ctx2.getImageData(0, 0, 2, 2).data;
          let colorHex = '';
          for (let i = 0; i < 4; i++) {
            colorHex += rgba2[i * 4].toString(16).padStart(2, '0');
            colorHex += rgba2[i * 4 + 1].toString(16).padStart(2, '0');
            colorHex += rgba2[i * 4 + 2].toString(16).padStart(2, '0');
          }

          resolve(bits.toString(16).padStart(64, '0') + colorHex);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = `${siteUrl}/api/img-proxy?file=${encodeURIComponent(filename)}`;
    });
  }

  async function fetchNeopetsPage(pageNum) {
    const res = await fetch(`https://www.neopets.com/art/gallery.phtml?place=${pageNum}`, {
      credentials: 'include',
    });
    if (!res.ok) throw new Error(`Neopets retornou HTTP ${res.status} na página #${pageNum}`);
    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return parseGalleryDocument(doc, pageNum);
  }

  function createPanel() {
    const box = document.createElement('div');
    box.id = 'cosmo-ag-sync-panel';
    box.style.cssText = [
      'position:fixed',
      'right:16px',
      'bottom:16px',
      'z-index:99999',
      'width:270px',
      'padding:12px 14px',
      'border-radius:14px',
      'background:linear-gradient(160deg,#1a0a2e,#2d1b4e)',
      'border:1px solid rgba(245,158,11,0.55)',
      'box-shadow:0 10px 30px rgba(0,0,0,0.45)',
      'color:#fef3c7',
      'font-family:system-ui,-apple-system,sans-serif',
      'font-size:12px',
    ].join(';');

    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
        <strong style="font-size:13px;color:#fbbf24;">✦ Cosmo AG Sync</strong>
        <button id="cosmo-ag-cfg" title="Configurar URL do site" style="background:none;border:none;color:#c4b5fd;cursor:pointer;font-size:14px;">⚙️</button>
      </div>
      <div id="cosmo-ag-status" style="color:#e9d5ff;margin-bottom:10px;line-height:1.4;">
        Pronto para buscar páginas novas.
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;">
        <button id="cosmo-ag-sync" style="padding:8px 10px;border-radius:8px;border:none;background:linear-gradient(135deg,#fde68a,#f59e0b);color:#1a0a2e;font-weight:700;cursor:pointer;">
          🚀 Atualizar Cosmo AG Archive
        </button>
        <button id="cosmo-ag-copy" style="display:none;padding:6px 10px;border-radius:8px;border:1px solid rgba(245,158,11,0.45);background:rgba(255,255,255,0.08);color:#fef3c7;font-weight:600;cursor:pointer;font-size:11px;">
          📋 Copiar JSON coletado
        </button>
      </div>
    `;

    document.body.appendChild(box);

    const statusEl = box.querySelector('#cosmo-ag-status');
    const syncBtn = box.querySelector('#cosmo-ag-sync');
    const copyBtn = box.querySelector('#cosmo-ag-copy');
    const cfgBtn = box.querySelector('#cosmo-ag-cfg');
    let lastPayload = null;

    cfgBtn.addEventListener('click', () => {
      const current = getSiteUrl();
      const next = window.prompt('URL do seu site Cosmo AG Archive (Vercel):', current);
      if (next && next.trim()) {
        writeStorage(STORAGE_KEY_URL, next.trim().replace(/\/+$/, ''));
        statusEl.textContent = `Site configurado: ${getSiteUrl()}`;
      }
    });

    async function collectMissing() {
      const siteUrl = getSiteUrl();
      statusEl.textContent = 'Verificando última página salva no arquivo...';
      let lastSaved = await fetchLatestArchivedPage(siteUrl);

      if (lastSaved === null) {
        const manual = window.prompt(
          `Não foi possível ler ${siteUrl}.\nInforme o número da última página já salva (ex: 4056):`,
          '4056'
        );
        if (!manual || !/^\d+$/.test(manual.trim())) {
          throw new Error('Operação cancelada.');
        }
        lastSaved = Number(manual.trim());
      }

      const latestNeo = detectLatestNeopetsPage(document);
      if (!latestNeo || latestNeo <= lastSaved) {
        statusEl.textContent = `Tudo atualizado! Última página: #${lastSaved}.`;
        return null;
      }

      const totalPages = latestNeo - lastSaved;
      const allEntries = [];

      for (let p = lastSaved + 1; p <= latestNeo; p++) {
        const done = p - lastSaved;
        statusEl.textContent = `Coletando página #${p} (${done}/${totalPages})...`;
        const pageEntries = await fetchNeopetsPage(p);
        allEntries.push(...pageEntries);
        if (p < latestNeo) await sleep(REQUEST_DELAY_MS);
      }

      return { entries: allEntries, from: lastSaved + 1, to: latestNeo };
    }

    syncBtn.addEventListener('click', async () => {
      syncBtn.disabled = true;
      copyBtn.style.display = 'none';
      try {
        const result = await collectMissing();
        if (!result) return;

        const siteUrl = getSiteUrl();
        const hashes = {};
        for (let i = 0; i < result.entries.length; i++) {
          const fname = result.entries[i][1];
          statusEl.textContent = `Calculando hashes (${i + 1}/${result.entries.length})...`;
          const h = await computeDHashFromProxy(siteUrl, fname);
          if (h) hashes[fname] = h;
        }

        lastPayload = { entries: result.entries, hashes };
        statusEl.textContent = `Enviando ${result.entries.length} artes (#${result.from}–#${result.to})...`;
        const resp = await gmRequest('POST', `${siteUrl}/api/contribute`, lastPayload);
        const draftMsg =
          resp.newDuplicatesCount > 0 ? ` (${resp.newDuplicatesCount} draft!)` : '';
        statusEl.textContent = `✅ Atualizado! +${resp.addedCount} artes (agora em #${resp.latestPage})${draftMsg}.`;
      } catch (err) {
        if (lastPayload) {
          await copyText(JSON.stringify(lastPayload)).catch(() => {});
          copyBtn.style.display = 'block';
          statusEl.textContent = `❌ ${err.message} (JSON copiado para colar manualmente!)`;
        } else {
          statusEl.textContent = `❌ ${err.message}`;
        }
      } finally {
        syncBtn.disabled = false;
      }
    });

    copyBtn.addEventListener('click', async () => {
      if (!lastPayload) return;
      await copyText(JSON.stringify(lastPayload)).catch(() => {});
      statusEl.textContent = `📋 ${lastPayload.entries.length} artes copiadas! Cole em "How to Contribute".`;
    });
  }

  createPanel();
})();
