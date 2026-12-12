import { apiFetch } from "@/lib/api";
import { platformRequest } from "@/api/platform";
import type { GameCategory, LearningGame, LearningGameContent } from "@/features/shared/learningGameCatalog";

type Row = Omit<LearningGame, "content"> & { content: LearningGameContent };

/** What an academy plays: the active platform catalogue (empty until the platform adds games), and the subjects its plan includes. */
export const listLearningGames = () => apiFetch<{ subjects: GameCategory[]; games: Row[] }>("/api/learning-games");

export interface SubjectAccessRow { tenantId: string; name: string; code: string; managed: boolean; plan: string | null; subjects: Record<string, boolean> }

export const platformLearningGames = {
  list: (token: string) => platformRequest<Row[]>("/learning-games", token),
  create: (token: string, game: LearningGame) => platformRequest<Row>("/learning-games", token, "POST", game),
  update: (token: string, id: string, game: LearningGame) => platformRequest<Row>(`/learning-games/${id}`, token, "PUT", game),
  remove: (token: string, id: string) => platformRequest<void>(`/learning-games/${id}`, token, "DELETE"),
  access: (token: string) => platformRequest<{ subjects: GameCategory[]; tenants: SubjectAccessRow[] }>("/learning-games/access", token),
  setAccess: (token: string, tenantId: string, subjects: Record<string, boolean>) => platformRequest<void>(`/learning-games/access/${tenantId}`, token, "PUT", { subjects }),
};
