import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, type DefaultValues, type FieldValues, type Path } from 'react-hook-form';

import { fieldErrors } from '../../domain/usecases/auth';

type Schema = Parameters<typeof zodResolver>[0];

/** A form whose fields can also show what the server said about them. */
export function useServerForm<T extends FieldValues>(schema: Schema, defaultValues: DefaultValues<T>, fields: readonly Path<T>[]) {
  const form = useForm<T>({ resolver: zodResolver(schema) as never, defaultValues });
  const [formError, setFormError] = useState<string | null>(null);
  const showError = (e: unknown) => {
    const errors = fieldErrors(e, fields);
    errors.fields.forEach(([field, message]) => form.setError(field as Path<T>, { type: 'server', message }));
    setFormError(errors.form);
  };
  return { ...form, formError, setFormError, showError };
}
