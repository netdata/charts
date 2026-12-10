import { screen } from "@testing-library/react"
import { renderWithChart } from "@jest/testUtilities"
import Proceeded, { Processing } from "./proceeded"

describe("Proceeded", () => {
  it("renders the processing message when there is no error", () => {
    renderWithChart(<Processing />)

    expect(screen.getByText("Processing")).toBeTruthy()
  })

  it("renders the error message when there is no default value", () => {
    renderWithChart(<Proceeded />, { attributes: { error: "Failed to load" } })

    expect(screen.getByText("Failed to load")).toBeTruthy()
  })
})
