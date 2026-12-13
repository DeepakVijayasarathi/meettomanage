import { Loader2, Save } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { InlineAlert } from "@/components/InlineAlert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { applySeoOverrides } from "@/lib/seoSettings";
import { useMarketingSettings } from "./useMarketingSettings";

/** One row per public page — key prefix, display label, and a live link. */
const SEO_PAGES = [
  { key: "home", label: "Landing Page", path: "/" },
  { key: "pricing", label: "Pricing", path: "/pricing" },
  { key: "store", label: "Course Catalogue", path: "/store" },
  { key: "demo", label: "Class Demo Page", path: "/demo" },
  { key: "getStarted", label: "Platform Demo Request", path: "/get-started" },
  { key: "blog", label: "Blog", path: "/blog" },
  { key: "resources", label: "Free Resources", path: "/resources" },
  { key: "customers", label: "Customers & Case Studies", path: "/customers" },
  { key: "solutions.tuition-centre-management-software", label: "Coaching Centre Software", path: "/solutions/tuition-centre-management-software" },
  { key: "solutions.coaching-centre-admission-crm", label: "Admissions CRM", path: "/solutions/coaching-centre-admission-crm" },
  { key: "solutions.fee-management-software-for-coaching-centres", label: "Fee Management", path: "/solutions/fee-management-software-for-coaching-centres" },
  { key: "solutions.online-attendance-software-for-institutes", label: "Attendance Software", path: "/solutions/online-attendance-software-for-institutes" },
  { key: "solutions.live-class-software-for-institutes", label: "Live Class Software", path: "/solutions/live-class-software-for-institutes" },
  { key: "solutions.phonics-live-class-software", label: "Phonics Software", path: "/solutions/phonics-live-class-software" },
  { key: "solutions.abacus-class-software", label: "Abacus Software", path: "/solutions/abacus-class-software" },
  { key: "compare", label: "Compare Plans", path: "/compare" },
] as const;

/** Same fallbacks each page's own <Seo> passes, shown until a value is saved. */
const SEO_DEFAULTS: Record<string, string> = {
  "seo.home.title": "School and Coaching Centre Management Software | Meet to Manage",
  "seo.home.description": "Manage live classes, admissions, fees and parent updates in one platform built for tuition, abacus and phonics centres. Book a free demo.",
  "seo.pricing.title": "Pricing: Academy Management Software Plans | Meet to Manage",
  "seo.pricing.description": "One simple price per academy with live classes, admissions, automatic fee collection and a parent app included. Start free, or pay monthly or yearly.",
  "seo.store.title": "Live Online Courses & Free Demo Classes | Meet to Manage",
  "seo.store.description": "Browse live online courses and book a free demo class in minutes. No account needed. Meet the teacher and try the live classroom before you enrol.",
  "seo.demo.title": "Book a Free Live Demo Class | Meet to Manage",
  "seo.demo.description": "Book a free live demo class and see how lessons run in the Meet to Manage virtual classroom, with whiteboard, quizzes and recordings. No account needed.",
  "seo.getStarted.title": "Book a Free Platform Demo for Your Academy | Meet to Manage",
  "seo.getStarted.description": "See live classes, admissions, fee collection and the parent app working together for your academy or coaching centre. Book a free 30-minute demo today.",
  "seo.blog.title": "Academy Growth & Management Blog | Meet to Manage",
  "seo.blog.description": "Practical guides for coaching centres and online academies on admissions, fee collection, scheduling, parent communication and student retention.",
  "seo.resources.title": "Free Coaching Centre Templates | Meet to Manage",
  "seo.resources.description": "Download free coaching centre templates for admissions, fee tracking and teacher handovers, with worked examples and no signup required.",
  "seo.customers.title": "Customers and Case Studies | Meet to Manage",
  "seo.customers.description": "See how coaching centres use Meet to Manage for live classes, admissions, fee collection, scheduling and parent communication.",
  "seo.solutions.tuition-centre-management-software.title": "Coaching Centre Management Software India | Meet to Manage",
  "seo.solutions.tuition-centre-management-software.description": "Manage admissions, batches, attendance, fees, live classes and parent updates in one coaching centre management platform.",
  "seo.solutions.coaching-centre-admission-crm.title": "Coaching Centre Admission CRM & Demo Booking Software",
  "seo.solutions.coaching-centre-admission-crm.description": "Track enquiries, demo classes, follow-ups, payments and enrolments in one admission CRM for coaching centres.",
  "seo.solutions.fee-management-software-for-coaching-centres.title": "Coaching Centre Fee Management Software | Meet to Manage",
  "seo.solutions.fee-management-software-for-coaching-centres.description": "Create fee plans and invoices, collect online or cash payments, send reminders and track overdue coaching fees.",
  "seo.solutions.online-attendance-software-for-institutes.title": "Online Attendance Software for Coaching Institutes",
  "seo.solutions.online-attendance-software-for-institutes.description": "Track class attendance automatically, review student trends and keep parents informed from one coaching institute platform.",
  "seo.solutions.live-class-software-for-institutes.title": "Live Class Software for Coaching Institutes | Meet to Manage",
  "seo.solutions.live-class-software-for-institutes.description": "Run interactive live classes with video, whiteboard, learning games, attendance, recordings and one-click parent access.",
  "seo.solutions.phonics-live-class-software.title": "Phonics Live Class Software for Teachers and Academies",
  "seo.solutions.phonics-live-class-software.description": "Teach phonics online with live video, interactive games, worksheets, recordings and progress updates for parents.",
  "seo.solutions.abacus-class-software.title": "Abacus Class Software for Online Academies | Meet to Manage",
  "seo.solutions.abacus-class-software.description": "Manage abacus batches, live classes, attendance, fees, practice resources and parent progress updates in one platform.",
  "seo.compare.title": "Compare Academy Management Software Plans | Meet to Manage",
  "seo.compare.description": "Compare Meet to Manage plans for live classes, admissions, fees, reports, parent access and academy branding.",
};

