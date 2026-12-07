export const getPayloadDimensionIds = rawPayload => {
  const labels = rawPayload?.result?.labels
  if (!Array.isArray(labels)) return null

  const ids = rawPayload?.view?.dimensions?.ids ?? labels.slice(1)

  return Array.isArray(ids) && ids.length === labels.length - 1 ? ids : null
}
