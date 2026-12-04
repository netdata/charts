import { act, screen, fireEvent } from "@testing-library/react"
import "@testing-library/jest-dom"
import { renderWithChart } from "@jest/testUtilities"
import Separator from "./separator"

const renderSeparator = (attributes = {}) =>
  renderWithChart(<Separator />, {
    attributes: { designFlavour: "modern", expandedHeight: 300, height: 400, ...attributes },
  })

const press = (key, options) =>
  fireEvent.keyDown(screen.getByRole("separator"), { key, ...options })

describe("Separator keyboard resizing", () => {
  it("exposes an accessible focusable separator in the modern flavour", () => {
    renderSeparator()

    const separator = screen.getByRole("separator", { name: "Resize details panel" })
    expect(separator).toHaveAttribute("tabindex", "0")
    expect(separator).toHaveAttribute("aria-orientation", "horizontal")
    expect(separator).toHaveAttribute("aria-valuenow", "300")
    expect(separator).toHaveAttribute("aria-valuemin", "150")
    expect(separator).toHaveAttribute("aria-valuemax", "600")
  })

  it("grows the drawer on ArrowUp and shrinks it on ArrowDown", () => {
    const { chart } = renderSeparator()

    press("ArrowUp")
    expect(chart.getAttribute("expandedHeight")).toBe(316)
    expect(chart.getAttribute("height")).toBe(384)

    press("ArrowDown")
    press("ArrowDown")
    expect(chart.getAttribute("expandedHeight")).toBe(284)
    expect(screen.getByRole("separator")).toHaveAttribute("aria-valuenow", "284")
  })

  it("uses the large step with Shift", () => {
    const { chart } = renderSeparator()

    press("ArrowUp", { shiftKey: true })
    expect(chart.getAttribute("expandedHeight")).toBe(380)
    press("ArrowDown", { shiftKey: true })
    press("ArrowDown", { shiftKey: true })
    expect(chart.getAttribute("expandedHeight")).toBe(220)
  })

  it("jumps to the limits with End and Home", () => {
    const { chart } = renderSeparator()

    press("End")
    expect(chart.getAttribute("expandedHeight")).toBe(600)
    press("Home")
    expect(chart.getAttribute("expandedHeight")).toBe(150)
  })

  it("clamps at the limits", () => {
    const { chart } = renderSeparator({ expandedHeight: 595 })

    press("ArrowUp", { shiftKey: true })
    expect(chart.getAttribute("expandedHeight")).toBe(600)

    act(() => chart.updateAttribute("expandedHeight", 155))
    press("ArrowDown", { shiftKey: true })
    expect(chart.getAttribute("expandedHeight")).toBe(150)
  })

  it("keeps the chart at its minimum height", () => {
    const { chart } = renderSeparator({ height: 205 })

    press("ArrowUp")
    expect(chart.getAttribute("height")).toBe(200)
  })

  it("ignores other keys", () => {
    const { chart } = renderSeparator()

    press("a")
    expect(chart.getAttribute("expandedHeight")).toBe(300)
  })

  it("is unchanged for the classic flavour", () => {
    const { chart } = renderSeparator({ designFlavour: "default" })

    expect(screen.queryByRole("separator")).not.toBeInTheDocument()
    expect(chart.getAttribute("expandedHeight")).toBe(300)
  })
})
