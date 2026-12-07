import { formatRegularNumber } from "@/helpers/formatNumber"

export const formatScore = (chart, weight) => formatRegularNumber(chart, (1 - weight) * 100, 1)

export const minimumCorrelationRange = { min: 0, max: 99.9, step: 0.1 }

export const weightToMinimumCorrelation = weight => Math.round((1 - weight) * 1000) / 10

export const minimumCorrelationToWeight = percent => Math.round(1000 - percent * 10) / 1000
