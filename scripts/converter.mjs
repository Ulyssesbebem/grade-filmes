// Junta os guias XMLTV baixados (um por site) num único data/grade.json compacto.
// Para cada canal escolhe a fonte com melhor cobertura das próximas horas e
// completa sinopse/categoria/imagem com o que as outras fontes tiverem.
// Uso: node scripts/converter.mjs <pasta-com-xmls> <saida.json>
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const pasta = process.argv[2] || 'raw'
const saida = process.argv[3] || 'data/grade.json'
const AGORA = process.env.AGORA ? Date.parse(process.env.AGORA) / 1000 : Math.floor(Date.now() / 1000)

// Ordem de confiança no horário (mi.tv às vezes vem com fuso errado; é corrigido abaixo).
const PRIORIDADE = ['guiadetv.com', 'meuguia.tv', 'claro.com.br', 'mi.tv']

const canais = JSON.parse(readFileSync(new URL('../canais.json', import.meta.url), 'utf8'))

// ---------- leitura do XMLTV ----------
const ent = s =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
    .trim()

function hora(xmltv) {
  // "20261202150000 +0000" -> segundos unix
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{2})(\d{2})?/.exec(xmltv || '')
  if (!m) return null
  const [, y, mo, d, h, mi, s = '00', oh, om = '00'] = m
  const utc = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s) / 1000
  const sinal = oh.startsWith('-') ? -1 : 1
  return utc - sinal * (Math.abs(+oh) * 3600 + +om * 60)
}

const tag = (bloco, nome) => {
  const m = new RegExp(`<${nome}\\b[^>]*>([\\s\\S]*?)</${nome}>`).exec(bloco)
  return m ? ent(m[1]) : ''
}
const attr = (txt, nome) => {
  const m = new RegExp(`\\b${nome}="([^"]*)"`).exec(txt)
  return m ? ent(m[1]) : ''
}

function lerGuia(arquivo) {
  const xml = readFileSync(arquivo, 'utf8')
  const porCanal = new Map()
  const re = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/g
  let m
  while ((m = re.exec(xml))) {
    const [, attrs, corpo] = m
    const canal = attr(attrs, 'channel')
    const s = hora(attr(attrs, 'start'))
    const e = hora(attr(attrs, 'stop'))
    const t = tag(corpo, 'title')
    if (!canal || !s || !t) continue
    const iconeM = /<icon\b[^>]*src="([^"]+)"/.exec(corpo)
    const p = {
      s,
      e,
      t,
      d: tag(corpo, 'desc'),
      c: tag(corpo, 'category'),
      i: iconeM ? ent(iconeM[1]) : '',
      ep: tag(corpo, 'episode-num')
    }
    if (!porCanal.has(canal)) porCanal.set(canal, [])
    porCanal.get(canal).push(p)
  }
  for (const lista of porCanal.values()) arrumar(lista)
  return porCanal
}

function arrumar(lista) {
  lista.sort((a, b) => a.s - b.s)
  // remove duplicados de mesmo horário
  for (let i = lista.length - 1; i > 0; i--) if (lista[i].s === lista[i - 1].s) lista.splice(i, 1)
  for (let i = 0; i < lista.length; i++) {
    const prox = lista[i + 1]
    if (prox && (!lista[i].e || lista[i].e > prox.s || lista[i].e <= lista[i].s)) lista[i].e = prox.s
    if (!lista[i].e || lista[i].e <= lista[i].s) lista[i].e = lista[i].s + 90 * 60
  }
}

// ---------- utilidades ----------
const norm = t =>
  t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

function cobertura(lista, ini, fim) {
  let seg = 0
  for (const p of lista) seg += Math.max(0, Math.min(p.e, fim) - Math.max(p.s, ini))
  return seg / (fim - ini)
}

// Descobre se uma fonte está deslocada em horas cheias em relação à principal.
function desvio(base, outra) {
  const porTitulo = new Map()
  for (const p of base) {
    const k = norm(p.t)
    if (!porTitulo.has(k)) porTitulo.set(k, [])
    porTitulo.get(k).push(p.s)
  }
  const difs = []
  for (const p of outra) {
    const ss = porTitulo.get(norm(p.t))
    if (!ss) continue
    let melhor = null
    for (const s of ss) if (melhor === null || Math.abs(p.s - s) < Math.abs(melhor)) melhor = p.s - s
    if (melhor !== null && Math.abs(melhor) <= 6 * 3600) difs.push(melhor)
  }
  if (difs.length < 3) return 0
  difs.sort((a, b) => a - b)
  return Math.round(difs[Math.floor(difs.length / 2)] / 3600) * 3600
}

