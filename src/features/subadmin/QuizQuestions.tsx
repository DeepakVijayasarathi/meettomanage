import AdminQuizQuestions from "@/features/admin/QuizQuestions";

/** The delegated portals' quiz bank page: the admin screen, limited to what this account was granted. */
export default function SubAdminQuizQuestions() {
  return <AdminQuizQuestions delegated />;
}
