export interface BrandTemplate {
  id: string;
  name: string;
  description: string;
  primaryColor: string;
  accentColor: string;
  fontFamily: string;
  headingFont: string;
  backgroundColor: string;
  cardColor: string;
  sidebarColor: string;
  radius: string;
}

/** Curated starting points. Admins can apply one and then fine-tune every value. */
export const BRAND_TEMPLATES: BrandTemplate[] = [
  { id: "academy", name: "Academy Navy", description: "Trusted and professional", primaryColor: "#1E3A5F", accentColor: "#E63329", fontFamily: "DM Sans", headingFont: "Plus Jakarta Sans", backgroundColor: "#F7F8FA", cardColor: "#FFFFFF", sidebarColor: "#FFFFFF", radius: "0.625rem" },
  { id: "modern", name: "Modern Orange", description: "Warm and energetic", primaryColor: "#C2410C", accentColor: "#F59E0B", fontFamily: "Inter", headingFont: "Poppins", backgroundColor: "#FFF9F5", cardColor: "#FFFFFF", sidebarColor: "#FFF4E8", radius: "1rem" },
  { id: "emerald", name: "Emerald Learning", description: "Fresh and optimistic", primaryColor: "#047857", accentColor: "#65A30D", fontFamily: "Nunito", headingFont: "Montserrat", backgroundColor: "#F4FAF7", cardColor: "#FFFFFF", sidebarColor: "#ECFDF5", radius: "1rem" },
  { id: "ocean", name: "Ocean Blue", description: "Clear and approachable", primaryColor: "#0369A1", accentColor: "#0891B2", fontFamily: "Inter", headingFont: "Plus Jakarta Sans", backgroundColor: "#F3F9FC", cardColor: "#FFFFFF", sidebarColor: "#EAF7FC", radius: "0.75rem" },
  { id: "royal", name: "Royal Purple", description: "Creative and premium", primaryColor: "#6D28D9", accentColor: "#DB2777", fontFamily: "Lato", headingFont: "Playfair Display", backgroundColor: "#FAF7FF", cardColor: "#FFFFFF", sidebarColor: "#F4ECFF", radius: "1.25rem" },
  { id: "rose", name: "Rose Studio", description: "Friendly and expressive", primaryColor: "#BE185D", accentColor: "#EA580C", fontFamily: "Nunito", headingFont: "Poppins", backgroundColor: "#FFF7FA", cardColor: "#FFFFFF", sidebarColor: "#FFF0F5", radius: "1.25rem" },
  { id: "slate", name: "Slate Minimal", description: "Quiet and focused", primaryColor: "#334155", accentColor: "#0F766E", fontFamily: "Source Sans 3", headingFont: "Work Sans", backgroundColor: "#F8FAFC", cardColor: "#FFFFFF", sidebarColor: "#F1F5F9", radius: "0.375rem" },
  { id: "indigo", name: "Indigo Focus", description: "Modern and confident", primaryColor: "#4338CA", accentColor: "#7C3AED", fontFamily: "Roboto", headingFont: "Montserrat", backgroundColor: "#F7F7FF", cardColor: "#FFFFFF", sidebarColor: "#EEEEFF", radius: "0.875rem" },
];

export const isHexColor = (value: string): boolean => /^#[0-9a-f]{6}$/i.test(value.trim());

export function matchingBrandTemplate(
  primaryColor: string,
  accentColor: string,
  details?: Pick<BrandTemplate, "fontFamily" | "headingFont" | "backgroundColor" | "cardColor" | "sidebarColor" | "radius">,
): string | undefined {
  return BRAND_TEMPLATES.find(
    (template) => template.primaryColor.toLowerCase() === primaryColor.toLowerCase()
      && template.accentColor.toLowerCase() === accentColor.toLowerCase()
      && (!details || (
        template.fontFamily === details.fontFamily
        && template.headingFont === details.headingFont
        && template.backgroundColor.toLowerCase() === details.backgroundColor.toLowerCase()
        && template.cardColor.toLowerCase() === details.cardColor.toLowerCase()
        && template.sidebarColor.toLowerCase() === details.sidebarColor.toLowerCase()
        && template.radius === details.radius
      )),
  )?.id;
}
