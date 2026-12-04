import { formatRegularNumber } from "@/helpers/formatNumber"
import { formatAnomalyPercent } from "@/components/modern/anomaly"
import { minusSign } from "@/helpers/valueFocus"

export const notAvailable = "n/a"

const fixed = (chart, value, digits) => formatRegularNumber(chart, value, digits)

export const formatMagnitude = (chart, percent) => `${fixed(chart, Math.abs(percent), 1)}%`

export const isLevel = (chart, percent) =>
  formatMagnitude(chart, percent) === formatMagnitude(chart, 0)

export const formatChange = (chart, percent, { ascii = false } = {}) => {
  if (percent === null || percent === undefined) return notAvailable
  if (isLevel(chart, percent)) return formatMagnitude(chart, 0)

  return `${percent > 0 ? "+" : ascii ? "-" : minusSign}${formatMagnitude(chart, percent)}`
}

export const formatAnomalyRate = (chart, rate) => formatAnomalyPercent(chart, rate, 1)

export const formatShare = (chart, share) => formatRegularNumber(chart, share || 0, -1, 2)

const toDate = seconds => new Date(seconds * 1000)

const spansDays = (chart, range) =>
  !!range && chart.formatDate(toDate(range[0])) !== chart.formatDate(toDate(range[1]))

const formatMoment = (chart, seconds, withDate) => {
  const time = chart.formatTime(toDate(seconds))

  return withDate ? `${chart.formatDate(toDate(seconds))} ${time}` : time
}

export const formatClock = (chart, seconds, range) =>
  formatMoment(chart, seconds, spansDays(chart, range))

export const formatRange = (chart, range, { withDate = false } = {}) => {
  const dated = withDate || spansDays(chart, range)

  return `${formatMoment(chart, range[0], dated)} – ${formatMoment(chart, range[1], dated)}`
}

export const pluralise = (word, count) => (count === 1 ? word : `${word}s`)

export const plural = (count, word) => `${count} ${pluralise(word, count)}`
