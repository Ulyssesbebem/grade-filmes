# 🎬 Grade de Filmes

App que mostra o que está passando agora (e mais tarde) nos canais de filmes da TV paga:
Telecine, HBO, Cinemax, Megapix, Space, TNT, Paramount, Studio Universal, Star Channel e AMC.

**Abrir o app:** https://ulyssesbebem.github.io/grade-filmes/

## Como funciona

- `.github/workflows/atualizar-grade.yml` roda a cada 6 horas no GitHub Actions. Ele usa o
  [iptv-org/epg](https://github.com/iptv-org/epg) para coletar a programação em guiadetv.com,
  meuguia.tv, claro.com.br e mi.tv.
- `scripts/converter.mjs` junta as fontes num só arquivo, `data/grade.json`, escolhendo para cada
  canal a fonte mais completa e completando as sinopses com as outras.
- `index.html` é o app: lê o `grade.json` e mostra a grade. Funciona como app no celular
  (no navegador: **Adicionar à tela inicial**).

## Mudar os canais

Edite `canais.json`. Os códigos de cada site estão nos arquivos `*.channels.xml` da pasta
`sites/` do iptv-org/epg. Para coletar na hora: aba **Actions** → **Atualizar grade** → **Run workflow**.
