import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'quiet' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-ink text-salt hover:bg-ink/90',
  quiet: 'bg-transparent text-ink ring-1 ring-inset ring-ink hover:bg-ink hover:text-salt',
  danger: 'bg-alert text-white hover:brightness-110',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: Variant;
}

/** Buttons are at least 48px tall, so they can be pressed with a thumb on a moving bus. */
export function Button({
  variant = 'primary',
  className = '',
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-12 items-center justify-center rounded-[4px] px-6 text-base font-semibold transition-colors disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  );
}
