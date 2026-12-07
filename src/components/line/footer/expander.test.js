import { screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import { renderWithChart } from "@jest/testUtilities"
import initialAttributes from "@/sdk/initialAttributes"
import Expander from "./expander"

describe("Expander", () => {
  it("opens on the overview by default", () => {
    expect(initialAttributes.drawer.action).toBe("overview")
  })

  it("labels the classic expander with the comparison it lands on", () => {
    renderWithChart(<Expander />)

    expect(screen.getByTestId("chartExpander")).toHaveTextContent("Expand - Compare Periods")
  })

  it("describes the overview it opens on modern charts", async () => {
    const { user } = renderWithChart(<Expander />, {
      attributes: { designFlavour: "modern" },
    })

    await user.hover(screen.getByTestId("chartExpander"))

    expect(
      await screen.findByText(
        "Expand to access chart analysis tools - See what changed, the peak, top contributors and related metrics"
      )
    ).toBeInTheDocument()
  })

  it("describes the comparison it opens on classic charts", async () => {
    const { user } = renderWithChart(<Expander />)

    await user.hover(screen.getByTestId("chartExpander"))

    expect(
      await screen.findByText(
        "Expand to access chart analysis tools - Compare data across different time periods"
      )
    ).toBeInTheDocument()
  })
})
