// dygraphs keys plain objects by series name, so a series called "__proto__" or "hasOwnProperty"
// breaks it. Such labels get a prefix that no label starts with.
const prefix = "\u0000"

export const toSeriesName = label => (label in Object.prototype ? `${prefix}${label}` : label)

export const toLabel = seriesName =>
  seriesName.startsWith(prefix) ? seriesName.slice(prefix.length) : seriesName
