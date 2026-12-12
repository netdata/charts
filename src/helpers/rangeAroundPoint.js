const rangeAroundPoint = ({ at, after, before }) => {
  const width = (before - after) / 12
  const start = Math.max(after, Math.round(at - width))
  const end = Math.min(before, Math.round(at + width))

  if (end - start < 1) return null

  return [start, end]
}

export default rangeAroundPoint
