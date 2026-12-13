import { PricingLink } from "./PricingLink";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertCircle, ArrowRight, BookOpen, CalendarDays, Check, Clock, Link2, Linkedin, Loader2, MessageCircle, Sparkles, Target } from "lucide-react";
import { Seo } from "@/components/Seo";
import { MarketingFooter } from "./MarketingFooter";
import { MarketingNav } from "./MarketingNav";
import { EmptyState } from "@/components/EmptyState";
import { useLightBrandScope } from "@/lib/theme";
import { useLang } from "@/lib/i18n";
import { experimentVariant } from "@/lib/experiments";
import { trackMarketingEvent } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { CTA_ORANGE, EYEBROW, FOCUS_RING, HERO_BG } from "./styles";
import { blogImage, PostCard, TopicChip } from "./blogMeta";
import { formatDate, topicOf } from "./blogTopics";
import { ApiError, apiEnabled } from "@/lib/api";
import { useApiData } from "@/api/hooks";
import { getBlogPost, listBlogPosts, type ApiBlogPostDetail, type ApiBlogPostSummary } from "@/api/marketing";
import { DEMO_BLOG_SUMMARIES, getDemoBlogPost } from "@/data/blogPosts";

const WHATSAPP_URL = "https://wa.me/919344773231";
const SITE_URL = "https://meettomanage.cloud";
const BLOG_TITLE_SUFFIX = " | Meet to Manage";
const BLOG_CTA_EXPERIMENT = "blog-cta";
const BLOG_CTA_VARIANTS = ["a", "b"] as const;
const NO_SHOWS_SLUG = "reduce-no-shows-online-classes";
const NO_SHOWS_DESCRIPTION = "A practical guide for Indian coaching centres and online academies to reduce student and demo-class no-shows with reminders, attendance tracking and clear follow-up.";
const BLOG_SEARCH_DESCRIPTIONS: Record<string, string> = {
  "interactive-whiteboard-activities-online-classes": "Try 10 practical interactive whiteboard activities for online classes, with ideas for participation, checking understanding and keeping students engaged.",
  "how-to-automate-monthly-fee-invoices-for-coaching-students": "Learn how to automate monthly fee invoices for coaching students, including billing cycles, reminders, payment tracking and handling exceptions.",
};
const BLOG_SEARCH_TITLES: Record<string, string> = {
  "single-subject-academy-growth-playbook": "Growth Playbook for Phonics, Maths and Coding Academies",
  "whatsapp-automation-for-coaching-centres": "WhatsApp Automation for Coaching Centres",
  "class-recordings-15-day-window": "Class Recordings: Why a 15-Day Window Works",
  "online-counselling-mentoring-platform": "Online Counselling and Mentoring Platform",
  "how-to-qualify-coaching-centre-leads-without-slowing-down-enrolment": "How to Qualify Coaching Centre Leads",
  "the-demo-booking-follow-up-checklist-that-prevents-lost-admissions": "Demo Booking Follow-Up Checklist for Academies",
  "hybrid-classes-for-schools": "Hybrid Classes for Schools Without the Chaos",
  "interactive-whiteboard-activities-online-classes": "10 Interactive Whiteboard Activities for Online Classes",
  "gamification-online-classes-kids": "Gamification for Kids' Online Classes",
  "tutor-grow-10-to-50-students": "How Tutors Can Grow from 10 to 50 Students",
  "zoom-vs-live-classroom-for-academies": "Zoom vs Live Classroom Software for Academies",
  "automated-fee-collection-setup": "Automated Fee Collection Setup for Academies",
  "online-coaching-software-checklist": "Online Coaching Software Checklist",
  "automatic-fee-suspension-payment-conversations": "Automatic Fee Suspension for Late Payments",
  "demo-booking-to-enrolled-family": "From Demo Booking to Enrolled Family",
  "how-to-turn-more-website-visitors-into-demo-bookings": "How to Convert Website Visitors into Demo Bookings",
};

/** Brand suffix only when it fits in ~60 characters; a long title stays whole (never cut with "…"), so its keywords stay in. Keep in sync with scripts/prerender-meta.mjs. */
function blogSeoTitle(title: string, slug: string): string {
  const searchTitle = BLOG_SEARCH_TITLES[slug] ?? title;
  return searchTitle.length + BLOG_TITLE_SUFFIX.length <= 60 ? `${searchTitle}${BLOG_TITLE_SUFFIX}` : searchTitle;
}

/** A few older API excerpts are only a word or two. Use the first useful article sentence
 * rather than emitting an empty-looking search snippet; the stored excerpt still wins once
 * it contains enough information. */
