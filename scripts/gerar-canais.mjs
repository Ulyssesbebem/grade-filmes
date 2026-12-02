// Gera o arquivo de canais que o iptv-org/epg usa para coletar a grade.
// Uso: node scripts/gerar-canais.mjs <saida.channels.xml>
import { readFileSync, writeFileSync } from 'node:fs'

const saida = process.argv[2] || 'epg.channels.xml'
const canais = JSON.parse(readFileSync(new URL('../canais.json', import.meta.url), 'utf8'))

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<channels>\n'
for (const canal of canais) {
  for (const [site, siteId] of Object.entries(canal.fontes)) {
    xml += `  <channel site="${esc(site)}" site_id="${esc(siteId)}" lang="pt" xmltv_id="${esc(canal.id)}">${esc(canal.nome)}</channel>\n`
  }
}
xml += '</channels>\n'

writeFileSync(saida, xml)
console.log(`${saida}: ${canais.length} canais`)
