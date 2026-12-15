export function localizeFormRules<T>(rules: T[], translate: (value: string) => string): T[] {
  const visit = (value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const rule = value as Record<string, unknown>;
    for (const key of ["title", "info", "label", "placeholder", "message"]) if (typeof rule[key] === "string") rule[key] = translate(rule[key]);
    if (rule.props && typeof rule.props === "object") {
      const props = rule.props as Record<string, unknown>;
      for (const key of ["placeholder", "emptyText", "loadingText", "activeText", "inactiveText", "noDataText", "noMatchText"]) if (typeof props[key] === "string") props[key] = translate(props[key]);
    }
    for (const key of ["children", "options", "validate"]) if (Array.isArray(rule[key])) for (const child of rule[key]) visit(child);
    if (Array.isArray(rule.control)) for (const control of rule.control) if (control && typeof control === "object" && Array.isArray(control.rule)) for (const child of control.rule) visit(child);
  };
  for (const rule of rules) visit(rule);
  return rules;
}
