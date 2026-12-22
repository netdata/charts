import { Fragment, memo, useState } from "react"
import styled from "styled-components"
import { Drop, Flex, TextNano } from "@netdata/netdata-ui"
import moreIcon from "@netdata/netdata-ui/dist/components/icon/assets/more.svg"
import Icon, { Button } from "@/components/icon"
import { useAttributeValue, useChart } from "@/components/provider"
import {
  Divider as MenuDivider,
  Item,
  MenuHeading,
  Panel,
  dropProps,
  useMenuNavigation,
} from "@/components/modern/menu"
import { getDateDiff } from "@/components/line/indicators"
import CorrelationItem from "./correlation"
import { StyledHighlight, Divider } from "./surface"
import usePeriodText from "./usePeriodText"
import { zoomToRange } from "./zoomIn"

export { Divider }

const MoreButton = styled(Button)`
  pointer-events: all;
`

const groupRuns = actions =>
  actions.reduce((runs, action) => {
    const last = runs[runs.length - 1]
    if (last && last.group === action.group) last.actions.push(action)
    else runs.push({ group: action.group, actions: [action] })
    return runs
  }, [])

const RangeMenu = ({ id, target, range, period, onClose }) => {
  const chart = useChart()
  const rangeActions = useAttributeValue("rangeActions")
  const hasCorrelation = useAttributeValue("hasCorrelation")
  const { ref, onKeyDown } = useMenuNavigation("highlight-actions-menu")

  const hostActions =
    (typeof rangeActions === "function" && rangeActions({ chart, range, period })) || []

  const chartActions = [
    { id: "zoom", label: "Zoom to selection", onSelect: () => zoomToRange(chart, id) },
    { id: "clear", label: "Clear highlight", onSelect: () => chart.markRange(null) },
  ]

  const renderItem = action => (
    <Item
      key={action.id}
      icon={action.icon}
      data-testid={`highlight-action-${action.id}`}
      onClick={() => {
        onClose()
        action.onSelect()
      }}
    >
      {action.label}
    </Item>
  )

  return (
    <Drop
      target={target}
      onEsc={onClose}
      onClickOutside={onClose}
      data-toolbox={chart.getId()}
      {...dropProps}
      align={{ bottom: "top", right: "right" }}
      margin={[0, 0, 1]}
      stretch={false}
    >
      <Panel ref={ref} role="menu" data-testid="highlight-actions-menu" onKeyDown={onKeyDown}>
        {groupRuns(hostActions).map(({ group, actions }, index, runs) => (
          <Fragment key={actions[0].id}>
            {group && <MenuHeading>{group}</MenuHeading>}
            {actions.map(renderItem)}
            {group && index < runs.length - 1 && <MenuDivider />}
          </Fragment>
        ))}
        {hasCorrelation && <CorrelationItem range={range} onClose={onClose} />}
        {(hostActions.length > 0 || hasCorrelation) && <MenuDivider />}
        {chartActions.map(renderItem)}
      </Panel>
    </Drop>
  )
}

const Highlight = ({ id }) => {
  const focused = useAttributeValue("focused")
  const overlays = useAttributeValue("overlays")
  const range = overlays[id]?.range
  const period = usePeriodText(range || [0, 0])
  const [target, setTarget] = useState(null)
  const [open, setOpen] = useState(false)

  if (!focused && open) setOpen(false)

  if (!range || !focused) return null

  const [after, before] = range

  return (
    <StyledHighlight>
      <Flex column gap={0.5}>
        <TextNano strong color="textLite">
          <TextNano as="span" strong textTransform="uppercase" color="textLite">
            Range
          </TextNano>
          {` · ${getDateDiff(after, before)}`}
        </TextNano>
        <TextNano strong>{period}</TextNano>
      </Flex>
      <Divider />
      <MoreButton
        ref={setTarget}
        icon={<Icon svg={moreIcon} size="20px" />}
        title="Range actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        data-testid="highlight-actions"
      />
      {open && target && (
        <RangeMenu
          id={id}
          target={target}
          range={range}
          period={period}
          onClose={() => setOpen(false)}
        />
      )}
    </StyledHighlight>
  )
}

export default memo(Highlight)
