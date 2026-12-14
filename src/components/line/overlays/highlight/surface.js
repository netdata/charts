import styled from "styled-components"
import { Flex, getColor } from "@netdata/netdata-ui"

export const StyledHighlight = styled(Flex).attrs({
  justifyContent: "center",
  alignItems: "center",
  gap: 2,
  height: "40px",
  alignSelf: "center",
  round: true,
  width: { min: "70px" },
  padding: [1, 2],
  border: { side: "all", color: "borderSecondary" },
})`
  background-color: ${getColor("popoverBackground")}80;
`

export const Divider = styled(Flex)`
  background: ${getColor("borderSecondary")};
  height: 16px;
  width: 1px;
`
