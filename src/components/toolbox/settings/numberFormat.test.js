import "@testing-library/jest-dom"
import { screen, fireEvent } from "@testing-library/react"
import { renderWithChart } from "@jest/testUtilities"
import NumberFormat from "./numberFormat"

it("labels scale options with the base unit, not the incoming prefixed unit", async () => {
  const { user } = renderWithChart(<NumberFormat />, {
    attributes: { units: ["KiBy/s"], desiredUnits: ["auto"] },
  })

  await user.click(screen.getByRole("combobox"))

  expect(screen.getByText("Ki By/s")).toBeInTheDocument()
  expect(screen.getByText("Mi By/s")).toBeInTheDocument()
  expect(screen.queryByText("Ki KiBy/s")).not.toBeInTheDocument()
})

// temperature units render a Temperature select ahead of Scale
const openScale = async user => {
  const selects = screen.getAllByRole("combobox")
  await user.click(selects[selects.length - 1])
}

it("offers Fahrenheit for a Celsius chart, labelled by its symbol", async () => {
  const { user } = renderWithChart(<NumberFormat />, {
    attributes: { units: ["Cel"], desiredUnits: ["auto"] },
  })

  await openScale(user)

  expect(screen.getByText("°F")).toBeInTheDocument()
  expect(screen.queryByText("[degF]")).not.toBeInTheDocument()
})

it("offers Celsius for a Fahrenheit chart", async () => {
  const { user } = renderWithChart(<NumberFormat />, {
    attributes: { units: ["[degF]"], desiredUnits: ["auto"] },
  })

  await openScale(user)

  expect(screen.getByText("°C")).toBeInTheDocument()
})

it("clamps decimal places to the declared 0..6 integer range", () => {
  const { chart } = renderWithChart(<NumberFormat />, {
    attributes: { units: ["By"], desiredUnits: ["auto"] },
  })
  const input = screen.getByRole("spinbutton")

  fireEvent.change(input, { target: { value: "101" } })
  expect(chart.getAttribute("staticFractionDigits")).toBe(6)

  fireEvent.change(input, { target: { value: "-3" } })
  expect(chart.getAttribute("staticFractionDigits")).toBe(0)

  fireEvent.change(input, { target: { value: "2.7" } })
  expect(chart.getAttribute("staticFractionDigits")).toBe(2)
})