// ---------- montagem ----------
const guias = {}
if (existsSync(pasta)) {
  for (const arq of readdirSync(pasta)) {
    if (!arq.endsWith('.xml')) continue
    const site = arq.replace(/\.xml$/, '')
    try {
      guias[site] = lerGuia(join(pasta, arq))
      console.log(`${site}: ${guias[site].size} canais com programação`)
    } catch (err) {
      console.log(`${site}: erro ao ler (${err.message})`)
    }
  }
}

let anterior = null
try {
  anterior = JSON.parse(readFileSync(saida, 'utf8'))
} catch {}

const JANELA_INI = AGORA - 6 * 3600
const resultado = []

// Desvio típico do mi.tv, para canais onde ele é a única fonte
let desvioMiTv = 0
{
  const dvs = []
  for (const canal of canais) {
    const mi = guias['mi.tv']?.get(canal.id)
    const refSite = PRIORIDADE.find(s => s !== 'mi.tv' && guias[s]?.get(canal.id)?.length)
    if (mi?.length && refSite) dvs.push(desvio(guias[refSite].get(canal.id), mi))
  }
  if (dvs.length) {
    dvs.sort((a, b) => a - b)
    desvioMiTv = dvs[Math.floor(dvs.length / 2)]
  }
}

for (const canal of canais) {
  const fontes = PRIORIDADE.filter(site => canal.fontes[site] && guias[site]?.get(canal.id)?.length).map(site => ({
    site,
    lista: guias[site].get(canal.id)
  }))

  // mi.tv: corrige fuso comparando com a primeira fonte confiável
  const ref = fontes.find(f => f.site !== 'mi.tv')
  for (const f of fontes) {
    if (f.site === 'mi.tv') {
      const dv = ref ? desvio(ref.lista, f.lista) : desvioMiTv
      if (dv) {
        for (const p of f.lista) { p.s -= dv; p.e -= dv }
        console.log(`  ${canal.id}: mi.tv corrigido em ${-dv / 3600}h`)
      }
    }
    f.cob = cobertura(f.lista, AGORA, AGORA + 18 * 3600)
  }

  const melhorCob = Math.max(0, ...fontes.map(f => f.cob))
  const principal = fontes.find(f => f.cob >= 0.75 * melhorCob && f.cob > 0)

  let progs = []
  let fonte = null
  if (principal) {
    fonte = principal.site
    progs = principal.lista.filter(p => p.e > JANELA_INI).map(p => ({ ...p }))
    // completa dados que faltam com as outras fontes
    for (const p of progs) {
      const k = norm(p.t)
      for (const f of fontes) {
        if (f === principal) continue
        const par = f.lista.find(q => norm(q.t) === k && Math.abs(q.s - p.s) <= 20 * 60)
        if (!par) continue
        if (!p.d && par.d) p.d = par.d
        if (!p.c && par.c) p.c = par.c
        if (!p.i && par.i) p.i = par.i
        if (!p.ep && par.ep) p.ep = par.ep
      }
    }
  } else if (anterior) {
    // nenhuma fonte respondeu: mantém o que ainda vale da coleta anterior
    const velho = anterior.canais?.find(c => c.id === canal.id)
    if (velho) {
      fonte = velho.fonte
      progs = velho.p.filter(p => p.e > AGORA).map(p => ({ ...p }))
    }
  }

  // tira campos vazios para o arquivo ficar pequeno
  const p = progs.map(({ s, e, t, d, c, i, ep }) => {
    const o = { s, e, t }
    if (d) o.d = d
    if (c) o.c = c
    if (i) o.i = i
    if (ep) o.ep = ep
    return o
  })

  resultado.push({ id: canal.id, nome: canal.nome, grupo: canal.grupo, fonte, p })
  console.log(`${canal.nome.padEnd(18)} ${String(p.length).padStart(4)} programas  (${fonte || 'sem dados'})`)
}

writeFileSync(saida, JSON.stringify({ atualizado: AGORA, canais: resultado }))
console.log(`\n${saida} salvo`)
