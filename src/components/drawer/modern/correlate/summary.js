const maxChange = 1500
const symlog = change => Math.sign(change) * Math.log10(1 + Math.abs(change) / 10)
const symlogMin = symlog(-100)
const symlogMax = symlog(maxChange)

const clamp = percent => Math.min(100, Math.max(0, percent))

export const changePosition = change =>
  clamp(((symlog(change) - symlogMin) / (symlogMax - symlogMin)) * 100)

export const magnitudePercent = change =>
  (Math.log10(1 + Math.abs(change) / 10) / Math.log10(1 + maxChange / 10)) * 100

export const summarise = context => {
  const children = context.children || []
  const measurable = children.filter(child => child.baselineAvg !== 0)
  const strongest = measurable.reduce(
    (best, child) =>
      !best || Math.abs(child.percentChange) > Math.abs(best.percentChange) ? child : best,
    null
  )

  return {
    strongest,
    measurable,
    unmeasurable: children.length - measurable.length,
    nodeCount: new Set(children.map(child => child.nodeId)).size,
    leaders: children.slice(0, 3),
    siblings: children,
  }
}

export const withSummaries = data =>
  data.map(context => ({ ...context, summary: summarise(context) }))

export const rankDimensions = data => {
  const ranked = data
    .flatMap(context => context.children || [])
    .sort((a, b) => Math.abs(a.correlationWeight) - Math.abs(b.correlationWeight))
    .map(child => ({ ...child }))

  ranked.forEach(row => {
    row.searchSiblings = ranked
  })

  return ranked
}
