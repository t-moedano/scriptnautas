# 👗 Neopets: SDB Wearables -> Dress to Impress Importer

Userscript para Tampermonkey que coleta automaticamente todos os seus itens **wearable** (NP e NC) do **Safety Deposit Box (SDB)** do Neopets e importa diretamente para as suas listas no **Dress to Impress (DTI)**.

[![Instalar no Tampermonkey](https://img.shields.io/badge/Instalar%20com%201--Clique-Tampermonkey-brightgreen?style=for-the-badge&logo=tampermonkey)](https://raw.githubusercontent.com/t-moedano/scriptnautas/main/scripts/neopets-sdb-dti-importer/neopets-sdb-dti-importer.user.js)

---

## 🤔 Por que usar?

O novo Safety Deposit Box do Neopets carrega os itens dinamicamente via API (`POST /np-templates/ajax/safetydeposit/get-items.php`), então copiar e colar o código-fonte da página no Dress to Impress não funciona.

Este script resolve isso em dois passos simples:
1. No **SDB**, consulta todas as páginas da categoria `wearables` (NP, NC ou ambos) diretamente pela API interna do SDB.
2. No **Dress to Impress**, envia os itens coletados em lotes para a sua lista escolhida (*Itens que você possui*, *Itens que você deseja* ou listas personalizadas).

---

## ✨ Funcionalidades

* **Coleta completa e paginada no SDB:** busca automaticamente todas as páginas (`150` itens por página) na categoria `wearables`, com opção de escolher **NP + NC**, **Apenas NP** ou **Apenas NC**.
* **Importação em lotes no DTI:** envia os itens em blocos de `50` para `/import/closet/pages/1` com barra de progresso em tempo real, evitando timeouts.
* **Suporte a listas personalizadas:** detecta automaticamente as listas disponíveis na sua conta do DTI.
* **Modo manual opcional:** botão para copiar o JSON formatado ou preencher diretamente a caixa de código-fonte na página de importação do DTI.

---

## 🚀 Como Usar

1. Instale uma extensão de userscripts como o [Tampermonkey](https://www.tampermonkey.net/).
2. Clique em **[Instalar no Tampermonkey](https://raw.githubusercontent.com/t-moedano/scriptnautas/main/scripts/neopets-sdb-dti-importer/neopets-sdb-dti-importer.user.js)**.
3. Acesse o seu **Safety Deposit Box**: `https://www.neopets.com/safetydeposit.phtml`.
4. No painel exibido acima da lista, selecione **NP + NC** (ou apenas um dos dois) e clique em **📦 Coletar Wearables do SDB**.
5. Quando terminar, clique em **🚀 Abrir DTI para Importar**.
6. Na página do Dress to Impress, escolha a lista de destino e clique em **⬆️ Importar itens agora**.
