import type { Kalam } from "@/src/types";
import { translations as group1 } from "@/src/data/sharah-project/sections-01-05";
import { translations as group2 } from "@/src/data/sharah-project/sections-06-10";
import { translations as group3 } from "@/src/data/sharah-project/sections-11-15";
import { translations as group4 } from "@/src/data/sharah-project/sections-16-20";
import { translations as group5 } from "@/src/data/sharah-project/sections-21-25";

export const sharahProjectTranslations: Record<string, Partial<Kalam>> = {
  ...group1,
  ...group2,
  ...group3,
  ...group4,
  ...group5,
};
