import { useCallback, useLayoutEffect, useRef } from "react"

const searchSelector = '[data-testid="table-global-search-filter"]'

const useSearchFocus = searching => {
  const containerRef = useRef(null)
  const restoreRef = useRef(false)

  const preserveSearchFocus = useCallback(() => {
    restoreRef.current =
      containerRef.current?.querySelector(searchSelector) === document.activeElement
  }, [])

  useLayoutEffect(() => {
    if (!restoreRef.current) return

    const input = containerRef.current?.querySelector(searchSelector)
    input?.focus()
    input?.setSelectionRange(input.value.length, input.value.length)
    restoreRef.current = false
  }, [searching])

  return { containerRef, preserveSearchFocus }
}

export default useSearchFocus
