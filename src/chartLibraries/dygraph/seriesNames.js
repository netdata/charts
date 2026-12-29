import { getHoverBand } from "@/helpers/hoverRows"

const prefix = "series:"

// Dygraphs indexes plain objects by name. Escape the prefix itself to keep the mapping reversible.
export const toSeriesName = label =>
  label in Object.prototype || getHoverBand(label) || label.startsWith(prefix)
    ? `${prefix}${label}`
    : label

export const toLabel = seriesName => {
  if (getHoverBand(seriesName)) return null
  return seriesName.startsWith(prefix) ? seriesName.slice(prefix.length) : seriesName
}
