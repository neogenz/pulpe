import { required, type SchemaPath, validate } from '@angular/forms/signals';

/** `required` accepts spaces, which the trim before sending turns into an empty text. */
export function requiredText(
  path: SchemaPath<string>,
  error: { readonly message?: string } = {},
): void {
  required(path, error);
  validate(path, ({ value }) =>
    value() !== '' && value().trim() === ''
      ? { kind: 'required', ...error }
      : null,
  );
}
