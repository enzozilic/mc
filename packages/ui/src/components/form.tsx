import * as React from 'react';
import { cn } from '../cn';

const control =
  'w-full rounded-md border border-border-strong bg-surface text-sm text-fg shadow-xs transition-[border-color,box-shadow] duration-150 placeholder:text-subtle hover:border-subtle focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:opacity-60 aria-[invalid=true]:border-danger aria-[invalid=true]:ring-danger/20';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(control, 'h-9 px-3', className)} {...props} />
));
Input.displayName = 'Input';

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select ref={ref} className={cn(control, 'h-9 pr-8 pl-3', className)} {...props} />
));
Select.displayName = 'Select';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(control, 'min-h-24 px-3 py-2 leading-relaxed', className)}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export function Label({
  className,
  required,
  children,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement> & { required?: boolean }) {
  const label = (
    <label className={cn('text-[13px] font-medium text-fg', className)} {...props}>
      {children}
    </label>
  );
  if (!required) return label;
  // El asterisco va fuera de la etiqueta: no altera el nombre accesible del campo
  // (el campo ya expone `required`).
  return (
    <span className="inline-flex items-baseline gap-0.5">
      {label}
      <span aria-hidden className="text-[13px] text-danger">
        *
      </span>
    </span>
  );
}

export function FieldHint({ children, id }: { children?: React.ReactNode; id?: string }) {
  if (!children) return null;
  return (
    <p id={id} className="text-xs text-muted">
      {children}
    </p>
  );
}

export function FieldError({ children, id }: { children?: React.ReactNode; id?: string }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="text-[13px] font-medium text-danger">
      {children}
    </p>
  );
}
