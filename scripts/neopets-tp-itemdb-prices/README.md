# Neopets: Trading Post - itemDB Prices

Userscript para exibir o **valor médio do itemDB** em cada item dos lotes do **Trading Post (`island/tradingpost.phtml`)** do Neopets.

## Funcionalidades
- Mostra o preço do `itemDB` logo abaixo do nome de cada item no lote (e nas telas de ofertas), com link direto para o item no `itemdb.com.br`.
- Soma automaticamente o **total do lote no itemDB** (considerando quantidades) e compara com o **Instant Buy** quando disponível:
  - 🟢 **Verde:** Instant Buy **≥ 15% abaixo** do total no itemDB.
  - 🟡 **Amarelo:** próximo do total no itemDB.
  - 🔴 **Vermelho:** **≥ 10% acima** do total no itemDB.
- Funciona de forma reativa na interface Vue do Trading Post e usa cache local de **24 horas**.
