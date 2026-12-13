import { savedRun } from '../server/research.ts'
try {
  const run = await savedRun((stage) => console.log(stage), process.argv.includes('--retry'))
  console.log('Archivo .onda/runs/' + run.id + '.json')
  console.table(
    run.ideas.map((i) => ({
      rubro: i.sector,
      idea: i.title,
      fuentes: i.evidence.map((e) => e.source).join(' / '),
    })),
  )
} catch (error) {
  console.error((error as Error).message)
  process.exitCode = 1
}
