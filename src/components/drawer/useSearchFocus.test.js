import { useState } from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import "@testing-library/jest-dom"
import useSearchFocus from "./useSearchFocus"

const Harness = ({ remountOnSearch = true }) => {
  const [query, setQuery] = useState("")
  const searching = Boolean(query)
  const { containerRef, preserveSearchFocus } = useSearchFocus(searching)

  return (
    <div ref={containerRef}>
      <input
        key={remountOnSearch && searching ? "search" : "browse"}
        data-testid="table-global-search-filter"
        value={query}
        onChange={event => {
          preserveSearchFocus()
          setQuery(event.target.value)
        }}
      />
      <button type="button">other</button>
    </div>
  )
}

describe("useSearchFocus", () => {
  it("keeps focus and the caret at the end when the search input remounts", () => {
    render(<Harness />)
    screen.getByTestId("table-global-search-filter").focus()

    fireEvent.change(screen.getByTestId("table-global-search-filter"), { target: { value: "abc" } })

    const input = screen.getByTestId("table-global-search-filter")

    expect(input).toHaveFocus()
    expect(input.selectionStart).toBe(3)
  })

  it("does not steal focus when the input was not focused", () => {
    render(<Harness />)
    screen.getByRole("button", { name: "other" }).focus()

    fireEvent.change(screen.getByTestId("table-global-search-filter"), { target: { value: "abc" } })

    expect(screen.getByTestId("table-global-search-filter")).not.toHaveFocus()
    expect(screen.getByRole("button", { name: "other" })).toHaveFocus()
  })
})
