import { cloneElement, isValidElement, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Loader2, UserRound } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSession } from "@/state/session";
import { getChildById } from "@/data/children";
import { COURSES } from "@/data/courses";
import { cn } from "@/lib/utils";
import { apiEnabled, userMessage } from "@/lib/api";
import { useBrand } from "@/lib/branding";
import { useApiData } from "@/api/hooks";
import { listCourseOptions } from "@/api/courses";
import { submitEnrollmentForm } from "@/api/parentPortal";
import { getMyAccount } from "@/api/account";
import {
  LEGACY_ENROLLMENT_FIELDS,
  ageFromDob,
  getEnrollmentFields,
  optionLabel,
  type EnrollmentField,
  type EnrollmentSection,
} from "@/api/enrollmentFields";
import { realEmail } from "@/lib/parentLogin";
import {
  DAYS_PER_WEEK_OPTIONS,
  GROUP_SLOTS_PER_DAY,
  SCHEDULE_DAYS,
  classHoursLabel,
  daySlotsComplete,
  splitSlots,
  timeBucket,
  timeOptionsFor,
} from "@/lib/schedulePreference";
import { getUserTimeZone } from "@/lib/datetime";
import { isAcademyClock, zoneCity } from "@/lib/familyTime";

const STEPS = ["Student Details", "Parent & Contact", "Course & Consent"] as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function phoneDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/** 10 local digits, or up to 13 with a country code (e.g. +91 98765 43210). */
function phoneError(value: string, label: string): string | undefined {
  if (!value.trim()) return `${label} is required.`;
  if (/[^\d\s()+-]/.test(value.trim())) return `${label} can only contain digits, spaces, + ( ) -.`;
  const digits = phoneDigits(value);
  if (digits.length < 10 || digits.length > 13) return `Enter a valid ${label.toLowerCase()} (10 digits, or up to 13 with country code).`;
  return undefined;
}

const PLACEHOLDERS: Record<string, string> = {
  childName: "e.g. Aarav Kapoor",
  grade: "e.g. Pre-K, Grade 2",
  schoolName: "e.g. Green Valley School",
  parentName: "e.g. Priya Kapoor",
  parentEmail: "you@email.com",
  emergencyContactName: "Another guardian / relative",
  address: "Street, city, state, PIN",
  allergies: "e.g. None, or specify allergies",
  notes: "Learning style, prior experience, goals…",
};

interface EnrollmentForm {
  // Student
  childName: string;
  dob: string;
  grade: string;
  gender: string;
  schoolName: string;
  priorExperience: string;
  // Parent & contact
  parentName: string;
  relationship: string;
  parentPhone: string;
  parentEmail: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  address: string;
  alternatePhone: string;
  city: string;
  /** Extra questions the platform admin added for this academy. */
  [custom: `custom_${string}`]: string;
  // Course & consent
  courseInterest: string;
  batchType: "group" | "individual" | "";
  /** How many days a week (1-7); the parent then picks exactly that many days and a time for each. */
  daysPerWeek: number | null;
  preferredDays: string[];
  /** Preferred start time per chosen day, e.g. { Mon: "16:00" }. */
  dayTimes: Record<string, string>;
  /** Coarse morning/afternoon/evening bucket of the earliest chosen day -- kept for older readers. */
  preferredTime: string;
  /** Date the family would like classes to start (yyyy-MM-dd). */
  startDate: string;
  allergies: string;
  notes: string;
  consent: boolean;
}

