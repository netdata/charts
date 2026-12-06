import { hasUnit } from "@/components/drawer/drillDown/units"

const withTotals = rows =>
  rows.map(row => {
    if (!row.children?.length) return row

    const children = withTotals(row.children)
    const mixedUnits = !hasUnit(row)
    const averages = children.map(child => child.timeframe?.avg)
    const total =
      mixedUnits || averages.some(avg => avg == null)
        ? null
        : averages.reduce((sum, avg) => sum + avg, 0)

    return {
      ...row,
      children,
      mixedUnits,
      timeframe: {
        ...row.timeframe,
        min: null,
        max: null,
        avg: total,
      },
    }
  })

export default withTotals
