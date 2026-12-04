const isNumber = value => typeof value === "number" && Number.isFinite(value)

export const getShares = rows => {
  const contributions = rows.map(({ contribution }) =>
    isNumber(contribution) ? Math.abs(contribution) : 0
  )
  const total = contributions.reduce((sum, value) => sum + value, 0)

  return contributions.map(value => (total ? (value / total) * 100 : 0))
}

const withShares = rows => {
  const shares = getShares(rows)

  return rows.map((row, index) => ({
    ...row,
    share: shares[index],
    ...(row.children && { children: withShares(row.children) }),
  }))
}

export default withShares
