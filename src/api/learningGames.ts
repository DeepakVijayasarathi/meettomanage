import { apiFetch } from "@/lib/api";
import { platformRequest } from "@/api/platform";
import type { LearningGame, LearningGameContent } from "@/features/shared/learningGameCatalog";

type Row = Omit<LearningGame, "content"> & { content: LearningGameContent };

/** The games an academy plays: the active platform catalogue. Empty until the platform adds games. */
export const listLearningGames = () => apiFetch<Row[]>("/api/learning-games");

export const platformLearningGames = {
  list: (token: string) => platformRequest<Row[]>("/learning-games", token),
  create: (token: string, game: LearningGame) => platformRequest<Row>("/learning-games", token, "POST", game),
  update: (token: string, id: string, game: LearningGame) => platformRequest<Row>(`/learning-games/${id}`, token, "PUT", game),
  remove: (token: string, id: string) => platformRequest<void>(`/learning-games/${id}`, token, "DELETE"),
};
