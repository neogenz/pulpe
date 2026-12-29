import { type SchemaPath, validate } from '@angular/forms/signals';

/** Says nothing while one of the two is empty: `required` already does. */
export function fieldsMatch(
  confirmation: SchemaPath<string>,
  expected: SchemaPath<string>,
  kind: string,
): void {
  validate(confirmation, ({ value, valueOf }) =>
    value() && valueOf(expected) && value() !== valueOf(expected)
      ? { kind }
      : null,
  );
}
