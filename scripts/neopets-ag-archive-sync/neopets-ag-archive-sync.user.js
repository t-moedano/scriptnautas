// ==UserScript==
// @name         Neopets: Cosmo AG Archive Sync
// @namespace    https://github.com/t-moedano/scriptnautas
// @version      1.4.3
// @description  Coleta automaticamente as páginas novas da Art Gallery do Neopets e detecta prêmios de Creative Contest no Inventário para enviar ao Cosmo AG Archive.
// @author       t-moedano
// @match        *://*.neopets.com/art/gallery.phtml*
// @match        *://*.neopets.com/inventory.phtml*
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
        const wipMsg =
          resp.newDuplicatesCount > 0 ? ` (${resp.newDuplicatesCount} wip!)` : '';
        statusEl.textContent = `✅ Atualizado! +${resp.addedCount} artes (agora em #${resp.latestPage})${wipMsg}.`;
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

  // ======================== INVENTORY PRIZE HELPER ========================
  const PRIZE_LIST_URL = 'https://itemdb.com.br/lists/official/creative-contest-prizes';
  const PRIZE_LIST_CACHE_KEY = 'cosmo_ag_cc_prizes_v2';
  const PRIZE_LIST_TTL_MS = 14 * 24 * 60 * 60 * 1000;

  function gmGetHtml(url) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({
          method: 'GET',
          url,
          timeout: 20000,
          onload: (res) => {
            if (res.status >= 200 && res.status < 300) resolve(res.responseText);
            else reject(new Error(`HTTP ${res.status}`));
          },
          onerror: () => reject(new Error('Erro de rede ao consultar itemDB')),
          ontimeout: () => reject(new Error('Timeout ao consultar itemDB')),
        });
      } else {
        fetch(url).then((r) => r.text()).then(resolve).catch(reject);
      }
    });
  }

  async function loadCreativeContestPrizes() {
    try {
      const cachedRaw = readStorage(PRIZE_LIST_CACHE_KEY, '');
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && Array.isArray(cached.items) && Date.now() - cached.ts < PRIZE_LIST_TTL_MS) {
          return new Map(cached.items.map((it) => [it.name.toLowerCase(), it]));
        }
      }
    } catch {}

    const html = await gmGetHtml(PRIZE_LIST_URL);
    const normalized = html.replace(/\\"/g, '"');
    const re = /"internal_id":\d+,"item_id":(?:\d+|null),"name":"([^"]+)","slug":"([^"]+)","image":\{"url":"([^"]+)"/g;
    const map = new Map();
    let m;
    while ((m = re.exec(normalized)) !== null) {
      const name = m[1].trim();
      const slug = m[2].trim();
      const image = m[3].trim();
      if (name && slug && !map.has(name.toLowerCase())) {
        map.set(name.toLowerCase(), { name, slug, image });
      }
    }

    if (map.size > 0) {
      try {
        writeStorage(
          PRIZE_LIST_CACHE_KEY,
          JSON.stringify({ ts: Date.now(), items: Array.from(map.values()) })
        );
      } catch {}
    }
    return map;
  }

  function detectNeopetsUsername() {
    try {
      if (typeof window.appInsightsUserName === 'string' && window.appInsightsUserName) {
        return window.appInsightsUserName.trim();
      }
    } catch {}
    const link = document.querySelector('.nav-profile-dropdown-text a[href*="user="]');
    if (link) {
      const m = link.getAttribute('href').match(/user=([^&]+)/i);
      if (m) return decodeURIComponent(m[1]).trim();
    }
    return '';
  }

  async function loadCalendarRounds(siteUrl) {
    try {
      const data = await gmRequest('GET', `${siteUrl}/data/calendar.json`);
      if (Array.isArray(data?.rounds)) return data.rounds;
    } catch {}
    try {
      const data = await gmRequest('GET', `${siteUrl}/api/calendar`);
      if (Array.isArray(data?.rounds)) return data.rounds;
    } catch {}
    return [];
  }

  function openPrizeSubmitModal({ name, slug, image }) {
    const existing = document.getElementById('cosmo-ag-prize-modal');
    if (existing) existing.remove();

    const siteUrl = getSiteUrl();
    const itemdbUrl = `https://itemdb.com.br/item/${encodeURIComponent(slug)}`;
    const detectedUser = detectNeopetsUsername();

    const overlay = document.createElement('div');
    overlay.id = 'cosmo-ag-prize-modal';
    overlay.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:100000',
      'background:rgba(10,4,20,0.72)',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:16px',
      'font-family:system-ui,-apple-system,sans-serif',
    ].join(';');

    overlay.innerHTML = `
      <div style="width:100%;max-width:410px;border-radius:16px;background:linear-gradient(160deg,#1a0a2e,#2d1b4e);border:1px solid rgba(245,158,11,0.55);box-shadow:0 16px 40px rgba(0,0,0,0.6);color:#fef3c7;padding:18px 20px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <strong style="font-size:15px;color:#fcd34d;">🏆 Adicionar Prêmio ao Cosmo Archive</strong>
          <button type="button" id="cosmo-prize-close" style="background:none;border:none;color:#cbd5e1;font-size:18px;cursor:pointer;">✕</button>
        </div>
        <div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.06);margin-bottom:10px;">
          ${image ? `<img src="${image}" alt="" style="width:44px;height:44px;border-radius:8px;background:#fff;object-fit:contain;" />` : ''}
          <div style="min-width:0;flex:1;">
            <div style="font-weight:700;font-size:13px;color:#fde68a;">${name}</div>
            <a href="${itemdbUrl}" target="_blank" rel="noreferrer" style="font-size:11px;color:#c4b5fd;text-decoration:underline;">Ver no itemDB ↗</a>
          </div>
        </div>
        <p style="margin:0 0 10px;font-size:11px;line-height:1.45;color:#e9d5ff;background:rgba(139,92,246,0.16);padding:7px 9px;border-radius:8px;">
          Este item faz parte da lista oficial <strong>Creative Contest Prizes</strong>. Preencha os dados abaixo para registrar direto na aba <strong>Prêmios</strong> do Cosmo AG Archive (mesmo envio do cadastro manual).
        </p>
        <form id="cosmo-prize-form" style="display:flex;flex-direction:column;gap:8px;">
          <label style="font-size:11px;color:#fde68a;">
            Username do Neopets *
            <input id="cosmo-prize-user" type="text" required value="${detectedUser}" placeholder="ex: cosmonauta" style="width:100%;box-sizing:border-box;margin-top:3px;padding:7px 9px;border-radius:8px;border:1px solid rgba(245,158,11,0.35);background:rgba(15,6,28,0.85);color:#fff;font-size:12px;" />
          </label>
          <label style="font-size:11px;color:#fde68a;">
            Rodada do mês (calendário)
            <select id="cosmo-prize-round-select" style="width:100%;box-sizing:border-box;margin-top:3px;padding:7px 9px;border-radius:8px;border:1px solid rgba(245,158,11,0.35);background:rgba(15,6,28,0.95);color:#fff;font-size:12px;">
              <option value="__manual__">Carregando rodadas do mês...</option>
            </select>
          </label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <label id="cosmo-prize-date-wrap" style="font-size:11px;color:#fde68a;">
              Data manual (opcional)
              <input id="cosmo-prize-date" type="date" style="width:100%;box-sizing:border-box;margin-top:3px;padding:7px 9px;border-radius:8px;border:1px solid rgba(245,158,11,0.35);background:rgba(15,6,28,0.85);color:#fff;font-size:12px;" />
            </label>
            <label style="font-size:11px;color:#fde68a;">
              Página # (opcional)
              <input id="cosmo-prize-page" type="number" placeholder="ex: 4220" style="width:100%;box-sizing:border-box;margin-top:3px;padding:7px 9px;border-radius:8px;border:1px solid rgba(245,158,11,0.35);background:rgba(15,6,28,0.85);color:#fff;font-size:12px;" />
            </label>
          </div>
          <label style="font-size:11px;color:#fde68a;">
            Observações (opcional)
            <input id="cosmo-prize-notes" type="text" placeholder="ex: Ganhei no Dia de Aisha!" style="width:100%;box-sizing:border-box;margin-top:3px;padding:7px 9px;border-radius:8px;border:1px solid rgba(245,158,11,0.35);background:rgba(15,6,28,0.85);color:#fff;font-size:12px;" />
          </label>
          <button id="cosmo-prize-submit" type="submit" style="margin-top:4px;padding:9px 12px;border:none;border-radius:9px;background:linear-gradient(135deg,#f59e0b,#d97706);color:#1a0a2e;font-weight:800;font-size:12px;cursor:pointer;">
            Salvar Prêmio no Cosmo Archive
          </button>
        </form>
        <div id="cosmo-prize-status" style="margin-top:8px;font-size:11px;color:#e9d5ff;line-height:1.4;"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) overlay.remove();
    });
    overlay.querySelector('#cosmo-prize-close').addEventListener('click', () => overlay.remove());

    const form = overlay.querySelector('#cosmo-prize-form');
    const submitBtn = overlay.querySelector('#cosmo-prize-submit');
    const statusEl = overlay.querySelector('#cosmo-prize-status');
    const roundSelect = overlay.querySelector('#cosmo-prize-round-select');
    const dateWrap = overlay.querySelector('#cosmo-prize-date-wrap');
    const dateInput = overlay.querySelector('#cosmo-prize-date');

    const syncDateVisibility = () => {
      const isManual = roundSelect.value === '__manual__';
      dateWrap.style.display = isManual ? 'block' : 'none';
    };
    roundSelect.addEventListener('change', syncDateVisibility);

    loadCalendarRounds(siteUrl).then((allRounds) => {
      const now = new Date();
      const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      let monthRounds = allRounds.filter((r) => String(r.date || '').startsWith(currentMonth));

      // If current month has no rounds yet (e.g. end of Dec before Jan 2027), show next available month
      if (monthRounds.length === 0 && allRounds.length > 0) {
        const upcoming = allRounds.find((r) => r.date >= currentMonth) || allRounds[allRounds.length - 1];
        const targetMonth = String(upcoming.date || '').slice(0, 7);
        monthRounds = allRounds.filter((r) => String(r.date || '').startsWith(targetMonth));
      }

      roundSelect.innerHTML = '';
      if (monthRounds.length > 0) {
        const emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.textContent = 'Selecione a rodada do mês (opcional)...';
        roundSelect.appendChild(emptyOpt);

        for (const r of monthRounds) {
          const opt = document.createElement('option');
          opt.value = r.date;
          opt.textContent = `${r.date} — ${r.theme}`;
          roundSelect.appendChild(opt);
        }
      }
      const manualOpt = document.createElement('option');
      manualOpt.value = '__manual__';
      manualOpt.textContent = 'Outra data (digitar manualmente)...';
      roundSelect.appendChild(manualOpt);
      if (monthRounds.length === 0) {
        roundSelect.value = '__manual__';
      }
      syncDateVisibility();
    });

    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const username = overlay.querySelector('#cosmo-prize-user').value.trim();
      const roundDate =
        roundSelect.value === '__manual__'
          ? dateInput.value.trim()
          : roundSelect.value.trim();
      const pageRaw = overlay.querySelector('#cosmo-prize-page').value.trim();
      const notes = overlay.querySelector('#cosmo-prize-notes').value.trim();

      if (!username) return;

      submitBtn.disabled = true;
      submitBtn.textContent = 'Buscando valor no itemDB...';
      statusEl.textContent = '';

      let itemPrice = undefined;
      try {
        const lookup = await gmRequest(
          'GET',
          `${siteUrl}/api/itemdb-search?q=${encodeURIComponent(name)}`
        );
        const first = Array.isArray(lookup?.items) ? lookup.items[0] : null;
        if (first && first.price !== null && first.price !== undefined) {
          itemPrice = Number(first.price);
        }
      } catch {}

      submitBtn.textContent = 'Enviando para o Cosmo Archive...';
      try {
        await gmRequest('POST', `${siteUrl}/api/prizes`, {
          username,
          roundDate,
          page: pageRaw ? Number(pageRaw) : null,
          itemName: name,
          itemSlug: slug,
          itemImage: image,
          itemPrice,
          itemdbUrl,
          notes,
        });
        statusEl.innerHTML = `✅ Prêmio salvo com sucesso! <a href="${siteUrl}/premios" target="_blank" rel="noreferrer" style="color:#fcd34d;text-decoration:underline;">Abrir aba Prêmios ↗</a>`;
        submitBtn.textContent = 'Salvo!';
      } catch (err) {
        statusEl.textContent = `❌ ${err.message}`;
        submitBtn.disabled = false;
        submitBtn.textContent = 'Salvar Prêmio no Cosmo Archive';
      }
    });
  }

  function injectInventoryStyles() {
    if (document.getElementById('cosmo-ag-inv-styles')) return;
    const style = document.createElement('style');
    style.id = 'cosmo-ag-inv-styles';
    style.textContent = `
      .cosmo-ag-prize-btn {
        display: inline-block;
        margin-top: 4px;
        padding: 3px 7px;
        border-radius: 6px;
        border: 1px solid rgba(245, 158, 11, 0.75);
        background: linear-gradient(135deg, #2d1b4e, #1a0a2e);
        color: #fcd34d;
        font-size: 10px;
        font-weight: 700;
        cursor: pointer;
        line-height: 1.2;
      }
      .cosmo-ag-prize-btn:hover {
        background: linear-gradient(135deg, #f59e0b, #d97706);
        color: #1a0a2e;
      }
    `;
    document.head.appendChild(style);
  }

  function scanInventoryItems(prizeMap) {
    const container = document.getElementById('invDisplay');
    if (!container || prizeMap.size === 0) return;

    const cards = container.querySelectorAll('.item-subname, [data-itemname], [data-name]');
    const seenContainers = new Set();

    cards.forEach((node) => {
      const card =
        node.closest('.item-subname')?.parentElement ||
        node.closest('[data-itemname]') ||
        node.closest('[data-name]') ||
        node;

      if (!card || seenContainers.has(card)) return;
      seenContainers.add(card);

      if (card.querySelector('.cosmo-ag-prize-btn')) return;

      const rawName = (
        card.getAttribute('data-itemname') ||
        card.getAttribute('data-name') ||
        node.getAttribute('data-itemname') ||
        node.getAttribute('data-name') ||
        node.textContent ||
        ''
      ).trim();

      if (!rawName) return;
      const match = prizeMap.get(rawName.toLowerCase());
      if (!match) return;

      const imgEl = card.querySelector('img');
      let imgUrl = imgEl ? imgEl.src : '';
      if (!imgUrl) {
        const bgEl = card.querySelector('[style*="background-image"]');
        const bgStyle = bgEl ? bgEl.style.backgroundImage : '';
        const bgMatch = bgStyle.match(/url\(["']?([^"')]+)["']?\)/i);
        if (bgMatch) imgUrl = bgMatch[1];
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cosmo-ag-prize-btn';
      btn.textContent = '🏆 Prêmio AG';
      btn.title = 'Item da lista Creative Contest Prizes — clique para cadastrar no Cosmo AG Archive';
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openPrizeSubmitModal({
          name: match.name,
          slug: match.slug,
          image: imgUrl || match.image || '',
        });
      });

      card.appendChild(btn);
    });
  }

  async function initInventoryPrizeHelper() {
    injectInventoryStyles();
    let prizeMap = new Map();
    try {
      prizeMap = await loadCreativeContestPrizes();
    } catch {
      return;
    }

    const runScan = () => scanInventoryItems(prizeMap);
    runScan();

    const invDisplay = document.getElementById('invDisplay');
    if (invDisplay) {
      const observer = new MutationObserver(() => runScan());
      observer.observe(invDisplay, { childList: true, subtree: true });
    }
  }

  if (window.location.pathname.includes('/inventory.phtml')) {
    initInventoryPrizeHelper();
  } else {
    createPanel();
  }
})();
