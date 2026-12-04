import { useAttributeValue } from "@/components/provider"
import { tabs } from "../constants"

const useScope = () => {
  const tab = useAttributeValue("drawer.tab", tabs.window)
  const selection = useAttributeValue("overlays")?.highlight?.range

  return {
    selection,
    onSelection: tab === tabs.selectedArea && !!selection,
  }
}

export default useScope
