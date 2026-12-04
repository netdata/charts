import { getSharedUnitDimensionId } from "@/components/drawer/drillDown/units"

const withTotals = (rows, chart) =>
  rows.map(row => {
    if (!row.children?.length) return row

    const children = withTotals(row.children, chart)
    const unitDimensionId = chart ? getSharedUnitDimensionId(chart, children) : undefined
    const mixedUnits = unitDimensionId === null
    const averages = children.map(child => child.timeframe?.avg)
    const total =
      mixedUnits || averages.some(avg => avg == null)
        ? null
        : averages.reduce((sum, avg) => sum + avg, 0)

    return {
      ...row,
      children,
      mixedUnits,
      unitDimensionId,
      timeframe: {
        ...row.timeframe,
        min: null,
        max: null,
        avg: total,
      },
    }
  })

export default withTotals
