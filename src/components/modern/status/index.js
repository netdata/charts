import styled from "styled-components"
import { Box, Flex, TextSmall, getColor } from "@netdata/netdata-ui"
import Tooltip from "@/components/tooltip"
import { radius } from "@/components/modern/tokens"
import { Dot } from "@/components/modern/dot"
import { capNames, getClearDescription, getStatusLabel, openAlertsLabelSuffix } from "./summary"

export * from "./summary"

const dotColors = { clear: "success", warning: "warning", critical: "bright" }

export const statusInk = { warning: "text", critical: "bright" }

const Holder = styled(Flex).attrs(({ onClick }) => ({
  round: radius.pill,
  cursor: onClick ? "pointer" : "default",
}))`
  outline: none;

  &:focus-visible {
    box-shadow: 0 0 0 2px ${getColor("primary")};
  }
`

const Label = styled(Box).attrs({ as: "span" })`
  font-size: 11px;
  line-height: 16px;
  font-weight: ${({ isStrong }) => (isStrong ? 700 : 600)};
  white-space: nowrap;
  color: ${({ tone, theme }) => getColor(tone)({ theme })};
`

const toLines = description =>
  (Array.isArray(description) ? description : [description]).filter(Boolean)

export const StatusDetails = ({ description, names = [] }) => {
  const { shown, more } = capNames(names)

  return (
    <Flex column gap={0.5}>
      {toLines(description).map(line => (
        <TextSmall key={line}>{line}</TextSmall>
      ))}
      {shown.map(name => (
        <TextSmall key={name} strong data-testid="modernStatus-name">
          {name}
        </TextSmall>
      ))}
      {more > 0 && <TextSmall data-testid="modernStatus-more">{`${more} more`}</TextSmall>}
    </Flex>
  )
}

const describe = ({ status, count, description, names }) => {
  if (status === "clear") return toLines(description).join(". ")
  const lines = [getStatusLabel({ status, count }), ...toLines(description), ...names]
  return lines.join(", ")
}

export const getActivationProps = onActivate =>
  onActivate
    ? {
        role: "button",
        "aria-haspopup": "menu",
        onClick: onActivate,
        onKeyDown: event => {
          if (event.key !== "Enter" && event.key !== " ") return
          event.preventDefault()
          onActivate()
        },
      }
    : { role: "status" }

const StatusIndicator = ({
  status,
  count,
  names = [],
  description: givenDescription,
  onActivate,
  hideLabel = false,
  "data-testid": testId = "modernStatus",
  ...rest
}) => {
  if (status !== "clear" && status !== "warning" && status !== "critical") return null

  const description =
    status === "clear" && !toLines(givenDescription).length
      ? getClearDescription(0)
      : givenDescription
  const isCritical = status === "critical"
  const label = status === "clear" ? null : getStatusLabel({ status, count })
  const activation = getActivationProps(onActivate)
  const details = hideLabel && label ? [label, ...toLines(description)] : description

  return (
    <Tooltip content={<StatusDetails description={details} names={names} />} align="bottom">
      <Holder
        alignItems="center"
        flex={false}
        tabIndex={0}
        aria-label={`${describe({ status, count, description, names })}${onActivate ? openAlertsLabelSuffix : ""}`}
        gap={1.5}
        padding={isCritical ? [0.5, 2] : [0.5, 0]}
        background={isCritical ? "error" : undefined}
        data-testid={testId}
        data-status={status}
        {...activation}
        {...rest}
      >
        <Dot background={dotColors[status]} data-testid="modernStatus-dot" />
        {!!label && !hideLabel && (
          <Label tone={statusInk[status]} isStrong={isCritical} data-testid="modernStatus-label">
            {label}
          </Label>
        )}
      </Holder>
    </Tooltip>
  )
}

export default StatusIndicator
