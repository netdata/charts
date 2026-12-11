import { fireEvent, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import { renderWithChart, makeTestChart } from "@jest/testUtilities"
import { filterDropdownsPayload } from "../../../fixtures/filterDropdowns"
import Nodes from "./nodes"

const openNodes = async () => {
  const { chart } = makeTestChart({
    attributes: { designFlavour: "default" },
    mockData: filterDropdownsPayload,
  })
  chart.doneFetch(filterDropdownsPayload)
  await waitFor(() => expect(chart.getAttribute("loaded")).toBe(true))
  renderWithChart(<Nodes />, { chart })
  fireEvent.click(screen.getAllByRole("button")[0])
}

const resetButton = () => screen.getByText("reset").closest("button")

describe("classic table dropdown", () => {
  it("enables reset only after the selection changed", async () => {
    await openNodes()

    expect(resetButton()).toBeDisabled()

    fireEvent.click(screen.getByText("prod-db-1"))

    await waitFor(() => expect(resetButton()).not.toBeDisabled())
  })
})
