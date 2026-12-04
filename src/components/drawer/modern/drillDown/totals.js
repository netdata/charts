const withTotals = rows =>
  rows.map(row => {
    if (!row.children?.length) return row

    const children = withTotals(row.children)
    const averages = children.map(child => child.timeframe?.avg)
    const total = averages.some(avg => avg == null)
      ? null
      : averages.reduce((sum, avg) => sum + avg, 0)

    return {
      ...row,
      children,
      timeframe: {
        ...row.timeframe,
        min: null,
        max: null,
        avg: total,
      },
    }
  })

export default withTotals
