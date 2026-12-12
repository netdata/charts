import "@testing-library/jest-dom"
import { act, fireEvent, screen } from "@testing-library/react"
import { makeTestChart, renderWithChart } from "@jest/testUtilities"
import DraftAnnotation from "./draft"

const timestamp = 1000
const windowAfter = 400
const windowBefore = 1600

const renderBar = (attributes = {}) => {
  const { chart } = makeTestChart({
    attributes: {
      designFlavour: "modern",
      clickX: [timestamp * 1000, null],
      draftAnnotation: { timestamp, createdAt: new Date(), status: "draft" },
      ...attributes,
    },
  })
  chart.getUI().getXAxisRange = () => [windowAfter * 1000, windowBefore * 1000]
  renderWithChart(<DraftAnnotation />, { chart })
  return { chart }
}

const periodOf = (chart, [start, end]) =>
  `${chart.formatTime(start * 1000)}–${chart.formatTime(end * 1000)}`

describe("click actions mark range", () => {
  it("offers the mark action first, naming the range it will mark", () => {
    const { chart } = renderBar({ markRange: true })

    const mark = screen.getByTestId("click-actions-mark")

    expect(mark).toHaveTextContent(`Mark ${periodOf(chart, [900, 1100])}`)
    expect(screen.getByTestId("click-actions").querySelector("button")).toBe(mark)
  })

  it("marks the range and clears the pinned point", () => {
    const { chart } = renderBar({ markRange: true })

    act(() => fireEvent.click(screen.getByTestId("click-actions-mark")))

    expect(chart.getAttribute("overlays").highlight.range).toEqual([900, 1100])
    expect(chart.getAttribute("draftAnnotation")).toBeNull()
    expect(chart.getAttribute("clickX")).toBeNull()
  })

  it("is absent when no range can be built", () => {
    const { chart } = makeTestChart({
      attributes: {
        designFlavour: "modern",
        markRange: true,
        draftAnnotation: { timestamp: 102, createdAt: new Date(), status: "draft" },
      },
    })
    chart.getUI().getXAxisRange = () => [100000, 105000]
    renderWithChart(<DraftAnnotation />, { chart })

    expect(screen.queryByTestId("click-actions-mark")).not.toBeInTheDocument()
    expect(screen.getByTestId("click-actions")).toBeInTheDocument()
  })

  it("is absent when markRange is off, leaving the other actions", () => {
    renderBar()

    expect(screen.queryByTestId("click-actions-mark")).not.toBeInTheDocument()
    expect(screen.getByTestId("click-actions-annotate")).toBeInTheDocument()
    expect(screen.getByTestId("click-actions-copy")).toBeInTheDocument()
    expect(screen.getByTestId("click-actions-clear")).toBeInTheDocument()
    expect(screen.getByTestId("click-actions-close")).toBeInTheDocument()
  })
})
