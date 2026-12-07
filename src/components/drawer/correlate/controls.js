import { Flex, TextSmall, Select, InputRange } from "@netdata/netdata-ui"
import Tooltip from "@/components/tooltip"
import { useChart, useAttributeValue } from "@/components/provider"
import {
  formatScore,
  minimumCorrelationRange,
  minimumCorrelationToWeight,
  weightToMinimumCorrelation,
} from "@/components/drawer/modern/correlate/format"
import { thresholdHelp } from "@/components/drawer/modern/correlate/controls"

const methodOptions = [
  { label: "Volume", value: "volume" },
  { label: "KS2", value: "ks2" },
]

const aggregationOptions = [
  { label: "Average", value: "average" },
  { label: "Median", value: "median" },
  { label: "Min", value: "min" },
  { label: "Max", value: "max" },
  { label: "StdDev", value: "stddev" },
]

const dataTypeOptions = [
  { label: "Metrics", value: "" },
  { label: "Anomaly Rate", value: "anomaly-bit" },
]

const Controls = () => {
  const chart = useChart()
  const method = useAttributeValue("correlate.method", "volume")
  const aggregation = useAttributeValue("correlate.aggregation", "average")
  const dataType = useAttributeValue("correlate.dataType", "")
  const threshold = useAttributeValue("correlate.threshold", 0.01)
  const minimum = `${formatScore(chart, threshold)}%`

  const selectedMethod = methodOptions.find(opt => opt.value === method)
  const selectedAggregation = aggregationOptions.find(opt => opt.value === aggregation)
  const selectedDataType = dataTypeOptions.find(opt => opt.value === dataType)

  return (
    <Flex column gap={2}>
      <Flex gap={2} alignItems="center">
        <Tooltip content="Algorithm used to calculate correlation strength.\nVolume: Percentage change between periods\nKS2: Statistical distribution comparison">
          <TextSmall>Method:</TextSmall>
        </Tooltip>
        <Select
          selectionStyle="quiet"
          options={methodOptions}
          value={selectedMethod}
          onChange={({ value }) => chart.updateAttribute("correlate.method", value)}
        />

        <Tooltip content="How to aggregate data points within the time period.\nAffects how metrics are summarized before correlation calculation.">
          <TextSmall>Aggregation:</TextSmall>
        </Tooltip>
        <Select
          selectionStyle="quiet"
          options={aggregationOptions}
          value={selectedAggregation}
          onChange={({ value }) => chart.updateAttribute("correlate.aggregation", value)}
        />

        <Tooltip content="Type of data to correlate.\nMetrics: Actual metric values\nAnomaly Rate: Anomaly detection patterns">
          <TextSmall>Data:</TextSmall>
        </Tooltip>
        <Select
          selectionStyle="quiet"
          options={dataTypeOptions}
          value={selectedDataType}
          onChange={({ value }) => chart.updateAttribute("correlate.dataType", value)}
        />
      </Flex>

      <Flex gap={2} alignItems="center">
        <Tooltip content={thresholdHelp}>
          <TextSmall>Minimum Correlation:</TextSmall>
        </Tooltip>
        <Flex flex={1}>
          <Tooltip content={`Metrics with a Correlation above ${minimum}`}>
            <InputRange
              aria-label="Minimum Correlation"
              aria-valuetext={minimum}
              {...minimumCorrelationRange}
              value={weightToMinimumCorrelation(threshold)}
              onChange={e =>
                chart.updateAttribute(
                  "correlate.threshold",
                  minimumCorrelationToWeight(parseFloat(e.target.value))
                )
              }
            />
          </Tooltip>
        </Flex>
        <Tooltip content={`Metrics with a Correlation above ${minimum}`}>
          <TextSmall>{minimum}</TextSmall>
        </Tooltip>
      </Flex>
    </Flex>
  )
}

export default Controls
