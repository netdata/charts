import "@testing-library/jest-dom"
import { renderWithChart } from "@jest/testUtilities"
import AlertTimeline from "."

const renderedAt = Date.UTC(2024, 0, 1, 12, 0, 0)

const renderTimeline = transitions =>
  renderWithChart(<AlertTimeline />, {
    attributes: {
      after: -600,
      before: 0,
      renderedAt,
      overlays: { alertTransitions: { transitions } },
    },
  })

describe("alert timeline", () => {
  it("positions transitions against the chart date window", () => {
    const { container } = renderTimeline([{ timestamp: renderedAt / 1000 - 300, to: "warning" }])

    const segment = container.querySelector("[style*='background-color']")

    expect(segment.style.left).toBe("50%")
    expect(segment.style.width).toBe("50%")
  })

  it("ignores transitions without a target state", () => {
    expect(() => renderTimeline([{ timestamp: renderedAt / 1000 - 300 }])).not.toThrow()
  })
})
