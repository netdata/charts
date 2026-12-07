import { useRef } from "react"
import { OverflowTooltip, TextSmall } from "@netdata/netdata-ui"

const options = { zIndex: 100 }

const TruncatedText = ({ Component = TextSmall, children, ...rest }) => {
  const ref = useRef()

  return (
    <>
      <Component ref={ref} truncate data-overflow-tooltip={children} {...rest}>
        {children}
      </Component>
      <OverflowTooltip containerRef={ref} options={options} />
    </>
  )
}

export default TruncatedText
