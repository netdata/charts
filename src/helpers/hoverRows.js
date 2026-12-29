export const rowFlavours = {
  ANOMALY_RATE: "ANOMALY_RATE",
  ANNOTATIONS: "ANNOTATIONS",
  default: "VALUE",
}

const bands = new Map([
  [rowFlavours.ANOMALY_RATE, { band: rowFlavours.ANOMALY_RATE, sort: "anomalyDesc" }],
  [rowFlavours.ANNOTATIONS, { band: rowFlavours.ANNOTATIONS, sort: "annotationsDesc" }],
])

export const getHoverBand = name => bands.get(name)

// Keep the two-field hover event unless a data ID would be mistaken for a band.
export const getHoverArgs = (x, target) =>
  bands.has(target) ? [x, target, "dimension"] : [x, target?.band ?? target]

export const getHoverRow = hover => {
  const [x = null, id, kind] = hover || []
  const band = kind === "dimension" ? undefined : bands.get(id)
  return { x, row: band ? undefined : id, rowFlavour: band?.band ?? rowFlavours.default }
}

export const getHoverSort = (rowFlavour, dimensionsSort) =>
  bands.get(rowFlavour)?.sort || dimensionsSort || "valueDesc"
