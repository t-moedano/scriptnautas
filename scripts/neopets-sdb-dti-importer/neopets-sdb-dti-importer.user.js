// ==UserScript==
// @name         Neopets: SDB Wearables -> Dress to Impress Importer
// @namespace    https://github.com/t-moedano/scriptnautas
// @license      GPL-3.0
// @version      1.0.0
// @description  Coleta todos os itens wearable (NP e NC) do Safety Deposit Box e importa diretamente para suas listas do Dress to Impress (DTI).
// @author       t-moedano
// @match        https://www.neopets.com/safetydeposit.phtml*
// @match        https://impress.openneo.net/import/closet/pages/*/new*
// @match        https://impress.openneo.net/import/gallery/pages/*/new*
// @match        https://impress.openneo.net/user/*/closet*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=impress.openneo.net
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_setClipboard
// @grant        unsafeWindow
// @updateURL    https://raw.githubusercontent.com/t-moedano/scriptnautas/main/scripts/neopets-sdb-dti-importer/neopets-sdb-dti-importer.user.js
// @downloadURL  https://raw.githubusercontent.com/t-moedano/scriptnautas/main/scripts/neopets-sdb-dti-importer/neopets-sdb-dti-importer.user.js
// @supportURL   https://github.com/t-moedano/scriptnautas/issues
// @homepageURL  https://github.com/t-moedano/scriptnautas
// ==/UserScript==

