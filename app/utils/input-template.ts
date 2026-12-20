// Insert every field as literal text in one pass. String replacements would
// interpret $$, $&, $' and the dollar-backtick sequence inside formulas,
// program snippets and attached documents. Never re-expand a student's text.
export function applyInputTemplate(
  template: string,
  fields: Record<string, string> & { input: string },
) {
  if (!template || fields.input.startsWith(template)) return fields.input;
  const source = template.includes("{{input}}")
    ? template
    : template + "\n{{input}}";
  return source.replace(/\{\{([a-zA-Z]+)\}\}/g, (full, key) =>
    Object.hasOwn(fields, key) ? fields[key] : full,
  );
}