function blogSeoDescription(post: ApiBlogPostDetail, slug: string): string {
  if (slug === NO_SHOWS_SLUG) return NO_SHOWS_DESCRIPTION;
  if (BLOG_SEARCH_DESCRIPTIONS[slug]) return BLOG_SEARCH_DESCRIPTIONS[slug];
  const excerpt = post.excerpt.trim();
  if (excerpt.length >= 70) return excerpt;
  const plain = post.content
    .replace(/^##\s+.*$/gm, " ")
    .replace(/[*_#•-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= 160) return plain || excerpt;
  const cut = plain.slice(0, 157);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 120)).trim()}…`;
}

/** Page chrome only — the post itself (title/content/excerpt, from getBlogPost()/
 *  getDemoBlogPost()) is real editorial content and stays English-only here, same boundary
 *  as BlogList.tsx. */
const T = {
  en: {
    allPosts: "All posts",
    readMinutes: (n: number) => `${n} min read`,
    notFoundTitle: "Couldn't find that post",
    notFoundLoadError: (err: string) => `Couldn't load this post (${err}).`,
    notFoundMoved: "It may have been unpublished or moved.",
    ctaHeading: "See it running in your own academy",
    ctaSub: "A platform demo shows you exactly how scheduling, billing and admissions work together.",
    requestDemo: "Book a free demo",
    moreFromBlog: "More from the blog",
    byline: "By the Meet to Manage team",
    onThisPage: "On this page",
    sideHeading: "Run your academy from one place",
    sideSub: "Live classes, admissions, billing and reports — see it in a free 30-minute demo.",
    sideCta: "Book a free demo",
    whatsapp: "Or chat on WhatsApp",
    share: "Share this post",
    copyLink: "Copy link",
    copied: "Link copied",
    progressAria: "Reading progress",
    rights: (year: number) => `© ${year} Meet to Manage. All rights reserved.`,
  },
  ar: {
    allPosts: "كل المقالات",
    readMinutes: (n: number) => `${n} دقيقة قراءة`,
    notFoundTitle: "تعذّر العثور على هذه المقالة",
    notFoundLoadError: (err: string) => `تعذّر تحميل هذه المقالة (${err}).`,
    notFoundMoved: "ربما أُلغي نشرها أو نُقلت.",
    ctaHeading: "شاهدها وهي تعمل في أكاديميتك",
    ctaSub: "يوضّح لك العرض التوضيحي للمنصة بالضبط كيف تعمل الجدولة والفوترة والقبول معًا.",
    requestDemo: "اطلب عرضًا توضيحيًا",
    moreFromBlog: "المزيد من المدونة",
    byline: "بقلم فريق Meet to Manage",
    onThisPage: "في هذه الصفحة",
    sideHeading: "أدر أكاديميتك من مكان واحد",
    sideSub: "حصص مباشرة وقبول وفوترة وتقارير — شاهدها في عرض مجاني مدته 30 دقيقة.",
    sideCta: "احجز عرضًا مجانيًا",
    whatsapp: "أو تحدّث عبر واتساب",
    share: "شارك هذه المقالة",
    copyLink: "نسخ الرابط",
    copied: "تم نسخ الرابط",
    progressAria: "تقدّم القراءة",
    rights: (year: number) => `© ${year} Meet to Manage. جميع الحقوق محفوظة.`,
  },
};

type Block = { kind: "heading"; text: string; id: string } | { kind: "list"; items: string[] } | { kind: "text"; text: string };

const BULLET = /^[•-]\s+/;

/**
 * Markdown-lite: a blank line starts a new block, "## " starts a heading, and a block whose
 * lines all start with "- " or "• " is a list (consecutive list blocks merge into one list).
 * Inline, **bold** is supported — see renderInline.
 */
function parseMarkdownLite(content: string): Block[] {
  const blocks: Block[] = [];
  const usedIds = new Set<string>();
  for (const raw of content.split(/\n{2,}/)) {
    const block = raw.trim();
    if (!block) continue;
    if (block.startsWith("## ")) {
      const text = block.slice(3).trim();
      const base = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "section";
      let id = base;
      for (let n = 2; usedIds.has(id); n++) id = `${base}-${n}`;
      usedIds.add(id);
      blocks.push({ kind: "heading", text, id });
      continue;
    }
    const lines = block.split("\n").map((l) => l.trim());
    if (lines.every((l) => BULLET.test(l))) {
      const items = lines.map((l) => l.replace(BULLET, ""));
      const last = blocks[blocks.length - 1];
      if (last?.kind === "list") last.items.push(...items);
      else blocks.push({ kind: "list", items });
      continue;
    }
    blocks.push({ kind: "text", text: lines.join(" ") });
  }
  return blocks;
}

