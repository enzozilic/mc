'use client';

import { useFormStatus } from 'react-dom';
import { Button, type ButtonProps } from '@atalaya/ui';

/** Botón de envío que muestra progreso mientras la acción del servidor responde. */
export function SubmitButton(props: ButtonProps) {
  const { pending } = useFormStatus();
  return <Button type="submit" loading={pending} {...props} />;
}
