import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useDismiss } from '../../hooks/useDismiss'
import { Button, type ButtonSize, type ButtonVariant } from './Button'
import { MoreIcon } from './icons'

export type MenuItem =
  | { type?: 'item'; label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean }
  | { type: 'separator' }
  | { type: 'label'; label: string }

type MenuProps = {
  items: MenuItem[]
  label: string
  /** Custom trigger content; defaults to a "more" icon. */
  trigger?: ReactNode
  triggerVariant?: ButtonVariant
  triggerSize?: ButtonSize
  align?: 'left' | 'right'
  placement?: 'below' | 'above'
  className?: string
  onOpenChange?: (open: boolean) => void
}

/** A button that opens a small list of actions. Closes on Escape, outside click, or selection. */
export function Menu({
  items,
  label,
  trigger,
  triggerVariant = 'ghost',
  triggerSize = 'sm',
  align = 'right',
  placement = 'below',
  className,
  onOpenChange,
}: MenuProps) {
  const [open, setOpenState] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const setOpen = (next: boolean) => {
    setOpenState(next)
    onOpenChange?.(next)
  }
  useDismiss(ref, open, () => setOpen(false))

  const position: CSSProperties = {
    [align === 'right' ? 'right' : 'left']: 0,
    ...(placement === 'below' ? { top: 'calc(100% + 6px)' } : { bottom: 'calc(100% + 6px)' }),
  }

  return (
    <div ref={ref} className={`relative ${className ?? ''}${open ? ' is-open' : ''}`}>
      <Button
        variant={triggerVariant}
        size={triggerSize}
        icon={!trigger}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation()
          event.preventDefault()
          setOpen(!open)
        }}
      >
        {trigger ?? <MoreIcon size={16} />}
      </Button>
      {open && (
        <div role="menu" className="menu" style={position}>
          {items.map((item, index) => {
            if (item.type === 'separator') return <div key={index} className="menu-sep" />
            if (item.type === 'label') return <div key={index} className="menu-label">{item.label}</div>
            return (
              <button
                key={index}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                className={`menu-item${item.danger ? ' is-danger' : ''}`}
                onClick={(event) => {
                  event.stopPropagation()
                  event.preventDefault()
                  setOpen(false)
                  item.onSelect()
                }}
              >
                {item.icon}
                {item.label}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
