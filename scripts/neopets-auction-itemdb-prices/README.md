# Neopets: Auctions & Auction Genie - itemDB Prices

Userscript para exibir o **valor médio do itemDB** diretamente na tabela de **Leilões (`auctions.phtml`)** e **Auction Genie (`genie.phtml`)** do Neopets.

## Funcionalidades
- Adiciona a coluna **`itemDB`** na tabela de leilões com o valor médio atual e link direto para o item no `itemdb.com.br`.
- Destaca automaticamente:
  - 🟢 **Verde:** preço atual do leilão está **≥ 15% abaixo** do valor do itemDB.
  - 🟡 **Amarelo:** preço próximo ao valor do itemDB.
  - 🔴 **Vermelho:** preço atual está **≥ 10% acima** do valor do itemDB.
- Cache local de **24 horas** para evitar requisições repetidas e botão **`🔄 Atualizar itemDB`** na barra superior caso queira forçar a atualização.
