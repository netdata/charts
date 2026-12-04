import { getSharedUnit } from "@/helpers/statistics"

const leafDimensionIds = row =>
  row.children?.length ? row.children.flatMap(leafDimensionIds) : [row.groupedBy?.dimension]

export const hasMixedUnits = (rows, chart) =>
  !!chart &&
  getSharedUnit(rows.flatMap(leafDimensionIds).map(id => chart.getDimensionUnit(id))) === null

const withTotals = (rows, chart) =>
  rows.map(row => {
    if (!row.children?.length) return row

    const children = withTotals(row.children, chart)
    const dimensionIds = children.flatMap(leafDimensionIds)
    const mixedUnits = hasMixedUnits(children, chart)
    const averages = children.map(child => child.timeframe?.avg)
    const total =
      mixedUnits || averages.some(avg => avg == null)
        ? null
        : averages.reduce((sum, avg) => sum + avg, 0)

    return {
      ...row,
      children,
      mixedUnits,
      unitDimensionId: dimensionIds[0],
      timeframe: {
        ...row.timeframe,
        min: null,
        max: null,
        avg: total,
      },
    }
  })

export default withTotals
