import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router-dom'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-solid'
export type ButtonSize = 'sm' | 'md' | 'lg'

type StyleProps = {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Square icon-only button. Give it an aria-label. */
  icon?: boolean
  block?: boolean
}

const buttonClass =({ variant = 'secondary', size = 'md', icon, block }: StyleProps, extra?: string) =>
  [
    'btn',
    `btn-${variant}`,
    size !== 'md' && `btn-${size}`,
    icon && 'btn-icon',
    block && 'btn-block',
    extra,
  ]
    .filter(Boolean)
    .join(' ')

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & StyleProps & { children?: ReactNode }

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, icon, block, className, type = 'button', ...props },
  ref,
) {
  return <button ref={ref} type={type} className={buttonClass({ variant, size, icon, block }, className)} {...props} />
})

type ButtonLinkProps = LinkProps & StyleProps

/** A router link styled as a button. */
export function ButtonLink({ variant, size, icon, block, className, ...props }: ButtonLinkProps) {
  return <Link className={buttonClass({ variant, size, icon, block }, className)} {...props} />
}
