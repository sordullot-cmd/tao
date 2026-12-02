import { TAG_COLORS } from "@/lib/ui/tradingColors";

/* Les émotions qu'on pose sur un trade. Sorties de la page Trades : le
   tableau de bord les relit pour ses statistiques, et deux listes tenues à
   la main auraient fini par ne plus porter les mêmes identifiants — une
   émotion renommée d'un côté aurait disparu des chiffres de l'autre.
   La couleur ne sert plus au formulaire (neutre) ; elle reste pour les
   lectures qui veulent distinguer le bon du mauvais d'un coup d'œil. */
export const EMOTION_TAGS = [
  { id: "fomo", label: "FOMO", color: TAG_COLORS.red },
  { id: "revenge", label: "Vengeance", color: TAG_COLORS.red },
  { id: "overconfident", label: "Trop confiant", color: TAG_COLORS.orange },
  { id: "hesitation", label: "Hésitation", color: TAG_COLORS.orange },
  { id: "calm", label: "Calme & focus", color: TAG_COLORS.green },
  { id: "followed", label: "Plan suivi", color: TAG_COLORS.green },
  { id: "boredom", label: "Trade ennui", color: TAG_COLORS.blue },
  { id: "earlyexit", label: "Sortie anticipée", color: TAG_COLORS.purple },
  { id: "earlyentry", label: "Entrée trop tôt", color: TAG_COLORS.purple },
] as const;

export const EMOTION_CACHE_KEY = "tao_emotion_tags";
