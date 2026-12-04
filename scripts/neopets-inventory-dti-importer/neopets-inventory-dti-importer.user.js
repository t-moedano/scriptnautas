// ==UserScript==
// @name         Neopets: Inventory Wearables -> Dress to Impress Importer
// @namespace    https://github.com/t-moedano/scriptnautas
// @license      GPL-3.0
// @version      1.0.0
// @description  Coleta todos os itens wearable (NP e NC) do Inventário do Neopets e importa diretamente para suas listas do Dress to Impress (DTI).
// @author       t-moedano
// @match        https://www.neopets.com/inventory.phtml*
// @match        https://impress.openneo.net/import/closet/pages/*/new*
// @match        https://impress.openneo.net/import/gallery/pages/*/new*
// @match        https://impress.openneo.net/user/*/closet*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=impress.openneo.net
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_setClipboard
// @grant        unsafeWindow
// @updateURL    https://raw.githubusercontent.com/t-moedano/scriptnautas/main/scripts/neopets-inventory-dti-importer/neopets-inventory-dti-importer.user.js
// @downloadURL  https://raw.githubusercontent.com/t-moedano/scriptnautas/main/scripts/neopets-inventory-dti-importer/neopets-inventory-dti-importer.user.js
// @supportURL   https://github.com/t-moedano/scriptnautas/issues
// @homepageURL  https://github.com/t-moedano/scriptnautas
// ==/UserScript==

