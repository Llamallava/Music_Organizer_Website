import type { KeyboardEvent, ReactNode } from 'react'
import { Reorder, useDragControls } from 'framer-motion'
import { GripIcon } from './icons'

type SortableItemProps = {
  value: string
  /** What's being moved, for screen readers. */
  label: string
  className?: string
  /** The pointer let go after a drag. */
  onDrop: () => void
  /** An arrow key was pressed on the handle. */
  onStep: (direction: -1 | 1) => void
  children: ReactNode
}

/**
 * A row in a Reorder.Group that moves by its handle: drag it, or focus it and use the
 * arrow keys. The rest of the row stays free for links, buttons and scrolling.
 */
export function SortableItem({ value, label, className, onDrop, onStep, children }: SortableItemProps) {
  const controls = useDragControls()

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    const handle = event.currentTarget
    onStep(event.key === 'ArrowUp' ? -1 : 1)
    // Moving the row in the page can drop focus; keep it on the handle for the next press.
    requestAnimationFrame(() => handle.focus())
  }

  return (
    <Reorder.Item
      value={value}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      className={`sortable${className ? ` ${className}` : ''}`}
      whileDrag={{ backgroundColor: '#1c1836', boxShadow: '0 12px 32px rgba(0, 0, 0, 0.55)' }}
    >
      <button
        type="button"
        className="sortable-handle"
        aria-label={`Move ${label}`}
        title="Drag, or use the up and down arrow keys"
        onPointerDown={(event) => controls.start(event)}
        onKeyDown={onKeyDown}
      >
        <GripIcon size={16} />
      </button>
      {children}
    </Reorder.Item>
  )
}
