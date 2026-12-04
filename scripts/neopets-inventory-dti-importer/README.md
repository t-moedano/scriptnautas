# 🎒 Neopets: Inventory Wearables -> Dress to Impress Importer

Userscript para Tampermonkey que coleta automaticamente todos os seus itens **wearable** (NP e NC) do **Inventário** do Neopets e importa diretamente para as suas listas no **Dress to Impress (DTI)**.

[![Instalar no Tampermonkey](https://img.shields.io/badge/Instalar%20com%201--Clique-Tampermonkey-brightgreen?style=for-the-badge&logo=tampermonkey)](https://raw.githubusercontent.com/t-moedano/scriptnautas/main/scripts/neopets-inventory-dti-importer/neopets-inventory-dti-importer.user.js)

---

## ✨ Funcionalidades

* **Alternância automática NP / NC:** navega automaticamente para a aba **Wearables** do inventário, alterna entre os modos **NP** e **NC** (`.nptoggle`) e desempilha temporariamente os itens para contar as quantidades exatas, restaurando suas preferências ao final.
* **Importação em lotes no DTI:** envia os itens em blocos de `50` para `/import/closet/pages/1` com barra de progresso em tempo real.
* **Suporte a listas personalizadas:** detecta automaticamente as listas disponíveis na sua conta do DTI.
* **Modo manual opcional:** botão para copiar o JSON formatado ou preencher diretamente a caixa de código-fonte na página de importação do DTI.

---

## 🚀 Como Usar

1. Instale uma extensão de userscripts como o [Tampermonkey](https://www.tampermonkey.net/).
2. Clique em **[Instalar no Tampermonkey](https://raw.githubusercontent.com/t-moedano/scriptnautas/main/scripts/neopets-inventory-dti-importer/neopets-inventory-dti-importer.user.js)**.
3. Acesse o seu **Inventário**: `https://www.neopets.com/inventory.phtml`.
4. No painel exibido acima do inventário, selecione **NP + NC** (ou apenas um dos dois) e clique em **🎒 Coletar Wearables do Inventário**.
5. Quando terminar, clique em **🚀 Abrir DTI para Importar**.
6. Na página do Dress to Impress, escolha a lista de destino e clique em **⬆️ Importar itens agora**.
