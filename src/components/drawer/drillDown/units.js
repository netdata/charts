const leaves = row => (row.children?.length ? row.children.flatMap(leaves) : [row])

const getSeries = ({ ids = [], units = [], contexts = [], grouped = [] }) => {
  const dimensionIndex = grouped.indexOf("dimension")

  return ids.map((id, index) => {
    const parts = id.split(",")

    return {
      id,
      unit: units[index],
      context: contexts[index],
      dimension:
        dimensionIndex !== -1 && parts.length === grouped.length ? parts[dimensionIndex] : null,
    }
  })
}

const matchesRow =
  ({ dimension, context }) =>
  series =>
    (dimension === undefined || series.dimension === dimension) &&
    (context === undefined || series.context === context)

const getUnitSeries = (series, groupedBy = {}) => {
  const { dimension, context } = groupedBy
  if (dimension === undefined && context === undefined) return null

  const matches = series.filter(matchesRow({ dimension, context }))
  const units = new Set(matches.map(({ unit }) => unit))

  return units.size === 1 ? matches[0] : null
}

export const getSharedUnitDimensionId = (chart, rows) => {
  const view = chart.getAttribute("viewDimensions") || {}
  if (!view.ids?.length) return null
  if (view.units?.every(unit => unit === view.units[0])) return view.ids[0]

  const series = getSeries(view)

  const unitSeries = rows.flatMap(leaves).map(row => getUnitSeries(series, row.groupedBy))
  const [first] = unitSeries

  return first && unitSeries.every(entry => entry?.unit === first.unit) ? first.id : null
}

export const lacksSharedUnit = (rows, chart) =>
  !!chart && getSharedUnitDimensionId(chart, rows) === null
