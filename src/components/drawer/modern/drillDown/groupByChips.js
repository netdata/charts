import { Button, Flex } from "@netdata/netdata-ui"
import crossSmall from "@netdata/netdata-ui/dist/components/icon/assets/cross_s.svg"
import { useChart, useAttributeValue } from "@/components/provider/selectors"
import Icon from "@/components/icon"
import GroupBy from "@/components/filterToolbox/groupBy"
import { radius } from "@/components/modern/tokens"
import updateDrilldownGroupBy from "../../drillDown/updateGroupBy"
import { actionProps } from "../parts"

const defaultGroupBy = ["node", "instance", "dimension"]
const noLabels = []

const chipProps = {
  height: "24px",
  alignItems: "center",
  justifyContent: "center",
}

const addChipProps = {
  ...chipProps,
  chevron: false,
  "aria-label": "Group by",
  width: "auto",
  round: radius.pill,
  border: { side: "all", color: "borderSecondary" },
  padding: [0.25, 2],
  textProps: { color: "text", flex: false },
}

const levelName = (level, groupByLabel) => {
  if (level !== "label") return level
  return groupByLabel.length > 1 ? `${groupByLabel.length} labels` : groupByLabel[0] || level
}

const GroupByChips = ({ levels }) => {
  const chart = useChart()
  const groupBy = useAttributeValue("drilldown.groupBy", defaultGroupBy)
  const groupByLabel = useAttributeValue("drilldown.groupByLabel", noLabels)

  const remove = level =>
    updateDrilldownGroupBy(chart, [
      ...groupBy.filter(value => value !== "label" && value !== level).map(value => ({ value })),
      ...(level === "label" ? [] : groupByLabel.map(value => ({ value, isLabel: true }))),
    ])

  return (
    <Flex gap={1} alignItems="center" flexWrap data-testid="drilldown-group-by-chips">
      {levels.map(level => {
        const name = levelName(level, groupByLabel)

        return (
          <Button
            key={level}
            {...actionProps}
            compact
            aria-label={`Remove ${name} grouping`}
            onClick={() => remove(level)}
          >
            <Flex as="span" alignItems="center" gap={1}>
              {name}
              <Icon svg={crossSmall} size="12px" color="textLite" />
            </Flex>
          </Button>
        )
      })}
      <GroupBy
        groupByKey="drilldown.groupBy"
        groupByLabelKey="drilldown.groupByLabel"
        sortByKey="drilldown.groupBySortBy"
        expandedKey="drilldown.groupByExpanded"
        onChange={selected => updateDrilldownGroupBy(chart, selected)}
        trackingId="drilldown-group-by"
        emptyMessage="Deselecting everything will use GROUP BY NODE, INSTANCE, DIMENSION by default"
        label="+ Group by"
        secondaryLabel=""
        labelProps={addChipProps}
      />
    </Flex>
  )
}

export default GroupByChips
