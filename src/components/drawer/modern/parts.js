import styled from "styled-components"
import { Box, Flex, H3, Skeleton, TextMicro, TextSmall, getSizeBy } from "@netdata/netdata-ui"
import { numerals } from "@/components/modern/numerals"

export const actionProps = {
  type: "button",
  neutral: true,
  flavour: "hollow",
  appearance: "surface",
}

export const pickerProps = { variant: "segmented", appearance: "raised", compact: true }

export const Findings = styled(Box).attrs({ background: "borderSecondary" })`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(${getSizeBy(24)}, 1fr));
  gap: ${getSizeBy(0.125)};
`

export const Figure = styled(H3).attrs({ margin: [0], color: "text" })`
  ${numerals}
  white-space: nowrap;
`

export const Row = styled(Flex).attrs({ alignItems: "center", gap: 2 })``

export const Bones = () => (
  <Flex column gap={2} aria-busy="true">
    <Skeleton width={16} height={6} />
    <Skeleton width="90%" />
    <Skeleton width="70%" />
  </Flex>
)

export const Note = props => <TextSmall color="textDescription" {...props} />

export const Cell = ({ title, children, action, ...rest }) => (
  <Flex column gap={2} padding={[3, 4]} background="cardBackground" {...rest}>
    <TextMicro color="textLite">{title}</TextMicro>
    <Flex column gap={1.5} flex>
      {children}
    </Flex>
    <Flex>{action}</Flex>
  </Flex>
)
