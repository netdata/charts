import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import "@testing-library/jest-dom"
import { renderWithChart, makeTestChart } from "@jest/testUtilities"
import { filterDropdownsPayload } from "../../../../fixtures/filterDropdowns"
import Nodes from "."

describe("nodes dropdown", () => {
  it("drops instance rows of instances that no longer exist", async () => {
    const { chart } = makeTestChart({
      attributes: { designFlavour: "default", nodesExpanded: { 0: true } },
      mockData: filterDropdownsPayload,
    })
    chart.doneFetch(filterDropdownsPayload)
    await waitFor(() => expect(chart.getAttribute("loaded")).toBe(true))
    renderWithChart(<Nodes />, { chart })
    await act(async () => chart.updateAttribute("instances", {}))
    fireEvent.click(screen.getAllByRole("button")[0])

    expect(screen.getByText("prod-edge-1")).toBeInTheDocument()
    expect(screen.queryByText("system.load@prod-edge-1")).not.toBeInTheDocument()
  })
})
