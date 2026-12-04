import { lacksSharedUnit } from "@/components/drawer/drillDown/units"

const isNumber = value => typeof value === "number" && Number.isFinite(value)

export const getShares = rows => {
  const contributions = rows.map(({ contribution }) =>
    isNumber(contribution) ? Math.abs(contribution) : 0
  )
  const total = contributions.reduce((sum, value) => sum + value, 0)

  return contributions.map(value => (total ? (value / total) * 100 : 0))
}

export const siblingsMixUnits = (rows, chart) => rows.length > 1 && lacksSharedUnit(rows, chart)

const withShares = (rows, chart) => {
  const mixedUnitSiblings = siblingsMixUnits(rows, chart)
  const shares = mixedUnitSiblings ? rows.map(() => null) : getShares(rows)

  return rows.map((row, index) => ({
    ...row,
    share: shares[index],
    ...(mixedUnitSiblings && { mixedUnitSiblings }),
    ...(row.children && { children: withShares(row.children, chart) }),
  }))
}

export default withShares
