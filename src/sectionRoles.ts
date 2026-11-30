// Section roles, in their own module so schemas that pageSpec.ts itself imports (designStrategy.ts)
// can use them without an import cycle.
export const sectionRoles = ["hero", "features", "content", "gallery", "pricing", "faq", "contact", "cta", "footer", "menu"] as const;
