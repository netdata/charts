import { Flex, TextMicro, TextSmall } from "@netdata/netdata-ui"
import { Swatch } from "@/components/modern/swatch"
import Meter from "@/components/modern/table/meter"
import { useChart } from "@/components/provider"
import dimensionColors from "@/sdk/makeChart/theme/dimensionColors"
import { nameColumn, correlationColumn, changeColumn, sparklineColumn } from "./columns"
import { ChangePill, useColors } from "./cells"
import { magnitudePercent } from "./summary"

const contextPalette = [1, 3, 4, 5, 6, 9, 10]

const MetricCell = ({ item, contextOrder }) => {
  const chart = useChart()
  const slot =
    contextPalette[Math.max(contextOrder.indexOf(item.context), 0) % contextPalette.length]

  return (
    <Flex gap={2} alignItems="stretch" width="100%">
      <Swatch
        swatchColor={dimensionColors[slot][chart.getThemeIndex()]}
        width="3px"
        round={0.5}
        alignSelf="stretch"
      />
      <Flex column gap={1} width={{ min: "0px" }}>
        <Flex gap={1.5} alignItems="baseline" flexWrap>
          <TextMicro color="textLite" whiteSpace="nowrap">
            {item.contextName}
          </TextMicro>
          <TextSmall
            title={`Metric: ${item.dimensionName}\nContext: ${item.context}\nNode: ${item.nodeName}`}
            whiteSpace="normal"
            wordBreak="break-word"
          >
            {item.dimensionName}
          </TextSmall>
        </Flex>
        <TextMicro color="textDescription" whiteSpace="normal" wordBreak="break-word">
          {item.nodeName}
        </TextMicro>
      </Flex>
    </Flex>
  )
}

const ChangeCell = ({ item }) => {
  const { rise, fall } = useColors()

  return (
    <Flex column gap={1.5}>
      <ChangePill item={item} testId="drawer-correlate-change" />
      {item.baselineAvg !== 0 && (
        <Meter
          value={magnitudePercent(item.percentChange)}
          color={item.percentChange >= 0 ? rise : fall}
        />
      )}
    </Flex>
  )
}

export const rankedColumns = (chart, contextOrder, latest) => {
  const name = nameColumn()
  const change = changeColumn(chart)

  return [
    {
      ...name,
      cell: ({ row }) => <MetricCell item={row.original} contextOrder={contextOrder} />,
    },
    correlationColumn(chart),
    { ...change, cell: ({ row }) => <ChangeCell item={row.original} /> },
    sparklineColumn(latest),
  ]
}