export default function MarketingSeo() {
  const { values, setValue, save, saving, loading, error } = useMarketingSettings(SEO_DEFAULTS);

  return (
    <div>
      <PageHeader
        title="SEO"
        description="What search engines and shared links show for each public page — the browser tab title, the snippet under a Google result, and the preview when a link is shared on WhatsApp or social media."
        actions={
          <Button onClick={() => save(applySeoOverrides)} disabled={saving || loading}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
          </Button>
        }
      />
      {error && (
        <InlineAlert variant="error" bordered className="mb-4">
          {error}
        </InlineAlert>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Page titles & descriptions</CardTitle>
          <CardDescription>Blog posts have their own titles, set per post on the Blog Posts screen.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col divide-y divide-border">
          {SEO_PAGES.map(({ key, label, path }) => (
            <div key={key} className="grid grid-cols-1 gap-4 py-5 first:pt-0 last:pb-0 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <p className="text-sm font-semibold text-foreground">{label}</p>
                <a href={path} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground underline-offset-2 hover:underline">
                  {path}
                </a>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`seo-${key}-title`}>Page title</Label>
                <Input placeholder="Enter page title"
                  id={`seo-${key}-title`}
                  value={values[`seo.${key}.title`] ?? ""}
                  maxLength={70}
                  onChange={(e) => setValue(`seo.${key}.title`, e.target.value)}
                />
                <p className="text-right text-xs text-muted-foreground">{(values[`seo.${key}.title`] ?? "").length}/60 recommended</p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`seo-${key}-description`}>Description</Label>
                <Textarea placeholder="Enter description"
                  id={`seo-${key}-description`}
                  rows={2}
                  maxLength={170}
                  value={values[`seo.${key}.description`] ?? ""}
                  onChange={(e) => setValue(`seo.${key}.description`, e.target.value)}
                />
                <p className="text-right text-xs text-muted-foreground">{(values[`seo.${key}.description`] ?? "").length}/160 recommended</p>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
