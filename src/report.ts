import type { Channel, ResearchRun, Signal, SourceReport } from './research.ts'

const calendar = new Intl.DateTimeFormat('es-AR', { dateStyle: 'long', timeZone: 'UTC' })
const price = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 })

function date(value: string, withTime = false) {
  const stamp = new Date(value)
  if (!Number.isFinite(stamp.getTime())) return 'Fecha sin verificar'
  const time = withTime ? ' · ' + stamp.toISOString().slice(11, 16) + ' UTC' : ''
  return calendar.format(stamp) + time
}

// Keep untrusted headlines on one line, including inside link labels and table cells.
function text(value: string) {
  return value
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\`*_\[\]<>#|~!&]/g, '\\$&')
}

function reference(item: Signal) {
  const title = text(item.title)
  let label = title
  try {
    const url = new URL(item.url)
    if (url.protocol === 'https:' && !url.username && !url.password) {
      const href = url.href.replaceAll('(', '%28').replaceAll(')', '%29')
      label = `[${title}](${href})`
    }
  } catch {
    // A broken link shouldn't prevent exporting the rest of the report.
  }
  return `- ${label} · ${text(item.source)} · ${item.channel} · ${item.window ? 'Filtro del último mes, sin fecha exacta' : date(item.date)}`
}

const status = {
  ok: 'Disponible',
  error: 'Error de consulta',
  auth: 'Acceso rechazado',
  limited: 'Límite alcanzado',
  unconfigured: 'Sin configurar',
}

function coverage(sources: SourceReport[], citations: Signal[]) {
  const rows = new Map<string, { count: number; cited: number; states: Set<SourceReport['state']> }>()
  const row = (channel: Channel, name: string) => {
    const key = channel === 'Monid' ? 'Monid · ' + text(name) : channel
    if (!rows.has(key)) rows.set(key, { count: 0, cited: 0, states: new Set() })
    return rows.get(key)!
  }
  for (const source of sources) {
    const r = row(source.channel, source.name)
    r.count += source.count
    r.states.add(source.state)
  }
  for (const item of citations) row(item.channel, item.source).cited++
  if (!rows.size) return ['Sin datos de cobertura por canal.']
  const lines = ['| Canal | Señales reunidas | Señales citadas | Cobertura |', '| --- | ---: | ---: | --- |']
  for (const [name, { count, cited, states }] of rows) {
    const issues = [...states].filter((s) => s !== 'ok').map((s) => status[s])
    const detail = issues.length ? (states.has('ok') ? 'Parcial · ' : '') + issues.join(', ') : status.ok
    lines.push(
      `| ${name} | ${states.size ? count : '—'} | ${cited} | ${states.size ? detail : 'Sin registro'} |`,
    )
  }
  return lines
}

export function reportMarkdown(run: ResearchRun): string {
  const cited = new Map(run.ideas.flatMap((o) => o.evidence.map((s) => [s.id, s] as const)))
  const lines = [
    '# Oportunidades de negocio en Estados Unidos',
    '',
    `Investigación del ${date(run.createdAt, true)}`,
    '',
    `**${run.signals} señales únicas reunidas** · **${run.candidates} seleccionadas para el análisis** · **${cited.size} citadas**`,
    '',
    ...coverage(run.sources, [...cited.values()]),
    '',
    'Las publicaciones sugieren problemas que vale la pena investigar. La ubicación de los compradores y su disposición a pagar quedan por validar. Los precios en USD son hipótesis para el piloto.',
    '',
  ]
  for (const [i, o] of run.ideas.entries()) {
    lines.push(
      `## ${i + 1}. ${text(o.title)}`,
      '',
      `**${text(o.sector)}** · ${o.kind} · Precio de prueba **USD ${price.format(o.price)}**`,
      '',
      `- **Quién paga** · ${text(o.customer)}`,
      `- **Problema** · ${text(o.problem)}`,
      `- **Oferta** · ${text(o.offer)}`,
      `- **Cómo se cobra** · ${text(o.pricing)}`,
      `- **Qué sugieren las fuentes** · ${text(o.rationale)}`,
      `- **Experimento de siete días** · ${text(o.pilot)}`,
      `- **Riesgo** · ${text(o.risk)}`,
      '',
      '**Fuentes de la propuesta**',
      '',
      ...(o.evidence.length ? o.evidence.map(reference) : ['Sin referencias registradas.']),
      ...(o.comparison && o.comparison.url.startsWith('https://')
        ? [
            '',
            '**Comparación en EE. UU. · Revisión manual del ' + date(o.comparison.date) + '**',
            '',
            text(o.comparison.note) +
              ' [' +
              text(o.comparison.name) +
              '](' +
              encodeURI(o.comparison.url).replaceAll(')', '%29') +
              ')',
          ]
        : []),
      '',
    )
  }
  return lines.join('\n')
}
