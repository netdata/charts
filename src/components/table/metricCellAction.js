import styled from "styled-components"
import { VisuallyHidden } from "@netdata/netdata-ui"

const Button = styled.button`
  background: transparent;
  border: 0;
  padding: 0;
  width: 100%;
  color: inherit;
  font: inherit;
  cursor: pointer;
  &:hover {
    text-decoration: underline;
  }
  &:focus-visible {
    outline-offset: -2px;
  }
`

const getScope = (chart, id) =>
  chart
    .getDimensionGroups()
    .flatMap((group, index) =>
      group === "node" || group.startsWith("label:") ? [chart.getDimensionName(id, index)] : []
    )

const NameButton = styled(Button)`
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  text-align: left;
`

export const RowNameAction = ({ chart, id, enabled, children }) => {
  const target = enabled && id && chart.getTableRowTarget(id)
  if (!target) return children

  return (
    <NameButton type="button" onClick={() => chart.sdk.trigger("tableRowClick", chart, target)}>
      <VisuallyHidden>{`Open charts for ${getScope(chart, id).join(", ")}`}</VisuallyHidden>
      {children}
    </NameButton>
  )
}

const MetricCellAction = ({ chart, id, children }) => {
  const target = id && chart.getTableCellTarget(id)
  if (!target) return children

  const scope = getScope(chart, id)

  return (
    <Button type="button" onClick={() => chart.sdk.trigger("tableCellClick", chart, target)}>
      <VisuallyHidden>{`Open ${chart.intl(target.context)} chart for ${scope.join(", ")}`}</VisuallyHidden>
      {children}
    </Button>
  )
}

export default MetricCellAction
