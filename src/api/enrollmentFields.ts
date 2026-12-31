import { apiEnabled, apiFetch } from "@/lib/api";

export type EnrollmentFieldType = "text" | "phone" | "email" | "date" | "select" | "textarea";
export type EnrollmentSection = "student" | "parent" | "other";

/** One configurable question of the enrollment form. The platform admin chooses them per tenant. */
export interface EnrollmentField {
  key: string;
  label: string;
  type: EnrollmentFieldType;
  section: EnrollmentSection;
  enabled: boolean;
  required: boolean;
  /** Always on and required. */
  locked: boolean;
  options?: string[] | null;
}

const OPTION_LABELS: Record<string, string> = {
  female: "Female", male: "Male", other: "Other", mother: "Mother", father: "Father", guardian: "Guardian",
  none: "Complete beginner", some: "Some exposure", confident: "Confident / advanced",
};

/** Built-in choices are stored as short codes; custom ones are shown as written. */
export function optionLabel(key: string, value: string): string {
  return key.startsWith("custom_") ? value : OPTION_LABELS[value] ?? value;
}

function field(key: string, label: string, type: EnrollmentFieldType, section: EnrollmentSection, required: boolean, options?: string[]): EnrollmentField {
  return { key, label, type, section, enabled: true, required, locked: key === "childName" || key === "dob", options };
}

/** The form as it was before it became configurable: demo mode, and the fallback if the list cannot be loaded. */
export const LEGACY_ENROLLMENT_FIELDS: EnrollmentField[] = [
  field("childName", "Student's full name", "text", "student", true),
  field("dob", "Date of birth", "date", "student", true),
  field("gender", "Gender", "select", "student", true, ["female", "male", "other"]),
  field("grade", "Grade / class", "text", "student", true),
  field("schoolName", "Current school", "text", "student", true),
  field("priorExperience", "Prior experience in this subject", "select", "student", false, ["none", "some", "confident"]),
  field("parentName", "Parent / guardian name", "text", "parent", true),
  field("relationship", "Relationship to student", "select", "parent", true, ["mother", "father", "guardian", "other"]),
  field("parentPhone", "Contact number", "phone", "parent", true),
  field("parentEmail", "Email", "email", "parent", false),
  field("emergencyContactName", "Emergency contact name", "text", "parent", true),
  field("emergencyContactPhone", "Emergency contact number", "phone", "parent", true),
  field("address", "Home address", "textarea", "parent", false),
  field("allergies", "Allergies or medical notes", "textarea", "other", false),
  field("notes", "Anything else we should know?", "textarea", "other", false),
];

export function getEnrollmentFields(): Promise<EnrollmentField[]> {
  if (!apiEnabled()) return Promise.resolve(LEGACY_ENROLLMENT_FIELDS);
  return apiFetch<EnrollmentField[]>("/api/enrollment-forms/fields");
}

/** Completed years on `today` for a yyyy-MM-dd birth date; null when it is missing or in the future. */
export function ageFromDob(dob: string, today = new Date()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dob);
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  const beforeBirthday = today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day);
  const age = today.getFullYear() - year - (beforeBirthday ? 1 : 0);
  return age < 0 ? null : age;
}
