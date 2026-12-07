import { screen, act } from "@testing-library/react"
import "@testing-library/jest-dom"
import { renderWithChart } from "@jest/testUtilities"
import Explain, { definitions } from "./explain"

describe("Explain", () => {
  it("shows the sentence when the label is focused", async () => {
    const { user } = renderWithChart(<Explain content={definitions.peak}>Peak</Explain>)

    await user.tab()

    expect(screen.getByText("Peak")).toHaveFocus()
    expect(await screen.findByText(definitions.peak)).toBeInTheDocument()
    expect(screen.getByText("Peak")).toHaveAttribute("aria-describedby")
  })

  it("shows the sentence when the label is hovered", async () => {
    const { user } = renderWithChart(<Explain content={definitions.total}>Total</Explain>)

    await act(() => user.hover(screen.getByText("Total")))

    expect(await screen.findByText(definitions.total)).toBeInTheDocument()
  })

  it("builds the change sentence from the compared period", () => {
    expect(definitions.change("24 hours before")).toContain("24 hours before")
  })
})