(function () {
  "use strict";

  const STORAGE_KEY = "inv_dti_wearables_payload";
  const DTI_IMPORT_URL = "https://impress.openneo.net/import/closet/pages/1/new";
  const DTI_IMPORT_POST = "/import/closet/pages/1";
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
      items: items.map((item) => {
        const entry = {
          obj_name: item.obj_name,
          name: item.obj_name,
          amount: item.amount || 1,
          quantity: item.amount || 1,
        };
        if (item.obj_info_id) {
          entry.obj_info_id = item.obj_info_id;
          entry.id = item.obj_info_id;
        }
        return entry;
      }),
    });
  }

  function injectSharedStyles() {
    if (document.getElementById("sn-inv-dti-styles")) return;
    const style = document.createElement("style");
    style.id = "sn-inv-dti-styles";
    style.textContent = `
      .sn-inv-card {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #ffffff;
        border: 2px solid #2b8a3e;
        border-radius: 10px;
        padding: 14px 18px;
        margin: 14px auto;
        max-width: 920px;
        box-shadow: 0 3px 10px rgba(0, 0, 0, 0.08);
        color: #2b2b2b;
        box-sizing: border-box;
      }
      .sn-inv-card--dti {
        border-color: #0ca678;
        max-width: 760px;
      }
      .sn-inv-header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 10px;
      }
      .sn-inv-title {
        font-size: 16px;
        font-weight: 700;
        margin: 0;
        color: #222;
      }
      .sn-inv-badge {
        display: inline-block;
        font-size: 12px;
        font-weight: 600;
        padding: 3px 9px;
        border-radius: 999px;
        background: #ebfbee;
        color: #2b8a3e;
        border: 1px solid #b2f2bb;
      }
      .sn-inv-card--dti .sn-inv-badge {
        background: #e6fcf5;
        color: #087f5b;
        border-color: #96f2d7;
      }
      .sn-inv-controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 10px;
      }
      .sn-inv-select {
        padding: 7px 10px;
        border: 1px solid #c5c5c5;
        border-radius: 6px;
        font-size: 14px;
        background: #fff;
        color: #222;
      }
      .sn-inv-btn {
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
      .sn-inv-btn:active {
        transform: translateY(1px);
      }
      .sn-inv-btn:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }
      .sn-inv-btn--primary {
        background: #2f9e44;
        color: #fff;
      }
      .sn-inv-card--dti .sn-inv-btn--primary {
        background: #0ca678;
      }
      .sn-inv-btn--success {
        background: #4263eb;
        color: #fff;
      }
      .sn-inv-btn--secondary {
        background: #f1f3f5;
        color: #333;
        border: 1px solid #ced4da;
      }
      .sn-inv-btn--danger {
        background: #fff5f5;
        color: #c92a2a;
        border: 1px solid #ffa8a8;
      }
      .sn-inv-status {
        margin-top: 10px;
        font-size: 13px;
        line-height: 1.45;
        color: #444;
      }
      .sn-inv-status--error {
        color: #c92a2a;
        font-weight: 600;
      }
      .sn-inv-status--success {
        color: #2b8a3e;
        font-weight: 600;
      }
      .sn-inv-progress-wrap {
        margin-top: 8px;
        height: 8px;
        background: #e9ecef;
        border-radius: 999px;
        overflow: hidden;
        display: none;
      }
      .sn-inv-progress-bar {
        height: 100%;
        width: 0%;
        background: #2f9e44;
        transition: width 0.2s ease;
      }
      .sn-inv-card--dti .sn-inv-progress-bar {
        background: #0ca678;
      }
    `;
    document.head.appendChild(style);
  }

  /* ======================================================================
   * PARTE 1: Neopets Inventory (/inventory.phtml)
   * ==================================================================== */
  function getJqActiveCount() {
    try {
      const win = typeof unsafeWindow !== "undefined" ? unsafeWindow : window;
      return win.jQuery ? win.jQuery.active || 0 : 0;
    } catch {
      return 0;
    }
  }

  async function waitForInventoryReady(timeoutMs = 5000) {
    // Aguarda um ciclo curto para o AJAX iniciar e depois espera concluir
    await sleep(180);
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (getJqActiveCount() === 0) {
        await sleep(150);
        if (getJqActiveCount() === 0) return;
      }
      await sleep(100);
    }
  }

  function readVisibleWearablesFromDom(isNc) {
    const invDisplay = document.getElementById("invDisplay");
    if (!invDisplay) return [];

    const cells = invDisplay.querySelectorAll(".item-img[data-itemname]");
    const collected = [];

    for (const cell of cells) {
      // Garante que pertence a uma aba/container visível
      const displayPane = cell.closest(".inv-display");
      if (displayPane && getComputedStyle(displayPane).display === "none") continue;
      if (cell.offsetParent === null) continue;

      const name = (cell.getAttribute("data-itemname") || "").trim();
      if (!name) continue;

      const rawId =
        cell.getAttribute("data-itemid") ||
        cell.getAttribute("data-item-id") ||
        cell.getAttribute("data-objinfo-id") ||
        "";
      const objInfoId = parseInt(rawId, 10) || 0;

      collected.push({
        obj_info_id: objInfoId,
        obj_name: name,
        is_nc: isNc,
      });
    }

    return collected;
  }

  function initInventoryPage() {
    injectSharedStyles();

    const tabsContainer = document.getElementById("tabs");
    const invDisplay = document.getElementById("invDisplay");
    if (!tabsContainer || !tabsContainer.parentElement || !invDisplay) return;

    const card = document.createElement("div");
    card.className = "sn-inv-card";
    card.id = "sn-inv-dti-card";

    const existing = loadStoredPayload();
    const existingBadge = existing
      ? `${existing.items.length} wearables salvos`
      : "Pronto para coletar";

    card.innerHTML = `
      <div class="sn-inv-header">
        <h2 class="sn-inv-title">🎒 Exportar Wearables do Inventário para o Dress to Impress</h2>
        <span class="sn-inv-badge" id="sn-inv-badge">${escapeHtml(existingBadge)}</span>
      </div>
      <div class="sn-inv-controls">
        <select id="sn-inv-pool" class="sn-inv-select" aria-label="Tipo de itens">
          <option value="both">NP + NC (Alterna entre as abas)</option>
          <option value="np">Apenas NP</option>
          <option value="nc">Apenas NC</option>
        </select>
        <button type="button" id="sn-inv-fetch-btn" class="sn-inv-btn sn-inv-btn--primary">
          🎒 Coletar Wearables do Inventário
        </button>
        <a href="${DTI_IMPORT_URL}" target="_blank" rel="noopener" id="sn-inv-open-dti"
           class="sn-inv-btn sn-inv-btn--success" style="${existing ? "" : "display:none;"}">
          🚀 Abrir DTI para Importar
        </a>
        <button type="button" id="sn-inv-copy-btn" class="sn-inv-btn sn-inv-btn--secondary"
                style="${existing ? "" : "display:none;"}">
          📋 Copiar JSON
        </button>
      </div>
      <div class="sn-inv-progress-wrap" id="sn-inv-progress-wrap">
        <div class="sn-inv-progress-bar" id="sn-inv-progress-bar"></div>
      </div>
      <div class="sn-inv-status" id="sn-inv-status">
        ${
          existing
            ? `Última coleta: <strong>${existing.items.length}</strong> itens wearable (${existing.counts.np} NP, ${existing.counts.nc} NC). Clique em <strong>Abrir DTI para Importar</strong> para enviar à sua lista.`
            : `Selecione NP/NC e clique em <strong>Coletar Wearables do Inventário</strong>. O script muda para a aba Wearables, alterna entre NP e NC e coleta as quantidades exatas.`
        }
      </div>
    `;

    tabsContainer.parentElement.insertBefore(card, tabsContainer);

    const poolSelect = document.getElementById("sn-inv-pool");
    const fetchBtn = document.getElementById("sn-inv-fetch-btn");
    const openDtiLink = document.getElementById("sn-inv-open-dti");
    const copyBtn = document.getElementById("sn-inv-copy-btn");
    const badgeEl = document.getElementById("sn-inv-badge");
    const statusEl = document.getElementById("sn-inv-status");
    const progressWrap = document.getElementById("sn-inv-progress-wrap");
    const progressBar = document.getElementById("sn-inv-progress-bar");

    const setStatus = (html, type = "") => {
      statusEl.className = "sn-inv-status" + (type ? ` sn-inv-status--${type}` : "");
      statusEl.innerHTML = html;
    };

    const setProgress = (pct) => {
      progressWrap.style.display = "block";
      progressBar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    };

    fetchBtn.addEventListener("click", async () => {
      const wearablesTab = document.querySelector('.inv-tab-label[data-tab="6"]');
      const npToggle = document.querySelector(".nptoggle");
      const stackToggle = document.getElementById("invStack");

      if (!wearablesTab || !npToggle) {
        setStatus("Não foi possível localizar as abas do inventário na página.", "error");
        return;
      }

      const poolChoice = poolSelect.value;
      const pools = poolChoice === "both" ? ["np", "nc"] : [poolChoice];

      const origType = invDisplay.getAttribute("data-type") || "np";
      const origAction = invDisplay.getAttribute("data-action") || "0";
      const origStack = invDisplay.getAttribute("data-stack") || "1";

      fetchBtn.disabled = true;
      poolSelect.disabled = true;
      openDtiLink.style.display = "none";
      copyBtn.style.display = "none";
      setProgress(10);

      const itemsMap = new Map();
      const counts = { np: 0, nc: 0 };

      try {
        // 1. Garante que estamos na aba Wearables (action = 6)
        if (invDisplay.getAttribute("data-action") !== "6") {
          setStatus("Abrindo aba Wearables...");
          wearablesTab.click();
          await waitForInventoryReady();
        }
        setProgress(25);

        // 2. Desempilha (unstack = 0) para contar cada item com precisão exata
        if (stackToggle && invDisplay.getAttribute("data-stack") !== "0") {
          setStatus("Desempilhando itens para contagem exata...");
          stackToggle.click();
          await waitForInventoryReady();
        }
        setProgress(40);

        // 3. Coleta cada pool solicitado (NP e/ou NC)
        for (let i = 0; i < pools.length; i++) {
          const pool = pools[i];
          const label = pool.toUpperCase();

          if (invDisplay.getAttribute("data-type") !== pool) {
            setStatus(`Alternando para aba ${label}...`);
            npToggle.click();
            await waitForInventoryReady();
          }

          setStatus(`Lendo itens wearable ${label}...`);
          const found = readVisibleWearablesFromDom(pool === "nc");

          for (const item of found) {
            const key = item.obj_name.toLowerCase();
            const existingItem = itemsMap.get(key);
            if (existingItem) {
              existingItem.amount += 1;
              if (!existingItem.obj_info_id && item.obj_info_id) {
                existingItem.obj_info_id = item.obj_info_id;
              }
            } else {
              itemsMap.set(key, {
                obj_info_id: item.obj_info_id,
                obj_name: item.obj_name,
                amount: 1,
                is_nc: item.is_nc,
              });
              counts[pool]++;
            }
          }

          setProgress(40 + ((i + 1) / pools.length) * 45);
        }

        // 4. Restaura estado original do inventário
        if (invDisplay.getAttribute("data-type") !== origType) {
          npToggle.click();
          await waitForInventoryReady();
        }
        if (stackToggle && invDisplay.getAttribute("data-stack") !== origStack) {
          stackToggle.click();
          await waitForInventoryReady();
        }
        if (invDisplay.getAttribute("data-action") !== origAction) {
          const origTab = document.querySelector(`.inv-tab-label[data-tab="${origAction}"]`);
          if (origTab) {
            origTab.click();
            await waitForInventoryReady();
          }
        }
        setProgress(100);

        const collectedItems = Array.from(itemsMap.values());
        if (collectedItems.length === 0) {
          badgeEl.textContent = "0 wearables";
          setStatus("Nenhum item wearable encontrado no seu inventário para o filtro selecionado.");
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
          `✅ Coleta concluída! <strong>${collectedItems.length}</strong> wearables únicos encontrados (${counts.np} NP, ${counts.nc} NC). Clique em <strong>Abrir DTI para Importar</strong>.`,
          "success"
        );
      } catch (err) {
        console.error("[Inv->DTI]", err);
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
    card.className = "sn-inv-card sn-inv-card--dti";
    card.id = "sn-inv-dti-import-card";

    if (!payload || !payload.items.length) {
      card.innerHTML = `
        <div class="sn-inv-header">
          <h2 class="sn-inv-title">🎒 Importador de Wearables do Inventário</h2>
          <span class="sn-inv-badge">Nenhum item coletado</span>
        </div>
        <div class="sn-inv-status">
          Nenhum wearable do Inventário foi coletado ainda. Abra o
          <a href="https://www.neopets.com/inventory.phtml" target="_blank" rel="noopener">Inventário</a>
          e clique em <strong>Coletar Wearables do Inventário</strong>.
        </div>
      `;
    } else if (!isDtiSignedIn()) {
      card.innerHTML = `
        <div class="sn-inv-header">
          <h2 class="sn-inv-title">🎒 Importador de Wearables do Inventário</h2>
          <span class="sn-inv-badge">${payload.items.length} wearables prontos</span>
        </div>
        <div class="sn-inv-status sn-inv-status--error">
          Faça login na sua conta do Dress to Impress antes de importar os ${payload.items.length} itens do Inventário.
        </div>
      `;
    } else {
      const lists = getDtiListOptions();
      const listOptionsHtml = lists
        .map((l) => `<option value="${escapeHtml(l.value)}">${escapeHtml(l.label)}</option>`)
        .join("");

      const hasSourceTextarea = !!document.getElementById("neopets_page_source");

      card.innerHTML = `
        <div class="sn-inv-header">
          <h2 class="sn-inv-title">🎒 Importar Wearables do Inventário</h2>
          <span class="sn-inv-badge">${payload.items.length} itens prontos (${payload.counts.np} NP, ${payload.counts.nc} NC)</span>
        </div>
        <div class="sn-inv-controls">
          <select id="sn-inv-dti-list" class="sn-inv-select" aria-label="Lista de destino">
            ${listOptionsHtml}
          </select>
          <button type="button" id="sn-inv-dti-import-btn" class="sn-inv-btn sn-inv-btn--primary">
            ⬆️ Importar ${payload.items.length} itens agora
          </button>
          ${
            hasSourceTextarea
              ? `<button type="button" id="sn-inv-dti-fill-btn" class="sn-inv-btn sn-inv-btn--secondary">📝 Preencher caixa abaixo</button>`
              : ""
          }
          <button type="button" id="sn-inv-dti-clear-btn" class="sn-inv-btn sn-inv-btn--danger">
            🗑️ Limpar cache
          </button>
        </div>
        <div class="sn-inv-progress-wrap" id="sn-inv-dti-progress-wrap">
          <div class="sn-inv-progress-bar" id="sn-inv-dti-progress-bar"></div>
        </div>
        <div class="sn-inv-status" id="sn-inv-dti-status">
          Escolha a lista de destino e clique em <strong>Importar ${payload.items.length} itens agora</strong>. Os itens serão enviados em lotes de ${DTI_CHUNK_SIZE}.
        </div>
      `;
    }

    if (titleEl && titleEl.parentElement) {
      titleEl.parentElement.insertBefore(card, titleEl.nextSibling);
    } else {
      container.prepend(card);
    }

    const importBtn = document.getElementById("sn-inv-dti-import-btn");
    const fillBtn = document.getElementById("sn-inv-dti-fill-btn");
    const clearBtn = document.getElementById("sn-inv-dti-clear-btn");
    const listSelect = document.getElementById("sn-inv-dti-list");
    const statusEl = document.getElementById("sn-inv-dti-status");
    const progressWrap = document.getElementById("sn-inv-dti-progress-wrap");
    const progressBar = document.getElementById("sn-inv-dti-progress-bar");

    if (fillBtn) {
      fillBtn.addEventListener("click", () => {
        const textarea = document.getElementById("neopets_page_source");
        if (!textarea) return;
        textarea.value = buildDtiClosetJson(payload.items);
        statusEl.className = "sn-inv-status sn-inv-status--success";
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
          statusEl.className = "sn-inv-status sn-inv-status--error";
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

            statusEl.className = "sn-inv-status";
            statusEl.textContent = `Importando lote ${i + 1} de ${totalChunks} (${sentCount}/${items.length} itens)...`;

            await postDtiImportChunk(chunk, listId, csrfToken);
            progressBar.style.width = `${Math.round(((i + 1) / totalChunks) * 100)}%`;

            if (i + 1 < totalChunks) {
              await sleep(DTI_DELAY_MS);
            }
          }

          const closetUrl = getDtiUserClosetUrl();
          statusEl.className = "sn-inv-status sn-inv-status--success";
          statusEl.innerHTML = `✅ Importação concluída! <strong>${items.length}</strong> wearables enviados. <a href="${escapeHtml(closetUrl)}">Ver meus itens no DTI</a>`;
        } catch (err) {
          console.error("[Inv->DTI]", err);
          statusEl.className = "sn-inv-status sn-inv-status--error";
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
  if (host.endsWith("neopets.com") && location.pathname.includes("inventory.phtml")) {
    initInventoryPage();
  } else if (host === "impress.openneo.net") {
    initDtiPage();
  }
})();
