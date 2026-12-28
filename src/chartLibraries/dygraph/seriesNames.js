// dygraphs keys plain objects by series name, so names like "__proto__" break it
const prefix = "\u0000"

export const toSeriesName = label => (label in Object.prototype ? `${prefix}${label}` : label)

export const toLabel = seriesName =>
  seriesName.startsWith(prefix) ? seriesName.slice(prefix.length) : seriesName
