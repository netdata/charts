import { screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import { TextMicro } from "@netdata/netdata-ui"
import { renderWithChart } from "@jest/testUtilities"
import TruncatedText from "./truncatedText"

const longName = "quantum_hero_page_view_service_instance_with_a_long_name"

describe("TruncatedText", () => {
  it("keeps the full text in the element and as its overflow tooltip", () => {
    renderWithChart(<TruncatedText data-testid="name">{longName}</TruncatedText>)

    const name = screen.getByTestId("name")
    expect(name).toHaveTextContent(longName)
    expect(name).toHaveAttribute("data-overflow-tooltip", longName)
  })

  it("ellipsizes instead of wrapping", () => {
    renderWithChart(<TruncatedText data-testid="name">{longName}</TruncatedText>)

    const style = getComputedStyle(screen.getByTestId("name"))
    expect(style.textOverflow).toBe("ellipsis")
    expect(style.whiteSpace).toBe("nowrap")
    expect(style.overflow).toBe("hidden")
  })

  it("renders through the given text component", () => {
    renderWithChart(
      <TruncatedText Component={TextMicro} data-testid="unit">
        kilobits/s
      </TruncatedText>
    )

    expect(screen.getByTestId("unit")).toHaveAttribute("data-overflow-tooltip", "kilobits/s")
  })
})
