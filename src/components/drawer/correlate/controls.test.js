import { fireEvent, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import { renderWithChart } from "@jest/testUtilities"
import Controls from "./controls"

describe("Correlate controls", () => {
  it("states the threshold as a minimum Correlation score", () => {
    renderWithChart(<Controls />, {
      attributes: { locale: "en-US", correlate: { threshold: 0.005 } },
    })

    expect(screen.getByText("Minimum Correlation:")).toBeInTheDocument()
    expect(screen.getByRole("slider", { name: "Minimum Correlation" })).toBeInTheDocument()
    expect(screen.getByText("99.5%")).toBeInTheDocument()
    expect(screen.queryByText(/weight/i)).not.toBeInTheDocument()
  })

  it("shows the displayed minimum correlation on the slider", () => {
    renderWithChart(<Controls />, {
      attributes: { locale: "en-US", correlate: { threshold: 0.01 } },
    })
    const slider = screen.getByRole("slider", { name: "Minimum Correlation" })

    expect(slider).toHaveValue("99")
    expect(slider).toHaveAttribute("min", "0")
    expect(slider).toHaveAttribute("max", "99.9")
    expect(slider).toHaveAttribute("step", "0.1")
    expect(slider).toHaveAttribute("aria-valuetext", "99.0%")
  })

  it("writes the displayed minimum with the chart's decimal separator", () => {
    renderWithChart(<Controls />, {
      attributes: { locale: "de-DE", correlate: { threshold: 0.005 } },
    })

    expect(screen.getByText("99,5%")).toBeInTheDocument()
    expect(screen.getByRole("slider", { name: "Minimum Correlation" })).toHaveAttribute(
      "aria-valuetext",
      "99,5%"
    )
  })

  it("can represent and restore a saved 99.5% minimum", () => {
    const { chart } = renderWithChart(<Controls />, {
      attributes: { locale: "en-US", correlate: { threshold: 0.005 } },
    })
    const slider = screen.getByRole("slider", { name: "Minimum Correlation" })

    expect(slider).toHaveValue("99.5")
    expect(slider).toHaveAttribute("aria-valuetext", "99.5%")

    fireEvent.change(slider, { target: { value: "80" } })
    fireEvent.change(slider, { target: { value: "99.5" } })

    expect(chart.getAttribute("correlate.threshold")).toBe(0.005)
  })

  it("raises the displayed minimum and lowers the saved weight when moved right", () => {
    const { chart } = renderWithChart(<Controls />, {
      attributes: { locale: "en-US", correlate: { threshold: 0.25 } },
    })
    const slider = screen.getByRole("slider", { name: "Minimum Correlation" })

    fireEvent.change(slider, { target: { value: "76" } })

    expect(chart.getAttribute("correlate.threshold")).toBe(0.24)
    expect(screen.getByText("76.0%")).toBeInTheDocument()
  })
})