(function () {
  "use strict";

  const STORAGE_KEY = "sdb_dti_wearables_payload";
  const SDB_API_URL = "/np-templates/ajax/safetydeposit/get-items.php";
  const DTI_IMPORT_URL = "https://impress.openneo.net/import/closet/pages/1/new";
  const DTI_IMPORT_POST = "/import/closet/pages/1";
  const SDB_PER_PAGE = 150;
  const SDB_DELAY_MS = 250;
  const DTI_CHUNK_SIZE = 50;
  const DTI_DELAY_MS = 400;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function escapeHtml(str) {
    return String(str ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  function loadStoredPayload() {
    try {
      const raw = GM_getValue(STORAGE_KEY, "");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.items)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function saveStoredPayload(payload) {
    GM_setValue(STORAGE_KEY, JSON.stringify(payload));
  }

  function clearStoredPayload() {
    GM_deleteValue(STORAGE_KEY);
  }

  function buildDtiClosetJson(items) {
    return JSON.stringify({
      items: items.map((item) => ({
        obj_info_id: item.obj_info_id,
        id: item.obj_info_id,
        obj_name: item.obj_name,
        name: item.obj_name,
        amount: item.amount || 1,
        quantity: item.amount || 1,
        obj_filename: item.obj_filename || "",
      })),
    });
  }

  function injectSharedStyles() {
    if (document.getElementById("sn-sdb-dti-styles")) return;
    const style = document.createElement("style");
    style.id = "sn-sdb-dti-styles";
    style.textContent = `
      .sn-dti-card {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #ffffff;
        border: 2px solid #d9822b;
        border-radius: 10px;
        padding: 14px 18px;
        margin: 14px auto;
        max-width: 920px;
        box-shadow: 0 3px 10px rgba(0, 0, 0, 0.08);
        color: #2b2b2b;
        box-sizing: border-box;
      }
      .sn-dti-card--dti {
        border-color: #4c6ef5;
        max-width: 760px;
      }
      .sn-dti-header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 10px;
      }
      .sn-dti-title {
        font-size: 16px;
        font-weight: 700;
        margin: 0;
        color: #222;
      }
      .sn-dti-badge {
        display: inline-block;
        font-size: 12px;
        font-weight: 600;
        padding: 3px 9px;
        border-radius: 999px;
        background: #fff3e0;
        color: #a85600;
        border: 1px solid #f0c080;
      }
      .sn-dti-card--dti .sn-dti-badge {
        background: #edf2ff;
        color: #364fc7;
        border-color: #bac8ff;
      }
      .sn-dti-controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
      }
      .sn-dti-select {
        padding: 7px 10px;
        border: 1px solid #c5c5c5;
        border-radius: 6px;
        font-size: 14px;
        background: #fff;
        color: #222;
      }
      .sn-dti-btn {
        appearance: none;
        border: none;
        border-radius: 6px;
        padding: 8px 14px;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
        transition: opacity 0.15s ease, transform 0.05s ease;
        text-decoration: none;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .sn-dti-btn:active {
        transform: translateY(1px);
      }
      .sn-dti-btn:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }
      .sn-dti-btn--primary {
        background: #e67e22;
        color: #fff;
      }
      .sn-dti-card--dti .sn-dti-btn--primary {
        background: #4263eb;
      }
      .sn-dti-btn--success {
        background: #2f9e44;
        color: #fff;
      }
      .sn-dti-btn--secondary {
        background: #f1f3f5;
        color: #333;
        border: 1px solid #ced4da;
      }
      .sn-dti-btn--danger {
        background: #fff5f5;
        color: #c92a2a;
        border: 1px solid #ffa8a8;
      }
      .sn-dti-status {
        margin-top: 10px;
        font-size: 13px;
        line-height: 1.45;
        color: #444;
      }
      .sn-dti-status--error {
        color: #c92a2a;
        font-weight: 600;
      }
      .sn-dti-status--success {
        color: #2b8a3e;
        font-weight: 600;
      }
      .sn-dti-progress-wrap {
        margin-top: 8px;
        height: 8px;
        background: #e9ecef;
        border-radius: 999px;
        overflow: hidden;
        display: none;
      }
      .sn-dti-progress-bar {
        height: 100%;
        width: 0%;
        background: #e67e22;
        transition: width 0.2s ease;
      }
      .sn-dti-card--dti .sn-dti-progress-bar {
        background: #4263eb;
      }
    `;
    document.head.appendChild(style);
  }

  /* ======================================================================
   * PARTE 1: Neopets Safety Deposit Box (SDB)
   * ==================================================================== */
  function getSdbRefCk() {
    try {
      const win = typeof unsafeWindow !== "undefined" ? unsafeWindow : window;
      if (win.__sdbData && win.__sdbData.refCk) {
        return win.__sdbData.refCk;
      }
    } catch {
      // ignore and fallback to script regex
    }

    const scripts = document.querySelectorAll("script");
    for (const s of scripts) {
      const text = s.textContent || "";
      const match = text.match(/"refCk"\s*:\s*"([a-f0-9]+)"/i);
      if (match) return match[1];
    }
    return "";
  }

  async function fetchSdbWearablesPage(refCk, pool, page) {
    const resp = await fetch(SDB_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-requested-with": "XMLHttpRequest",
      },
      credentials: "same-origin",
      body: JSON.stringify({
        page,
        per_page: SDB_PER_PAGE,
        search: "",
        category: "wearables",
        sort: "name_asc",
        rarity_min: null,
        rarity_max: null,
        view_filter: pool,
        _ref_ck: refCk,
      }),
    });

    if (!resp.ok) {
      throw new Error(`Erro HTTP ${resp.status} ao consultar o SDB.`);
    }

    const data = await resp.json();
    if (!data || !data.success || !data.data) {
      throw new Error(data?.message || "Resposta inválida do SDB.");
    }

    return data.data;
  }

  function initSdbPage() {
    injectSharedStyles();

    const vueApp = document.getElementById("sdb-vue-app");
    if (!vueApp || !vueApp.parentElement) return;

    const card = document.createElement("div");
    card.className = "sn-dti-card";
    card.id = "sn-sdb-dti-card";

    const existing = loadStoredPayload();
    const existingBadge = existing
      ? `${existing.items.length} wearables salvos`
      : "Pronto para coletar";

    card.innerHTML = `
      <div class="sn-dti-header">
        <h2 class="sn-dti-title">👗 Exportar Wearables do SDB para o Dress to Impress</h2>
        <span class="sn-dti-badge" id="sn-sdb-badge">${escapeHtml(existingBadge)}</span>
      </div>
      <div class="sn-dti-controls">
        <select id="sn-sdb-pool" class="sn-dti-select" aria-label="Tipo de itens">
          <option value="both">NP + NC (Todos os Wearables)</option>
          <option value="np">Apenas NP</option>
          <option value="nc">Apenas NC</option>
        </select>
        <button type="button" id="sn-sdb-fetch-btn" class="sn-dti-btn sn-dti-btn--primary">
          📦 Coletar Wearables do SDB
        </button>
        <a href="${DTI_IMPORT_URL}" target="_blank" rel="noopener" id="sn-sdb-open-dti"
           class="sn-dti-btn sn-dti-btn--success" style="${existing ? "" : "display:none;"}">
          🚀 Abrir DTI para Importar
        </a>
        <button type="button" id="sn-sdb-copy-btn" class="sn-dti-btn sn-dti-btn--secondary"
                style="${existing ? "" : "display:none;"}">
          📋 Copiar JSON
        </button>
      </div>
      <div class="sn-dti-progress-wrap" id="sn-sdb-progress-wrap">
        <div class="sn-dti-progress-bar" id="sn-sdb-progress-bar"></div>
      </div>
      <div class="sn-dti-status" id="sn-sdb-status">
        ${
          existing
            ? `Última coleta: <strong>${existing.items.length}</strong> itens wearable (${existing.counts.np} NP, ${existing.counts.nc} NC). Clique em <strong>Abrir DTI para Importar</strong> para enviar à sua lista.`
            : `Selecione NP/NC e clique em <strong>Coletar Wearables do SDB</strong>. O script busca todas as páginas automaticamente via API do SDB.`
        }
      </div>
    `;

    // Inserido antes do #sdb-vue-app para o Vue não sobrescrever o card
    vueApp.parentElement.insertBefore(card, vueApp);

    const poolSelect = document.getElementById("sn-sdb-pool");
    const fetchBtn = document.getElementById("sn-sdb-fetch-btn");
    const openDtiLink = document.getElementById("sn-sdb-open-dti");
    const copyBtn = document.getElementById("sn-sdb-copy-btn");
    const badgeEl = document.getElementById("sn-sdb-badge");
    const statusEl = document.getElementById("sn-sdb-status");
    const progressWrap = document.getElementById("sn-sdb-progress-wrap");
    const progressBar = document.getElementById("sn-sdb-progress-bar");

    const setStatus = (html, type = "") => {
      statusEl.className = "sn-dti-status" + (type ? ` sn-dti-status--${type}` : "");
      statusEl.innerHTML = html;
    };

    const setProgress = (pct) => {
      progressWrap.style.display = "block";
      progressBar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    };

    fetchBtn.addEventListener("click", async () => {
      const refCk = getSdbRefCk();
      if (!refCk) {
        setStatus("Não foi possível encontrar o token <code>refCk</code> do SDB. Recarregue a página e tente novamente.", "error");
        return;
      }

      const poolChoice = poolSelect.value;
      const pools = poolChoice === "both" ? ["np", "nc"] : [poolChoice];

      fetchBtn.disabled = true;
      poolSelect.disabled = true;
      openDtiLink.style.display = "none";
      copyBtn.style.display = "none";
      setProgress(2);

      const itemsById = new Map();
      const counts = { np: 0, nc: 0 };

      try {
        for (let pIdx = 0; pIdx < pools.length; pIdx++) {
          const pool = pools[pIdx];
          const poolLabel = pool.toUpperCase();

          setStatus(`Consultando wearables ${poolLabel} (página 1)...`);
          const firstPage = await fetchSdbWearablesPage(refCk, pool, 1);
          const totalPages = firstPage.pagination?.total_pages || 1;
          const totalItems = firstPage.pagination?.total_items || 0;

          const addItems = (list) => {
            for (const item of list || []) {
              if (!item || !item.obj_info_id) continue;
              const prev = itemsById.get(item.obj_info_id);
              if (prev) {
                prev.amount = Math.max(prev.amount, item.amount || 1);
              } else {
                itemsById.set(item.obj_info_id, {
                  obj_info_id: item.obj_info_id,
                  obj_name: item.obj_name,
                  amount: item.amount || 1,
                  obj_filename: item.obj_filename || "",
                  is_nc: pool === "nc" || !!item.is_nc,
                });
                counts[pool]++;
              }
            }
          };

          addItems(firstPage.items);

          for (let page = 2; page <= totalPages; page++) {
            await sleep(SDB_DELAY_MS);
            const poolBase = (pIdx / pools.length) * 100;
            const poolSpan = 100 / pools.length;
            setProgress(poolBase + (page / totalPages) * poolSpan);
            setStatus(`Consultando wearables ${poolLabel}: página ${page} de ${totalPages} (${totalItems} itens)...`);

            const pageData = await fetchSdbWearablesPage(refCk, pool, page);
            addItems(pageData.items);
          }

          setProgress(((pIdx + 1) / pools.length) * 100);
        }

        const collectedItems = Array.from(itemsById.values());
        if (collectedItems.length === 0) {
          badgeEl.textContent = "0 wearables";
          setStatus("Nenhum item wearable foi encontrado no seu SDB para o filtro selecionado.");
          return;
        }

        const payload = {
          collectedAt: new Date().toISOString(),
          pools,
          counts: {
            np: counts.np,
            nc: counts.nc,
            total: collectedItems.length,
          },
          items: collectedItems,
        };
        saveStoredPayload(payload);

        badgeEl.textContent = `${collectedItems.length} wearables prontos`;
        openDtiLink.style.display = "inline-flex";
        copyBtn.style.display = "inline-flex";
        setStatus(
          `✅ Coleta concluída! <strong>${collectedItems.length}</strong> wearables encontrados (${counts.np} NP, ${counts.nc} NC). Clique em <strong>Abrir DTI para Importar</strong>.`,
          "success"
        );
      } catch (err) {
        console.error("[SDB->DTI]", err);
        setStatus(`Erro durante a coleta: ${escapeHtml(err.message)}`, "error");
      } finally {
        fetchBtn.disabled = false;
        poolSelect.disabled = false;
      }
    });

    copyBtn.addEventListener("click", () => {
      const payload = loadStoredPayload();
      if (!payload || !payload.items.length) return;
      const jsonText = buildDtiClosetJson(payload.items);
      if (typeof GM_setClipboard === "function") {
        GM_setClipboard(jsonText, "text");
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(jsonText);
      }
      setStatus(`📋 JSON com <strong>${payload.items.length}</strong> itens copiado para a área de transferência!`, "success");
    });
  }

  /* ======================================================================
   * PARTE 2: Dress to Impress (DTI)
   * ==================================================================== */
  function getDtiCsrfToken() {
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (meta && meta.content) return meta.content;
    const input = document.querySelector('input[name="authenticity_token"]');
    return input ? input.value : "";
  }

  function isDtiSignedIn() {
    const meta = document.querySelector('meta[name="user-signed-in"]');
    return meta ? meta.content === "true" : true;
  }

  function getDtiListOptions() {
    const select =
      document.getElementById("neopets_page_import_task_list_id") ||
      document.querySelector(".bulk-actions-move-all select[name='list_id']");

    if (select && select.options.length > 0) {
      return Array.from(select.options).map((opt) => ({
        value: opt.value,
        label: opt.textContent.trim(),
      }));
    }

    return [
      { value: "true", label: "Itens que você possui" },
      { value: "false", label: "Itens que você deseja" },
    ];
  }

  function getDtiUserClosetUrl() {
    const link = document.getElementById("userbar-items-link");
    return link ? link.getAttribute("href") : "/";
  }

  async function postDtiImportChunk(itemsChunk, listId, csrfToken) {
    const formData = new URLSearchParams();
    formData.append("authenticity_token", csrfToken);
    formData.append("neopets_page[source]", buildDtiClosetJson(itemsChunk));
    formData.append("neopets_page_import_task[list_id]", listId);

    const resp = await fetch(DTI_IMPORT_POST, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "X-CSRF-Token": csrfToken,
      },
      body: formData.toString(),
      credentials: "same-origin",
    });

    if (!resp.ok) {
      throw new Error(`O Dress to Impress retornou HTTP ${resp.status}.`);
    }

    const html = await resp.text();
    const doc = new DOMParser().parseFromString(html, "text/html");

    // Se o Rails re-renderizou o formulário com erro em vez de avançar/redirecionar:
    const alertEl = doc.querySelector(".alert, .flash.alert, #error_explanation, .error");
    if (doc.getElementById("closet-page-form") && alertEl) {
      throw new Error(alertEl.textContent.trim() || "O Dress to Impress não conseguiu ler os dados enviados.");
    }
  }

  function initDtiPage() {
    injectSharedStyles();

    const container = document.getElementById("container") || document.body;
    const titleEl = document.getElementById("title");
    const payload = loadStoredPayload();

    const card = document.createElement("div");
    card.className = "sn-dti-card sn-dti-card--dti";
    card.id = "sn-dti-import-card";

    if (!payload || !payload.items.length) {
      card.innerHTML = `
        <div class="sn-dti-header">
          <h2 class="sn-dti-title">👗 Importador de Wearables do SDB</h2>
          <span class="sn-dti-badge">Nenhum item coletado</span>
        </div>
        <div class="sn-dti-status">
          Nenhum wearable do SDB foi coletado ainda. Abra o
          <a href="https://www.neopets.com/safetydeposit.phtml" target="_blank" rel="noopener">Safety Deposit Box</a>
          e clique em <strong>Coletar Wearables do SDB</strong>.
        </div>
      `;
    } else if (!isDtiSignedIn()) {
      card.innerHTML = `
        <div class="sn-dti-header">
          <h2 class="sn-dti-title">👗 Importador de Wearables do SDB</h2>
          <span class="sn-dti-badge">${payload.items.length} wearables prontos</span>
        </div>
        <div class="sn-dti-status sn-dti-status--error">
          Faça login na sua conta do Dress to Impress antes de importar os ${payload.items.length} itens do SDB.
        </div>
      `;
    } else {
      const lists = getDtiListOptions();
      const listOptionsHtml = lists
        .map((l) => `<option value="${escapeHtml(l.value)}">${escapeHtml(l.label)}</option>`)
        .join("");

      const hasSourceTextarea = !!document.getElementById("neopets_page_source");

      card.innerHTML = `
        <div class="sn-dti-header">
          <h2 class="sn-dti-title">👗 Importar Wearables do SDB</h2>
          <span class="sn-dti-badge">${payload.items.length} itens prontos (${payload.counts.np} NP, ${payload.counts.nc} NC)</span>
        </div>
        <div class="sn-dti-controls">
          <select id="sn-dti-list" class="sn-dti-select" aria-label="Lista de destino">
            ${listOptionsHtml}
          </select>
          <button type="button" id="sn-dti-import-btn" class="sn-dti-btn sn-dti-btn--primary">
            ⬆️ Importar ${payload.items.length} itens agora
          </button>
          ${
            hasSourceTextarea
              ? `<button type="button" id="sn-dti-fill-btn" class="sn-dti-btn sn-dti-btn--secondary">📝 Preencher caixa abaixo</button>`
              : ""
          }
          <button type="button" id="sn-dti-clear-btn" class="sn-dti-btn sn-dti-btn--danger">
            🗑️ Limpar cache
          </button>
        </div>
        <div class="sn-dti-progress-wrap" id="sn-dti-progress-wrap">
          <div class="sn-dti-progress-bar" id="sn-dti-progress-bar"></div>
        </div>
        <div class="sn-dti-status" id="sn-dti-status">
          Escolha a lista de destino e clique em <strong>Importar ${payload.items.length} itens agora</strong>. Os itens serão enviados em lotes de ${DTI_CHUNK_SIZE}.
        </div>
      `;
    }

    if (titleEl && titleEl.parentElement) {
      titleEl.parentElement.insertBefore(card, titleEl.nextSibling);
    } else {
      container.prepend(card);
    }

    const importBtn = document.getElementById("sn-dti-import-btn");
    const fillBtn = document.getElementById("sn-dti-fill-btn");
    const clearBtn = document.getElementById("sn-dti-clear-btn");
    const listSelect = document.getElementById("sn-dti-list");
    const statusEl = document.getElementById("sn-dti-status");
    const progressWrap = document.getElementById("sn-dti-progress-wrap");
    const progressBar = document.getElementById("sn-dti-progress-bar");

    if (fillBtn) {
      fillBtn.addEventListener("click", () => {
        const textarea = document.getElementById("neopets_page_source");
        if (!textarea) return;
        textarea.value = buildDtiClosetJson(payload.items);
        statusEl.className = "sn-dti-status sn-dti-status--success";
        statusEl.textContent = `Caixa preenchida com ${payload.items.length} itens! Agora você pode clicar em "Importar itens" abaixo.`;
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        clearStoredPayload();
        card.remove();
        initDtiPage();
      });
    }

    if (importBtn) {
      importBtn.addEventListener("click", async () => {
        const csrfToken = getDtiCsrfToken();
        if (!csrfToken) {
          statusEl.className = "sn-dti-status sn-dti-status--error";
          statusEl.textContent = "Token CSRF do DTI não encontrado. Recarregue a página e tente novamente.";
          return;
        }

        const listId = listSelect.value;
        const items = payload.items;
        const totalChunks = Math.ceil(items.length / DTI_CHUNK_SIZE);

        importBtn.disabled = true;
        listSelect.disabled = true;
        if (fillBtn) fillBtn.disabled = true;
        if (clearBtn) clearBtn.disabled = true;

        progressWrap.style.display = "block";
        progressBar.style.width = "5%";

        try {
          for (let i = 0; i < totalChunks; i++) {
            const start = i * DTI_CHUNK_SIZE;
            const chunk = items.slice(start, start + DTI_CHUNK_SIZE);
            const sentCount = Math.min(start + chunk.length, items.length);

            statusEl.className = "sn-dti-status";
            statusEl.textContent = `Importando lote ${i + 1} de ${totalChunks} (${sentCount}/${items.length} itens)...`;

            await postDtiImportChunk(chunk, listId, csrfToken);
            progressBar.style.width = `${Math.round(((i + 1) / totalChunks) * 100)}%`;

            if (i + 1 < totalChunks) {
              await sleep(DTI_DELAY_MS);
            }
          }

          const closetUrl = getDtiUserClosetUrl();
          statusEl.className = "sn-dti-status sn-dti-status--success";
          statusEl.innerHTML = `✅ Importação concluída! <strong>${items.length}</strong> wearables enviados. <a href="${escapeHtml(closetUrl)}">Ver meus itens no DTI</a>`;
        } catch (err) {
          console.error("[SDB->DTI]", err);
          statusEl.className = "sn-dti-status sn-dti-status--error";
          statusEl.textContent = `Erro na importação: ${err.message}`;
        } finally {
          importBtn.disabled = false;
          listSelect.disabled = false;
          if (fillBtn) fillBtn.disabled = false;
          if (clearBtn) clearBtn.disabled = false;
        }
      });
    }
  }

  /* ======================================================================
   * Bootstrap
   * ==================================================================== */
  const host = location.hostname;
  if (host.endsWith("neopets.com") && location.pathname.includes("safetydeposit.phtml")) {
    initSdbPage();
  } else if (host === "impress.openneo.net") {
    initDtiPage();
  }
})();
