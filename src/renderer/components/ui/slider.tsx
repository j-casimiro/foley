import * as React from "react"
import { cn } from "@/lib/utils"
import { Slider as SliderPrimitive } from "radix-ui"

type SliderProps = React.ComponentProps<typeof SliderPrimitive.Root> & {
  /** Draw a small tick at this value (e.g. 100% volume, centre pan). */
  mark?: number
  /** Fill from this value instead of from min (e.g. 0 for pan: nothing lit at centre). */
  origin?: number
}

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  mark,
  origin,
  ...props
}: SliderProps) {
  const _values = React.useMemo(
    () =>
      Array.isArray(value)
        ? value
        : Array.isArray(defaultValue)
          ? defaultValue
          : [min, max],
    [value, defaultValue, min, max]
  )
  const pct = (v: number) => ((v - min) / (max - min)) * 100
  const current = _values[0] ?? min

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      className={cn(
        "relative flex w-full touch-none items-center select-none data-[disabled]:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-44 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col",
        className
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className={cn(
          "relative grow overflow-hidden rounded-full bg-muted data-[orientation=horizontal]:h-1.5 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1.5"
        )}
      >
        {origin === undefined ? (
          <SliderPrimitive.Range
            data-slot="slider-range"
            className={cn(
              "absolute bg-primary data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full"
            )}
          />
        ) : (
          <span
            data-slot="slider-range"
            className="absolute h-full bg-primary"
            style={{
              left: `${Math.min(pct(origin), pct(current))}%`,
              width: `${Math.abs(pct(current) - pct(origin))}%`,
            }}
          />
        )}
      </SliderPrimitive.Track>
      {mark !== undefined && (
        <span
          data-mark
          aria-hidden
          className="pointer-events-none absolute top-1/2 h-3 w-px -translate-x-1/2 -translate-y-1/2 bg-muted-foreground/70"
          style={{ left: `${pct(mark)}%` }}
        />
      )}
      {Array.from({ length: _values.length }, (_, index) => (
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          key={index}
          className="relative z-10 block size-4 shrink-0 rounded-full border border-primary bg-white shadow-sm ring-ring/50 transition-[color,box-shadow] hover:ring-4 focus-visible:ring-4 focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50"
        />
      ))}
    </SliderPrimitive.Root>
  )
}

export { Slider }
