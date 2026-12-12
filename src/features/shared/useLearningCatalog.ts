import { useEffect, useState } from "react";
import { apiEnabled } from "@/lib/api";
import { listLearningGames } from "@/api/learningGames";
import { BUILT_IN_GAMES, GAME_CATEGORIES, type GameCategory, type LearningGame } from "./learningGameCatalog";

/**
 * The games this academy can play: the platform's active catalogue (the built-in starter set until the
 * platform adds games), limited to the subjects its plan includes.
 */
export function useLearningCatalog(): { games: LearningGame[]; subjects: GameCategory[] } {
  const [catalog, setCatalog] = useState<LearningGame[]>(BUILT_IN_GAMES);
  const [subjects, setSubjects] = useState<GameCategory[]>(GAME_CATEGORIES);
  useEffect(() => {
    if (!apiEnabled()) return;
    let live = true;
    listLearningGames().then((result) => {
      if (!live) return;
      setSubjects(result.subjects);
      if (result.games.length > 0) setCatalog(result.games);
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  return { games: catalog.filter((game) => subjects.includes(game.category)), subjects };
}