export default function ParentEnrollment() {
  const { toast } = useToast();
  const brand = useBrand();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { activeChildId, setActiveChildId, markEnrollmentComplete, userName, children: sessionChildren } = useSession();
  const usingApi = apiEnabled();

  const childId = params.get("childId") || activeChildId;
  // Real roster in API mode (the mock lookup is demo-only); the form itself registers
  // the child server-side, so in API mode it renders even before any child exists.
  const mockChild = usingApi ? undefined : getChildById(childId);
  const sessionChild = usingApi ? sessionChildren.find((c) => c.id === childId) ?? sessionChildren[0] : undefined;
  const child = usingApi
    ? sessionChild
      ? { id: sessionChild.id, name: sessionChild.name, grade: "", courseId: "" }
      : undefined
    : mockChild
      ? { id: mockChild.id, name: mockChild.name, grade: mockChild.grade, courseId: mockChild.courseId }
      : undefined;
  const childFirstName = child?.name.split(" ")[0];
  // Preferred times are picked on the family's own clock (class hours shown converted for families
  // abroad) and the zone travels with the answers so staff can read them in India time.
  const parentZone = getUserTimeZone();
  // Opened from a child the admission counselor already created (dashboard "Share class
  // preferences"): the form fills in that child's details instead of enrolling a new child.
  const requestedChildId = params.get("childId");
  const existingChildId =
    usingApi && requestedChildId && sessionChildren.some((c) => c.id === requestedChildId) ? requestedChildId : null;

  const [step, setStep] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Parent/contact fields carry over between children on the same account (same
  // parent, same address); everything else is this specific child's own answers and
  // must start blank for each one.
  function buildInitialForm(prev?: EnrollmentForm, carried: string[] = []): EnrollmentForm {
    return {
      ...Object.fromEntries(carried.map((key) => [key, (prev as unknown as Record<string, string>)?.[key] ?? ""])),
      childName: child?.name ?? "",
      dob: "",
      grade: child?.grade ?? "",
      gender: "",
      schoolName: "",
      priorExperience: "",
      parentName: prev?.parentName || (userName !== "Guest" ? userName : ""),
      relationship: prev?.relationship ?? "",
      parentPhone: prev?.parentPhone ?? "",
      parentEmail: prev?.parentEmail ?? "",
      emergencyContactName: prev?.emergencyContactName ?? "",
      emergencyContactPhone: prev?.emergencyContactPhone ?? "",
      address: prev?.address ?? "",
      alternatePhone: prev?.alternatePhone ?? "",
      city: prev?.city ?? "",
      courseInterest: child?.courseId ?? "",
      batchType: "",
      daysPerWeek: null,
      preferredDays: [],
      dayTimes: {},
      preferredTime: "",
      startDate: "",
      allergies: "",
      notes: "",
      consent: false,
    };
  }

  const [form, setForm] = useState<EnrollmentForm>(() => buildInitialForm());

  // Which questions this academy asks (chosen by the platform admin).
  const { data: apiFields, loading: fieldsLoading } = useApiData(() => getEnrollmentFields(), LEGACY_ENROLLMENT_FIELDS, []);
  const fields = usingApi
    ? apiFields.length > 0 ? apiFields : fieldsLoading ? [] : LEGACY_ENROLLMENT_FIELDS
    : LEGACY_ENROLLMENT_FIELDS;
  const fieldsFor = (section: EnrollmentSection) => fields.filter((f) => f.enabled && f.section === section);
  const valueOf = (key: string) => String((form as unknown as Record<string, unknown>)[key] ?? "");

  // useState's initializer above only ever runs on this component's first mount — but
  // switching to a different child (e.g. right after "Add Child") reuses this same
  // route/component instance with just a new childId, not a fresh one. Without this,
  // the form kept showing whichever child's answers were typed in first, no matter
  // which child the URL/active-child now pointed at.
  const previousChildIdRef = useRef(childId);
  useEffect(() => {
    if (previousChildIdRef.current === childId) return;
    previousChildIdRef.current = childId;
    setForm((prev) => buildInitialForm(prev, fieldsFor("parent").map((f) => f.key)));
    setStep(0);
    setErrors({});
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childId]);

  useEffect(() => {
    if (!submitted) return;
    const t = setTimeout(() => navigate("/parent"), 1800);
    return () => clearTimeout(t);
  }, [submitted, navigate]);

  // Parent / guardian name, contact number and email come from the signed-in
  // parent's own account — filled automatically, still editable. Only blank
  // fields are filled so nothing a parent already typed gets overwritten.
  useEffect(() => {
    if (!usingApi) return;
    let cancelled = false;
    getMyAccount()
      .then((account) => {
        if (cancelled) return;
        setForm((f) => ({
          ...f,
          parentName: f.parentName || account.fullName,
          parentPhone: f.parentPhone || account.phone || "",
          // A parent who signs in with their mobile number has no real email to prefill.
          parentEmail: f.parentEmail || realEmail(account.email),
        }));
      })
      .catch(() => {
        /* form still works, just without prefill */
      });
    return () => {
      cancelled = true;
    };
  }, [usingApi]);

  // Real course catalogue in API mode; the mock list is demo-only. Each option also carries
  // its own group/individual type (when known) so picking a course can default the new
  // "Batch type" field below instead of leaving it for the parent to guess blind.
  const { data: apiCourseOptions } = useApiData(() => listCourseOptions(), []);
  const courseOptions = useMemo(
    () =>
      usingApi
        ? apiCourseOptions.map((c) => ({ id: c.id, label: c.name, type: c.type === "Individual" ? ("individual" as const) : ("group" as const) }))
        : COURSES.filter((c) => c.type !== "demo" && c.status === "active").map((c) => ({
            id: c.id,
            label: `${c.name} · ${c.category}`,
            type: c.type === "1:1" ? ("individual" as const) : ("group" as const),
          })),
    [usingApi, apiCourseOptions]
  );

  // A group batch asks for a first and a second slot on each chosen day, so the team has a
  // fallback when the first isn't free; an individual batch keeps one.
  const slotsPerDay = form.batchType === "group" ? GROUP_SLOTS_PER_DAY : 1;

  type FieldErrors = Record<string, string | undefined>;
  const [errors, setErrors] = useState<FieldErrors>({});

  function update<K extends keyof EnrollmentForm>(key: K, value: EnrollmentForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    // A field's error clears the moment the parent edits it.
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  }

  function fieldError(field: EnrollmentField): string | undefined {
    const value = valueOf(field.key).trim();
    const label = field.label;
    if (field.key === "childName") return value.length < 2 ? "Enter the student's full name." : undefined;
    if (field.key === "dob") {
      if (!value) return `${label} is required.`;
      const dob = new Date(value);
      const ageYears = (Date.now() - dob.getTime()) / (365.25 * 86400_000);
      if (Number.isNaN(dob.getTime()) || ageYears < 0) return `${label} must be in the past.`;
      return ageYears < 1 || ageYears > 18 ? "The student's age must be between 1 and 18." : undefined;
    }
    if (!value) {
      if (!field.required) return undefined;
      return field.type === "select" ? `Select ${label.toLowerCase()}.` : `${label} is required.`;
    }
    if (field.type === "phone") return phoneError(value, label);
    if (field.type === "email" && !EMAIL_RE.test(value)) return "Enter a valid email address.";
    if (field.key === "parentName" && value.length < 2) return `${label} is required.`;
    if (field.key === "emergencyContactName" && value.length < 2) return `${label} is required.`;
    if (field.key === "address" && value.length < 10) return "Enter the full home address (street, city, PIN), or leave it blank.";
    return undefined;
  }

  function validateStep(target: number): FieldErrors {
    const next: FieldErrors = {};
    const sections: EnrollmentSection[] = target === 0 ? ["student"] : target === 1 ? ["parent"] : ["other"];
    for (const field of sections.flatMap(fieldsFor)) {
      const message = fieldError(field);
      if (message) next[field.key] = message;
    }
    if (target === 1) {
      const asked = (key: string) => fieldsFor("parent").some((f) => f.key === key);
      if (asked("parentPhone") && asked("emergencyContactPhone") && !next.parentPhone && !next.emergencyContactPhone
        && form.emergencyContactPhone && phoneDigits(form.emergencyContactPhone) === phoneDigits(form.parentPhone))
        next.emergencyContactPhone = "The emergency contact should be a different number from your own.";
    } else if (target === 2) {
      if (!form.courseInterest) next.courseInterest = "Select a course to continue.";
      if (!form.batchType) next.batchType = "Select group or individual batch.";
      if (!form.daysPerWeek) next.schedule = "Select how many days a week you'd like classes.";
      else if (form.preferredDays.length !== form.daysPerWeek)
        next.schedule = `Choose exactly ${form.daysPerWeek} preferred day${form.daysPerWeek === 1 ? "" : "s"} (${form.preferredDays.length} selected).`;
      else if (form.preferredDays.some((d) => !daySlotsComplete(form.dayTimes[d], slotsPerDay)))
        next.schedule =
          slotsPerDay > 1
            ? `Choose ${slotsPerDay} different preferred time slots for each selected day.`
            : "Choose a preferred time for each selected day.";
      if (!form.startDate) next.startDate = "Choose the date you'd like classes to start.";
      if (!form.consent) next.consent = "Please confirm the details and give consent to submit.";
    }
    return next;
  }

  // Defaults "Batch type" from the chosen course's own format the first time a course is
  // picked, but never overwrites a choice the parent already made explicitly (e.g. going
  // back and picking a different course after already answering this).
  function pickCourse(courseId: string) {
    const matched = courseOptions.find((c) => c.id === courseId);
    setForm((f) => ({
      ...f,
      courseInterest: courseId,
      batchType: f.batchType || matched?.type || f.batchType,
    }));
    setErrors((e) => (e.courseInterest ? { ...e, courseInterest: undefined } : e));
  }

  function handleNext() {
    // The questions are still loading: nothing can be checked yet.
    if (fields.length === 0) return;
    const stepErrors = validateStep(step);
    setErrors(stepErrors);
    if (Object.values(stepErrors).some(Boolean)) return;
    setStep((s) => s + 1);
  }

  function setDaysPerWeek(count: number) {
    setForm((f) => {
      // Lowering the count trims the surplus days (the latest picks first) and their times.
      const days = f.preferredDays.slice(0, count);
      const dayTimes = Object.fromEntries(Object.entries(f.dayTimes).filter(([d]) => days.includes(d)));
      return { ...f, daysPerWeek: count, preferredDays: days, dayTimes };
    });
    setErrors((e) => (e.schedule ? { ...e, schedule: undefined } : e));
  }

  function toggleDay(day: string) {
    setForm((f) => {
      if (f.preferredDays.includes(day)) {
        const dayTimes = Object.fromEntries(Object.entries(f.dayTimes).filter(([d]) => d !== day));
        return { ...f, preferredDays: f.preferredDays.filter((d) => d !== day), dayTimes };
      }
      if (f.daysPerWeek !== null && f.preferredDays.length >= f.daysPerWeek) return f;
      return { ...f, preferredDays: [...f.preferredDays, day] };
    });
    setErrors((e) => (e.schedule ? { ...e, schedule: undefined } : e));
  }

  function setDayTime(day: string, slotIndex: number, time: string) {
    setForm((f) => {
      const slots = splitSlots(f.dayTimes[day]);
      slots[slotIndex] = time;
      // Fill any gap with "" so a second pick made first still lands in the second box.
      const filled = Array.from({ length: Math.max(slots.length, slotIndex + 1) }, (_, i) => slots[i] ?? "");
      return { ...f, dayTimes: { ...f.dayTimes, [day]: filled.join(",") } };
    });
    setErrors((e) => (e.schedule ? { ...e, schedule: undefined } : e));
  }

  // Group and individual batches offer different hours and a different number of slots per day,
  // so switching keeps only the picks that are still valid (and at most the new slot count).
  function setBatchType(type: "group" | "individual") {
    setForm((f) => {
      if (f.batchType === type) return f;
      const allowed = new Set(timeOptionsFor(type, parentZone).map((t) => t.value));
      const max = type === "group" ? GROUP_SLOTS_PER_DAY : 1;
      const dayTimes = Object.fromEntries(
        Object.entries(f.dayTimes)
          .map(([d, v]) => [d, splitSlots(v).filter((t) => allowed.has(t)).slice(0, max).join(",")] as const)
          .filter(([, v]) => v)
      );
      return { ...f, batchType: type, dayTimes };
    });
    setErrors((e) => (e.batchType || e.schedule ? { ...e, batchType: undefined, schedule: undefined } : e));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (fields.length === 0) return;
    // Re-validate every step on submit — Back-and-edit can invalidate an earlier one.
    for (const target of [0, 1, 2]) {
      const stepErrors = validateStep(target);
      if (Object.values(stepErrors).some(Boolean)) {
        setErrors(stepErrors);
        setStep(target);
        return;
      }
    }

    if (apiEnabled()) {
      setSubmitting(true);
      setError(null);
      // Answers travel as a JSON document keyed by field id (client-configurable schema).
      const orderedDays = SCHEDULE_DAYS.filter((d) => form.preferredDays.includes(d));
      const earliest = orderedDays.flatMap((d) => splitSlots(form.dayTimes[d])).sort()[0] ?? "";
      // Send only the questions this academy asks.
      const notAsked = new Set(fields.filter((f) => !f.enabled).map((f) => f.key));
      const answers = Object.fromEntries(Object.entries(form).filter(([key]) => !notAsked.has(key)));
      submitEnrollmentForm({ ...answers, preferredDays: orderedDays, preferredTime: timeBucket(earliest), timeZoneId: parentZone }, existingChildId ?? undefined)
        .then(() => {
          markEnrollmentComplete(childId);
          setActiveChildId(childId);
          setSubmitted(true);
          toast({ variant: "success", title: "Enrollment submitted" });
        })
        .catch((err: Error) => {
          const message = userMessage(err, "Could not submit the form. Please try again.");
          setError(message);
          toast({ variant: "error", title: "Couldn't submit enrollment", description: message });
        })
        .finally(() => setSubmitting(false));
      return;
    }

    markEnrollmentComplete(childId);
    setActiveChildId(childId);
    setSubmitted(true);
  }

  function renderField(field: EnrollmentField) {
    const { key, type } = field;
    const value = valueOf(key);
    const set = (next: string) => update(key as keyof EnrollmentForm, next as never);
    const age = key === "dob" ? ageFromDob(value) : null;
    const wide = type === "textarea" || key === "childName" || key === "priorExperience";
    return (
      <div key={key} className={cn("flex flex-col gap-1.5", wide && "sm:col-span-2")}>
        <Field
          label={field.required ? field.label : `${field.label} (optional)`}
          htmlFor={key}
          required={field.required}
          error={errors[key]}
        >
          {type === "select" ? (
            <Select required={field.required} value={value} onValueChange={set}>
              <SelectTrigger id={key}>
                <SelectValue placeholder={`Select ${field.label.toLowerCase()}`} />
              </SelectTrigger>
              <SelectContent>
                {(field.options ?? []).map((option) => (
                  <SelectItem key={option} value={option}>
                    {optionLabel(key, option)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : type === "textarea" ? (
            <Textarea id={key} value={value} onChange={(e) => set(e.target.value)} placeholder={PLACEHOLDERS[key]} />
          ) : (
            <Input
              id={key}
              type={type === "date" || type === "email" ? type : "text"}
              inputMode={type === "phone" ? "tel" : undefined}
              required={field.required}
              value={value}
              onChange={(e) => set(e.target.value)}
              placeholder={PLACEHOLDERS[key] ?? (type === "phone" ? "+91 98765 43210" : undefined)}
            />
          )}
        </Field>
        {age !== null && <p className="text-xs text-muted-foreground">Age: {age} year{age === 1 ? "" : "s"}</p>}
      </div>
    );
  }

  if (!usingApi && !child) {
    return (
      <div>
        <PageHeader title="Child Enrollment Form" description="Mandatory before accessing the parent dashboard." />
        <EmptyState
          icon={UserRound}
          title="No child found"
          description="Add a child to your account first to start their enrollment."
          action={
            <Button asChild>
              <Link to="/parent/add-child">Add child</Link>
            </Button>
          }
        />
      </div>
    );
  }

  // Falls back to the typed name (required by step 1) when there's no roster child yet.
  const displayFirstName = childFirstName ?? (form.childName.trim().split(" ")[0] || "Your child");

  if (submitted) {
    return (
      <div>
        <PageHeader title="Child Enrollment Form" description="Mandatory before accessing the parent dashboard." />
        <Card className="mx-auto mt-10 max-w-lg p-6 text-center sm:p-8">
          <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-success/15 text-success">
            <CheckCircle2 className="h-7 w-7" />
          </span>
          <h2 className="text-lg font-bold text-foreground">{displayFirstName}'s enrollment is complete!</h2>
          <p className="mt-2 text-sm text-muted-foreground">Taking you to the dashboard…</p>
          <Button className="mt-6" onClick={() => navigate("/parent")}>
            Go to Dashboard now
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="Mandatory before dashboard access"
        title={existingChildId && childFirstName ? `Share ${childFirstName}'s Class Preferences` : childFirstName ? `Complete ${childFirstName}'s Enrollment` : "Complete Your Child's Enrollment"}
        description={existingChildId ? "Your preferred class days and timings, start date and school details help us set up the class schedule." : "A few quick details unlock classes, attendance, resources and billing for this child."}
      />

      <Card className="mx-auto max-w-2xl">
        <CardHeader className="gap-3">
          {/* Visible to sighted users as circles + connecting lines; a screen reader gets the
              same "Step X of Y: Label" announcement the old text-only header gave, via the
              sr-only live region below — swapping the visual for a stepper shouldn't mean
              losing that announcement on every Back/Next. */}
          <p aria-live="polite" className="sr-only">
            Step {step + 1} of {STEPS.length}: {STEPS[step]}
          </p>
          <ol className="flex">
            {STEPS.map((label, i) => {
              const isCompleted = i < step;
              const isCurrent = i === step;
              return (
                <li key={label} className="relative flex-1 text-center">
                  {/* Each item draws only its own left/right half of the connector — the
                      previous item's right half and this item's left half meet exactly at
                      the midpoint between the two circles, and both read the same
                      "is the step between them done" condition so the color always agrees. */}
                  {i > 0 && (
                    <div className={cn("absolute left-0 right-1/2 top-4 h-0.5", i - 1 < step ? "bg-primary" : "bg-border")} />
                  )}
                  {i < STEPS.length - 1 && (
                    <div className={cn("absolute left-1/2 right-0 top-4 h-0.5", i < step ? "bg-primary" : "bg-border")} />
                  )}
                  <span
                    aria-current={isCurrent ? "step" : undefined}
                    className={cn(
                      "relative z-10 mx-auto flex h-8 w-8 items-center justify-center rounded-full border-2 bg-card text-xs font-bold transition-colors",
                      isCompleted
                        ? "border-primary bg-primary text-primary-foreground"
                        : isCurrent
                          ? "border-primary text-primary"
                          : "border-border text-muted-foreground"
                    )}
                  >
                    {isCompleted ? <Check className="h-4 w-4" /> : i + 1}
                  </span>
                  <span
                    className={cn(
                      "mx-auto mt-1.5 block max-w-[6.5rem] text-2xs font-semibold leading-tight",
                      isCurrent ? "text-foreground" : "text-muted-foreground"
                    )}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            {step < 2 && (
              fields.length === 0 ? (
                <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading the form…
                </p>
              ) : (
                <div key={step} className="grid gap-4 sm:grid-cols-2">{fieldsFor(step === 0 ? "student" : "parent").map(renderField)}</div>
              )
            )}

            {step === 2 && (
              <div className="flex flex-col gap-4">
                <Field label="Course of interest" htmlFor="courseInterest" required error={errors.courseInterest}>
                  <Select required value={form.courseInterest} onValueChange={pickCourse}>
                    <SelectTrigger id="courseInterest">
                      <SelectValue placeholder="Select a course" />
                    </SelectTrigger>
                    <SelectContent>
                      {courseOptions.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <fieldset className="flex flex-col gap-1.5">
                  <legend className="mb-1.5 text-sm font-medium leading-none text-foreground/90">
                    Batch type<span className="ml-0.5 text-destructive">*</span>
                  </legend>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      variant="pill"
                      size="pill"
                      aria-pressed={form.batchType === "group"}
                      onClick={() => setBatchType("group")}
                    >
                      Group Batch
                    </Button>
                    <Button
                      type="button"
                      variant="pill"
                      size="pill"
                      aria-pressed={form.batchType === "individual"}
                      onClick={() => setBatchType("individual")}
                    >
                      Individual Batch
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Group Batch learns alongside other students; Individual Batch is one-on-one with the teacher.
                  </p>
                  {errors.batchType && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {errors.batchType}
                    </p>
                  )}
                </fieldset>

                <fieldset className="flex flex-col gap-3 rounded-xl border border-border p-4">
                  <legend className="px-1 text-sm font-semibold text-foreground">Schedule preference</legend>
                  <p className="text-xs text-muted-foreground">
                    Tell us when you'd like classes so our team can find a teacher and set up the schedule without calling you.
                  </p>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-sm font-medium leading-none text-foreground/90">
                      How many days per week? <span className="text-destructive">*</span>
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {DAYS_PER_WEEK_OPTIONS.map((n) => (
                        <Button
                          key={n}
                          type="button"
                          variant="pill"
                          size="pill"
                          aria-pressed={form.daysPerWeek === n}
                          onClick={() => setDaysPerWeek(n)}
                        >
                          {n} day{n === 1 ? "" : "s"}
                        </Button>
                      ))}
                    </div>
                  </div>

                  {form.daysPerWeek !== null && (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-sm font-medium leading-none text-foreground/90">
                        Preferred days ({form.preferredDays.length} of {form.daysPerWeek} chosen)
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {SCHEDULE_DAYS.map((d) => (
                          <Button
                            key={d}
                            type="button"
                            variant="pill"
                            size="pill"
                            aria-pressed={form.preferredDays.includes(d)}
                            disabled={!form.preferredDays.includes(d) && form.preferredDays.length >= form.daysPerWeek!}
                            onClick={() => toggleDay(d)}
                          >
                            {d}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}

                  {form.preferredDays.length > 0 && (
                    <div className="flex flex-col gap-2">
                      <span className="text-sm font-medium leading-none text-foreground/90">
                        {slotsPerDay > 1 ? `${slotsPerDay} preferred time slots for each day` : "Preferred time for each day"}
                      </span>
                      {!isAcademyClock(parentZone) && (
                        <span className="text-xs text-muted-foreground">
                          Times are in your local time ({zoneCity(parentZone)}). Classes run {classHoursLabel(form.batchType, "Asia/Kolkata")} India time, which is{" "}
                          {classHoursLabel(form.batchType, parentZone)} for you.
                        </span>
                      )}
                      {SCHEDULE_DAYS.filter((d) => form.preferredDays.includes(d)).map((d) => (
                        <div key={d} className="flex flex-wrap items-center gap-3">
                          <span className="w-12 text-sm font-semibold text-foreground">{d}</span>
                          {Array.from({ length: slotsPerDay }, (_, i) => (
                            <Select key={i} value={splitSlots(form.dayTimes[d])[i] ?? ""} onValueChange={(v) => setDayTime(d, i, v)}>
                              <SelectTrigger
                                aria-label={slotsPerDay > 1 ? `${i === 0 ? "First" : "Second"} preferred time on ${d}` : `Preferred time on ${d}`}
                                className="max-w-[200px]"
                              >
                                <SelectValue placeholder={slotsPerDay > 1 ? `${i === 0 ? "1st" : "2nd"} choice` : "Select time"} />
                              </SelectTrigger>
                              <SelectContent>
                                {timeOptionsFor(form.batchType, parentZone).map((t) => (
                                  <SelectItem key={t.value} value={t.value} disabled={splitSlots(form.dayTimes[d]).some((s, j) => j !== i && s === t.value)}>
                                    {t.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}

                  {errors.schedule && (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {errors.schedule}
                    </p>
                  )}
                </fieldset>

                <Field label="Preferred start date" htmlFor="startDate" required error={errors.startDate}>
                  <Input
                    id="startDate"
                    type="date"
                    required
                    min={new Date().toISOString().slice(0, 10)}
                    value={form.startDate}
                    onChange={(e) => update("startDate", e.target.value)}
                  />
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">{fieldsFor("other").map(renderField)}</div>

                <label
                  className={cn(
                    "flex items-start gap-3 rounded-lg border bg-muted/30 p-3",
                    errors.consent ? "border-destructive" : "border-border"
                  )}
                >
                  <Checkbox
                    id="consent"
                    checked={form.consent}
                    onCheckedChange={(v) => update("consent", v === true)}
                    className="mt-0.5"
                  />
                  <span className="text-sm text-muted-foreground">
                    I confirm the details above are correct, and I consent to my child attending online classes that may be
                    recorded for learning and quality purposes, per {brand.name}'s terms.
                  </span>
                </label>
                {errors.consent && <p className="text-xs font-medium text-destructive">{errors.consent}</p>}
              </div>
            )}

            {error && <p className="text-sm font-medium text-destructive">{error}</p>}

            <div className="mt-2 flex items-center justify-between gap-3">
              <Button type="button" variant="outline" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
                <ArrowLeft className="h-4 w-4" /> Back
              </Button>
              {step < STEPS.length - 1 ? (
                <Button type="button" onClick={handleNext}>
                  Next <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  disabled={submitting}
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}{submitting ? "Submitting…" : (<><span className="sm:hidden">Submit</span><span className="hidden sm:inline">Submit &amp; Unlock Dashboard</span></>)}
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  required,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  error?: string;
  children: ReactNode;
}) {
  const errorId = `${htmlFor}-error`;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor} className={cn(error && "text-destructive")}>
        {label}
        {required && <span className="ml-0.5 text-destructive">*</span>}
      </Label>
      {/* aria-describedby ties the field to its error so a screen-reader user re-focusing
          it later (not just at the moment role="alert" first announces it) still hears
          why it's flagged; aria-invalid mirrors the same red-border/red-label visual cue
          programmatically. Every call site here passes exactly one form control as
          children, so cloning in these two props is safe. */}
      {isValidElement<{ "aria-describedby"?: string; "aria-invalid"?: boolean }>(children)
        ? cloneElement(children, {
            "aria-describedby": error ? errorId : undefined,
            "aria-invalid": !!error,
          })
        : children}
      {/* role="alert" so a screen reader announces the failure on Next/Submit — the
          errors appear well below the button that triggered them and were otherwise
          silent (matching how Login and Store already announce their errors). */}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