const INLINE = /(\*\*[^*]+\*\*|\[[^\]]+\]\(\/[a-z0-9\-/?=&]+\)|meettomanage\.cloud\/get-started|\+91 93447 73231)/gi;
const INLINE_LINK = "font-semibold text-[#C2410C] underline decoration-[#F97316]/40 underline-offset-4 hover:decoration-[#C2410C]";

/** **bold**, safe site-relative Markdown links, the demo URL and WhatsApp number become real links. */
function renderInline(text: string): ReactNode {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={i} className="font-bold text-[#111]">{part.slice(2, -2)}</strong>;
    }
    const internalLink = part.match(/^\[([^\]]+)\]\((\/[a-z0-9\-/?=&]+)\)$/i);
    if (internalLink) {
      return <Link key={i} to={internalLink[2]} className={INLINE_LINK}>{internalLink[1]}</Link>;
    }
    if (part === "meettomanage.cloud/get-started") {
      return <Link key={i} to="/get-started" className={INLINE_LINK}>{part}</Link>;
    }
    if (part === "+91 93447 73231") {
      return <a key={i} href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className={INLINE_LINK}>{part}</a>;
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}

/** 0–1 share of the page scrolled, for the reading-progress bar. */
function useScrollProgress(): number {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const update = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 0);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return progress;
}

