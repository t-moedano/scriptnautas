# Neopets: Cosmo AG Archive Sync

Userscript para coletar automaticamente as páginas novas da **Art Gallery** do Neopets (título, artista, data e nome da imagem) usando a sua sessão logada, permitindo **copiar o JSON** para colar na aba *How to Contribute* ou **enviar direto** para o Cosmo AG Archive.

## Funcionalidades
- Detecta automaticamente qual foi a última página arquivada no site (`/api/contribute` ou `/data/archive.json`).
- Identifica a edição mais recente no Neopets e coleta apenas as páginas faltantes.
- Extrai título da obra, username do artista, número da página (`place`) e arquivo da imagem.
- Oferece dois modos:
  - **📋 Copiar JSON faltante:** copia o JSON pronto para você colar no site.
  - **🚀 Enviar direto para o site:** envia o JSON direto para a API do site com 1 clique.
- Botão **⚙️** para configurar a URL do site hospedado na Vercel.