const SHARE_BUTTON = `flex h-10 w-10 items-center justify-center border border-[#D9E1F0] bg-white text-[#333] transition-colors hover:border-[#F97316] hover:text-[#C2410C] ${FOCUS_RING}`;
export default function BlogPost() {
  useLightBrandScope();
  const { slug = "" } = useParams<{ slug: string }>();
  const live = apiEnabled();
  const [lang] = useLang();
  const t = T[lang];

  // useApiData fetches once per mount and only re-runs on an explicit reload() — clicking
  // between posts changes `slug` without remounting this component (same route element),
  // so it's a poor fit here. Plain state that re-derives/re-fetches whenever `slug` changes
  // works correctly in both demo and live mode instead.
  const [result, setResult] = useState<{
    slug: string;
    post: ApiBlogPostDetail | null;
    loading: boolean;
    error: string | null;
    notFound: boolean;
  }>({ slug, post: null, loading: live, error: null, notFound: false });
  // A route changes before its effect runs. Key the result by slug so even that
  // first render cannot pair the previous article with the new canonical URL.
  const current = result.slug === slug;
  const post = live ? (current ? result.post : null) : getDemoBlogPost(slug) ?? null;
  const loading = live && (!current || result.loading);
  const error = live && current ? result.error : null;
  const notFound = live ? current && result.notFound : !post;

  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    setResult({ slug, post: null, loading: true, error: null, notFound: false });
    getBlogPost(slug)
      .then((p) => {
        if (!cancelled) {
          setResult({ slug, post: p, loading: false, error: null, notFound: false });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setResult({
          slug,
          post: null,
          loading: false,
          error: err instanceof Error ? err.message : "Request failed",
          notFound: err instanceof ApiError && err.status === 404,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [slug, live]);

  const { data: otherPosts } = useApiData<ApiBlogPostSummary[]>(() => listBlogPosts(), DEMO_BLOG_SUMMARIES);

  const blocks = useMemo(() => (post ? parseMarkdownLite(post.content) : []), [post]);
  const headings = useMemo(() => blocks.filter((b): b is Extract<Block, { kind: "heading" }> => b.kind === "heading"), [blocks]);
  const firstTextIndex = blocks.findIndex((b) => b.kind === "text");
  const topic = post ? topicOf({ slug, title: post.title }) : null;
  const [ctaVariant] = useState(() => experimentVariant(BLOG_CTA_EXPERIMENT, BLOG_CTA_VARIANTS));
  const more = useMemo(() => {
    const candidates = otherPosts.filter((candidate) => candidate.slug !== slug);
    if (!topic) return candidates.slice(0, 3);
    return candidates
      .map((candidate, index) => ({
        candidate,
        index,
        sameTopic: topicOf(candidate) === topic,
      }))
      .sort((a, b) => Number(b.sameTopic) - Number(a.sameTopic) || a.index - b.index)
      .slice(0, 3)
      .map(({ candidate }) => candidate);
  }, [otherPosts, slug, topic]);
  const wordCount = post ? post.content.trim().split(/\s+/).filter(Boolean).length : 0;
  const learningPoints = headings.slice(0, 3);
  const seoDescription = post ? blogSeoDescription(post, slug) : "";
  const conversionCta = useMemo(() => {
    const generic = { heading: t.ctaHeading, body: t.ctaSub, outcome: t.requestDemo };
    if (lang !== "en" || !post || !topic) return generic;
    const haystack = `${slug} ${post.title}`.toLowerCase();
    if (/multi-branch|second-branch|branch/.test(haystack)) return {
      heading: "See every branch without chasing separate reports",
      body: "Walk through one owner dashboard for enrolments, fees, classes and staff across locations.",
      outcome: "Show me the multi-branch view",
    };
    if (topic === "Billing" || /fee|payment|invoice|revenue|collection/.test(haystack)) return {
      heading: "See how much fee chasing you can remove",
      body: "Walk through automatic invoices, reminders, payment tracking and parent receipts using your current fee process.",
      outcome: "Show me fee automation",
    };
    if (topic === "Admissions" || /crm|enrol|admission|demo booking|lead/.test(haystack)) return {
      heading: "See the enquiry-to-enrolment workflow",
      body: "Walk through lead follow-up, demo assignment and enrolment handoff without spreadsheets or missed callbacks.",
      outcome: "Show me the admissions workflow",
    };
    if (/kpi|report|dashboard|roi|performance/.test(haystack)) return {
      heading: "Turn your weekly numbers into an action list",
      body: "See the owner dashboard that connects attendance, collections, enrolments and teacher activity.",
      outcome: "Show me the owner dashboard",
    };
    if (topic === "Teaching") return {
      heading: "Connect better classes to measurable business results",
      body: "See how attendance, recordings, parent visibility and teacher activity appear in one operating view.",
      outcome: "Show me the complete workflow",
    };
    return generic;
  }, [lang, post, slug, t.ctaHeading, t.ctaSub, t.requestDemo, topic]);
  const demoPath = `/get-started?exp=${BLOG_CTA_EXPERIMENT}&variant=${ctaVariant}&from=${encodeURIComponent(slug)}`;
  const relatedTemplate = topic === "Admissions"
    ? { to: "/resources/coaching-centre-admission-pipeline-template", title: "Turn follow-up advice into a visible pipeline.", body: "A free CSV starter for enquiry stages, owners, demo dates and next actions, with a worked example. No signup required.", label: "Get the admission-pipeline template" }
    : topic === "Billing"
    ? { to: "/resources/coaching-centre-fee-tracker", title: "Put the fee workflow into practice.", body: "A free CSV starter for invoices, part payments and credits, with a worked example. No signup required.", label: "Get the free fee tracker" }
    : topic === "Teaching" || (topic === "Operations" && /teacher|schedul|leave|batch/i.test(`${slug} ${post?.title ?? ""}`))
      ? { to: "/resources/teacher-handover-checklist", title: "Make the next class handover clearer.", body: "A free editable checklist for session details, lesson resources and after-class follow-up. No signup required.", label: "Get the teacher-handover checklist" }
      : null;
  const solutionHaystack = `${slug} ${post?.title ?? ""}`.toLowerCase();
  const attendanceIntent = /attendance|schedul|timetable|availability|reschedul|calendar|batch/.test(solutionHaystack);
  const relatedSolution = topic === "Admissions"
    ? { to: "/solutions/coaching-centre-admission-crm", eyebrow: "Related product workflow", title: "Manage enquiries, demos and follow-ups in one admission CRM", body: "Give every lead an owner, stage and dated next action, then carry the same family into payment and enrolment.", label: "Explore admission CRM" }
    : topic === "Billing"
      ? { to: "/solutions/fee-management-software-for-coaching-centres", eyebrow: "Related product workflow", title: "Connect invoices, reminders and payments to each student", body: "See the fee-management workflow for online payments, cash entries, part payments, receipts and overdue follow-up.", label: "Explore fee management" }
      : attendanceIntent
        ? { to: "/solutions/online-attendance-software-for-institutes", eyebrow: "Related product workflow", title: "Connect schedules, live sessions and attendance", body: "See how recurring batches, session changes and attendance records stay visible to staff and families.", label: "Explore attendance software" }
        : topic === "Teaching"
        ? { to: "/solutions/live-class-software-for-institutes", eyebrow: "Related product workflow", title: "Run the live class and its follow-up in one platform", body: "Connect video, whiteboard, activities, recordings and attendance to the teacher and parent portals.", label: "Explore live-class software" }
        : { to: "/solutions/tuition-centre-management-software", eyebrow: "Related product workflow", title: "Run the centre from enquiry to paid class", body: "See how batches, scheduling, attendance, fees, admissions and parent updates work from one shared student record.", label: "Explore centre management" };
  const progress = useScrollProgress();
  const [copied, setCopied] = useState(false);
  const [activeHeading, setActiveHeading] = useState("");
  const pageUrl = `${window.location.origin}/blog/${slug}`;

  useEffect(() => {
    if (headings.length === 0) return;
    setActiveHeading(headings[0].id);
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible?.target.id) setActiveHeading(visible.target.id);
      },
      { rootMargin: "-96px 0px -65% 0px", threshold: [0, 1] }
    );
    headings.forEach((heading) => {
      const element = document.getElementById(heading.id);
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, [headings, slug]);

  useEffect(() => {
    if (!post) return;
    trackMarketingEvent("experiment_viewed", `/blog/${slug}`, `${BLOG_CTA_EXPERIMENT}:${ctaVariant}`);
  }, [ctaVariant, post, slug]);

  const tableOfContents = headings.length > 1 ? (
    <nav aria-label={t.onThisPage} className="border border-[#E2E7EF] bg-white p-5 shadow-[0_16px_40px_-30px_rgba(15,23,42,0.35)] sm:p-6">
      <div className="flex items-center justify-between gap-4 border-b border-[#E8ECF2] pb-4">
        <p className="font-display text-sm font-extrabold uppercase tracking-[0.08em] text-[#111] rtl:tracking-normal">{t.onThisPage}</p>
        <span className="text-xs font-bold text-[#8A94A4]">{headings.length} sections</span>
      </div>
      <ol className="mt-3 flex flex-col">
        {headings.map((heading, index) => {
          const active = activeHeading === heading.id;
          return (
            <li key={heading.id}>
              <a
                href={`#${heading.id}`}
                aria-current={active ? "location" : undefined}
                className={cn(
                  "group flex items-start gap-3 border-s-2 py-3 ps-3 text-sm leading-snug transition-colors",
                  FOCUS_RING,
                  active ? "border-[#F97316] bg-[#FFF7ED] font-bold text-[#9A3412]" : "border-transparent text-[#5B6472] hover:border-[#FDBA74] hover:bg-[#FFFBF7] hover:text-[#111]"
                )}
              >
                <span className={cn("mt-px font-mono text-[11px] font-bold", active ? "text-[#EA580C]" : "text-[#9AA3B1] group-hover:text-[#EA580C]")}>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span>{heading.text}</span>
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  ) : null;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked (insecure context, permissions) — nothing useful to show.
    }
  }

  return (
    <div className="theme-light-scope marketing-square min-h-screen bg-white text-[#171B22]">
      {/* Always renders — previously only rendered once `post` loaded, so a crawler hitting
          this route directly (or the loading/not-found states) got no meta tags at all,
          just index.html's site-wide defaults for every /blog/:slug URL. */}
      {post ? (
        <Seo
          title={blogSeoTitle(post.title, slug)}
          description={seoDescription}
          path={`/blog/${slug}`}
          type="article"
          image={blogImage(slug) ? `${SITE_URL}${blogImage(slug)}` : undefined}
          jsonLd={{
            "@context": "https://schema.org",
            "@type": "BlogPosting",
            headline: post.title.slice(0, 110),
            description: seoDescription,
            datePublished: post.publishedAtUtc,
            dateModified: post.publishedAtUtc,
            mainEntityOfPage: `${SITE_URL}/blog/${slug}`,
            url: `${SITE_URL}/blog/${slug}`,
            inLanguage: "en-IN",
            articleSection: topic ?? "Academy management",
            wordCount,
            isPartOf: { "@type": "Blog", name: "Meet to Manage Blog", url: `${SITE_URL}/blog` },
            breadcrumb: {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
                { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE_URL}/blog` },
                { "@type": "ListItem", position: 3, name: post.title, item: `${SITE_URL}/blog/${slug}` },
              ],
            },
            ...(blogImage(slug) ? { image: `${SITE_URL}${blogImage(slug)}` } : {}),
            author: { "@type": "Organization", name: "Meet to Manage", url: `${SITE_URL}/` },
            publisher: { "@type": "Organization", name: "Meet to Manage" },
          }}
        />
      ) : (
        <Seo
          title="Blog — Meet to Manage"
          description="Practical notes on running a modern academy: admissions, billing automation and scheduling."
          path={`/blog/${slug}`}
          noindex={!loading && notFound}
        />
      )}

      <div
        className="fixed inset-x-0 top-0 z-40 h-1 origin-left bg-[linear-gradient(90deg,#F97316_0%,#F53BA6_55%,#7C5CFC_100%)] rtl:origin-right"
        style={{ transform: `scaleX(${progress})` }}
        role="progressbar"
        aria-label={t.progressAria}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
      />

      <MarketingNav />

      {post && topic && (
        <section className="relative overflow-hidden border-b border-[#F1E6DC]" style={{ background: HERO_BG }}>
          <div className="absolute -left-20 top-12 h-64 w-64 rounded-full bg-[#FB923C]/10 blur-3xl" aria-hidden />
          <div className="absolute -right-20 bottom-0 h-72 w-72 rounded-full bg-[#FDE68A]/20 blur-3xl" aria-hidden />
          <div className="relative mx-auto max-w-[1060px] px-5 py-[clamp(48px,6vw,88px)] text-center">
            <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center justify-center gap-2 text-xs font-semibold text-[#6B7280]">
              <Link to="/" className="hover:text-[#C2410C]">Home</Link>
              <span aria-hidden>/</span>
              <Link to="/blog" className="hover:text-[#C2410C]">Blog</Link>
              <span aria-hidden>/</span>
              <span aria-current="page" className="max-w-[36ch] truncate text-[#374151]">{post.title}</span>
            </nav>
            <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-semibold text-[#5B6472]">
              <TopicChip topic={topic} />
              <span>{formatDate(post.publishedAtUtc)}</span>
              <span aria-hidden>·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" /> {t.readMinutes(post.readMinutes)}
              </span>
            </div>
            <h1 className="font-display mx-auto mt-6 max-w-[24ch] text-[clamp(2rem,4.2vw,3.5rem)] font-extrabold leading-[1.1] tracking-[-0.03em] text-[#111] rtl:tracking-normal">
              {post.title}
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-[clamp(1rem,1.4vw,1.1875rem)] leading-relaxed text-[#444]">{post.excerpt}</p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm font-semibold text-[#5B6472]">
              <span className="inline-flex items-center gap-2"><BookOpen className="h-4 w-4 text-[#EA580C]" />{t.byline}</span>
              <span className="inline-flex items-center gap-2"><Target className="h-4 w-4 text-[#EA580C]" />Practical steps, no filler</span>
            </div>
            {blogImage(slug) && (
              <figure className="mt-10 overflow-hidden rounded-[2rem] border border-[#F2D7C2] bg-[#FFF7ED] p-2 shadow-[0_28px_70px_-38px_rgba(154,52,18,0.45)] sm:p-3">
                <img
                  loading="eager"
                  src={blogImage(slug)}
                  alt={`Featured image for ${post.title}`}
                  width={1536}
                  height={1024}
                  className="aspect-[16/9] w-full rounded-[1.4rem] object-cover"
                  decoding="async"
                />
              </figure>
            )}
          </div>
        </section>
      )}

      <div className="mx-auto max-w-[1160px] px-5 py-[clamp(36px,5vw,72px)]">
        {loading ? (
          <div className="flex justify-center py-16 text-[#5B6472]">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : !post ? (
          <EmptyState
            className="mx-auto max-w-[760px] rounded-none"
            icon={AlertCircle}
            title={t.notFoundTitle}
            description={live && error ? t.notFoundLoadError(error) : t.notFoundMoved}
          />
        ) : (
          <>
            {tableOfContents && <div className="mb-9 lg:hidden">{tableOfContents}</div>}
            <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,720px)_320px] lg:justify-between">
            <article className="min-w-0">
              {learningPoints.length > 1 && (
                <aside aria-label="What you will learn" className="mb-9 overflow-hidden rounded-3xl border border-[#F0D4BD] bg-[linear-gradient(135deg,#FFF8F1_0%,#FFFFFF_58%,#FFF3E7_100%)] p-6 shadow-[0_18px_50px_-36px_rgba(154,52,18,0.45)] sm:p-7">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EA580C] text-white shadow-[0_10px_22px_-12px_rgba(194,65,12,0.8)]"><Sparkles className="h-5 w-5" /></span>
                    <div>
                      <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#9A3412]">Guide snapshot</p>
                      <h2 className="font-display mt-0.5 text-xl font-extrabold text-[#292524]">What you will learn</h2>
                    </div>
                  </div>
                  <div className="mt-5 grid gap-3 sm:grid-cols-3">
                    {learningPoints.map((heading, index) => (
                      <a key={heading.id} href={`#${heading.id}`} className="group rounded-2xl border border-[#F1DFD1] bg-white/90 p-4 text-sm font-bold leading-snug text-[#44403C] shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#FB923C] hover:text-[#9A3412]">
                        <span className="mb-2 block font-mono text-[11px] font-extrabold text-[#EA580C]">0{index + 1}</span>
                        {heading.text}
                      </a>
                    ))}
                  </div>
                </aside>
              )}
              <aside aria-label="Choose your next step" className="mb-9 border border-[#F0D4BD] bg-[#FFF8F1] p-5 sm:p-6">
                <p className="text-xs font-bold uppercase tracking-wider text-[#9A3412]">Solve this workflow in your academy</p>
                <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
                  Read the guide, then see the matching product workflow or bring your current process to a free 30-minute walkthrough.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <Link
                    to={relatedSolution.to}
                    onClick={() => trackMarketingEvent("content_cta_clicked", `/blog/${slug}`, `blog-intro:${topic?.toLowerCase() ?? "operations"}`)}
                    className="inline-flex items-center gap-2 rounded-lg px-1 py-2 text-sm font-bold text-[#C2410C]"
                  >
                    {relatedSolution.label}<ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </Link>
                  <Link
                    to={demoPath}
                    onClick={() => trackMarketingEvent("sales_cta_clicked", `/blog/${slug}`, `blog-intro:${ctaVariant}`)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#EA580C] px-5 py-2.5 text-sm font-extrabold text-white shadow-[0_10px_24px_-12px_rgba(194,65,12,0.9)] transition-colors hover:bg-[#C2410C]"
                  >
                    {lang === "en" ? "Book my free 30-minute demo" : t.requestDemo}<ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </Link>
                </div>
                {lang === "en" && <p className="mt-3 text-xs font-medium text-[#78716C]">Less than 1 minute to request · No payment details · We confirm the time with you</p>}
              </aside>
              <div className="flex flex-col gap-6">
                {slug === NO_SHOWS_SLUG && (
                  <aside className="border-s-4 border-[#F97316] bg-[#FFF8F1] p-5 text-[15px] leading-relaxed text-[#444] sm:p-7">
                    <strong className="block text-[#111]">For coaching centres and online academies</strong>
                    This guide is for academy owners and administrators in India who want fewer missed student classes and demo bookings. It focuses on parent reminders, class scheduling, attendance tracking and follow-up—not sports lessons or event ticketing.
                  </aside>
                )}
                {blocks.map((block, i) =>
                  block.kind === "heading" ? (
                    <h2
                      key={i}
                      id={block.id}
                      className="font-display mt-8 flex scroll-mt-28 items-start gap-3 border-t border-[#E8ECF2] pt-8 text-[clamp(1.5rem,2.4vw,2rem)] font-extrabold leading-[1.25] tracking-[-0.025em] text-[#111] first:mt-0 first:border-t-0 first:pt-0 rtl:tracking-normal"
                    >
                      <span className="mt-[0.2em] h-[0.9em] w-1 shrink-0 bg-[linear-gradient(180deg,#F97316,#F53BA6)]" aria-hidden />
                      {block.text}
                    </h2>
                  ) : block.kind === "list" ? (
                    <ul key={i} className="flex flex-col gap-3 border-s-4 border-[#F97316] bg-[#FFF8F1] p-5 sm:p-7">
                      {block.items.map((item, j) => (
                        <li key={j} className="flex items-start gap-3 text-[clamp(1rem,1.3vw,1.0625rem)] leading-[1.65] text-[#333]">
                          <span className="mt-[0.25em] flex h-5 w-5 shrink-0 items-center justify-center bg-[#EA580C] text-white">
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          </span>
                          <span>{renderInline(item)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p
                      key={i}
                      className={
                        i === firstTextIndex
                          ? "border-s-4 border-[#F97316] ps-5 text-[clamp(1.125rem,1.6vw,1.3125rem)] font-medium leading-[1.75] text-[#1F2430]"
                          : "text-[clamp(1.0625rem,1.3vw,1.125rem)] leading-[1.9] text-[#343A46]"
                      }
                    >
                      {renderInline(block.text)}
                    </p>
                  )
                )}
              </div>

              <aside aria-label="Related Meet to Manage workflow" className="mt-10 border border-[#DCE4EE] bg-[#F8FAFC] p-6 sm:p-7">
                <p className="text-xs font-bold uppercase tracking-wider text-[#475569]">{relatedSolution.eyebrow}</p>
                <h2 className="font-display mt-3 text-xl font-extrabold leading-tight text-[#111]">{relatedSolution.title}</h2>
                <p className="mt-3 text-sm leading-relaxed text-[#5B6472]">{relatedSolution.body}</p>
                <Link
                  to={relatedSolution.to}
                  onClick={() => trackMarketingEvent("content_cta_clicked", `/blog/${slug}`, `blog-article:${topic?.toLowerCase() ?? "operations"}`)}
                  className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#C2410C]"
                >
                  {relatedSolution.label}<ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                </Link>
              </aside>

              {relatedTemplate && <aside aria-label="Related free template" className="mt-10 rounded-2xl border border-[#EEDACB] bg-[#FFF6EE] p-6 sm:p-7">
                <p className="text-xs font-bold uppercase tracking-wider text-[#A4431B]">Free coaching centre resource</p>
                <h2 className="font-display mt-3 text-xl font-extrabold leading-tight text-[#1C1917]">{relatedTemplate.title}</h2>
                <p className="mt-3 text-sm leading-relaxed text-[#625A53]">{relatedTemplate.body}</p>
                <Link
                  to={relatedTemplate.to}
                  onClick={() => trackMarketingEvent("content_cta_clicked", `/blog/${slug}`, `blog-template:${topic?.toLowerCase() ?? "operations"}`)}
                  className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#C2410C]"
                >{relatedTemplate.label}<ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" /></Link>
              </aside>}

              <div className="mt-12 flex flex-wrap items-center gap-3 border-y border-[#E6EAF2] py-5">
                <span className="me-2 text-sm font-bold text-[#111]">{t.share}</span>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`${post.title} ${pageUrl}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="WhatsApp"
                  className={SHARE_BUTTON}
                >
                  <MessageCircle className="h-4 w-4" />
                </a>
                <a
                  href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(pageUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="LinkedIn"
                  className={SHARE_BUTTON}
                >
                  <Linkedin className="h-4 w-4" />
                </a>
                <button type="button" onClick={copyLink} aria-label={t.copyLink} className={SHARE_BUTTON}>
                  {copied ? <Check className="h-4 w-4 text-[#16A34A]" /> : <Link2 className="h-4 w-4" />}
                </button>
                {copied && (
                  <span className="text-xs font-semibold text-[#16A34A]" role="status">
                    {t.copied}
                  </span>
                )}
              </div>

              <div className="relative mt-12 overflow-hidden rounded-[2rem] border border-[#F3C9A9] bg-[linear-gradient(135deg,#FFF7ED_0%,#FFFFFF_50%,#FFEDD5_100%)] px-6 py-12 text-center shadow-[0_26px_70px_-44px_rgba(154,52,18,0.6)] sm:px-12">
                <div className="absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[#FDBA74]/25 blur-3xl" aria-hidden />
                <div className="relative">
                  <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EA580C] text-white shadow-[0_12px_28px_-14px_rgba(194,65,12,0.9)]"><CalendarDays className="h-6 w-6" /></span>
                  <p className="mt-5 text-xs font-extrabold uppercase tracking-[0.12em] text-[#9A3412]">Your next practical step</p>
                  <h3 className="font-display mx-auto mt-2 max-w-xl text-[clamp(1.5rem,2.4vw,2.125rem)] font-extrabold leading-tight tracking-[-0.02em] text-[#292524] rtl:tracking-normal">{conversionCta.heading}</h3>
                  <p className="mx-auto mt-3 max-w-md text-base leading-relaxed text-[#625A53]">{conversionCta.body}</p>
                  <Link
                    to={demoPath}
                    onClick={() => trackMarketingEvent("sales_cta_clicked", `/blog/${slug}`, `blog-bottom:${ctaVariant}`)}
                    className={cn(CTA_ORANGE, "mt-7")}
                  >
                    {ctaVariant === "a" ? t.requestDemo : conversionCta.outcome} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
                  </Link>
                  <div><PricingLink className="text-[#9A3412] hover:text-[#7C2D12]" /></div>
                </div>
              </div>
            </article>

            <aside className="hidden lg:block">
              <div className="sticky top-24 flex flex-col gap-6">
                {tableOfContents}
                <div className="relative overflow-hidden rounded-3xl border border-[#F0D4BD] bg-[linear-gradient(145deg,#FFF7ED,#FFFFFF)] p-6 shadow-[0_18px_50px_-34px_rgba(154,52,18,0.5)]">
                  <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-[#FDBA74]/25 blur-2xl" aria-hidden />
                  <div className="relative">
                    <span className="mb-4 flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EA580C] text-white"><CalendarDays className="h-5 w-5" /></span>
                    <p className="font-display text-lg font-extrabold leading-snug text-[#292524]">{conversionCta.heading}</p>
                    <p className="mt-2 text-sm leading-relaxed text-[#625A53]">{conversionCta.body}</p>
                    <Link
                      to={demoPath}
                      onClick={() => trackMarketingEvent("sales_cta_clicked", `/blog/${slug}`, `blog-sidebar:${ctaVariant}`)}
                      className={cn(CTA_ORANGE, "mt-5 w-full min-w-0 px-4 py-3 text-sm")}
                    >
                      {ctaVariant === "a" ? t.sideCta : conversionCta.outcome}
                    </Link>
                    <a
                      href={WHATSAPP_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#166534] hover:text-[#14532D]"
                      onClick={() => trackMarketingEvent("whatsapp_clicked", `/blog/${slug}`, `blog-sidebar:whatsapp`)}
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" /> {t.whatsapp}
                    </a>
                  </div>
                </div>
              </div>
            </aside>
          </div>
          </>
        )}
      </div>

      {more.length > 0 && (
        <section className="border-t border-[#F1E6DC] bg-[#FFFBF7] py-[clamp(48px,6vw,80px)]">
          <div className="mx-auto max-w-[1160px] px-5">
            <p className={EYEBROW}>{t.moreFromBlog}</p>
            <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {more.map((p) => (
                <PostCard key={p.slug} post={p} readMinutes={t.readMinutes} />
              ))}
            </div>
          </div>
        </section>
      )}

      <MarketingFooter />
    </div>
  );
}
