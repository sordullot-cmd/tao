"use client";

/**
 * Briques de mise en page propres au Focus.
 *
 * Elles reprennent la grammaire du bandeau de la fiche d'un compte (titres en
 * petites capitales grises, états en point de couleur) sans toucher aux
 * briques partagées de `components/ui/da.jsx` : `SectionTitle` y sert encore
 * des pages qui n'ont pas été portées, et la changer là les aurait toutes
 * basculées d'un coup.
 */

import React from "react";
import { Info } from "lucide-react";
import { T } from "@/lib/ui/tokens";
import { TYPE } from "@/lib/ui/type";
import { CARD, CELL_TITLE } from "@/components/ui/da";

/** Padding des cartes et cellules de la page : celui de `SPLIT_CELL`. */
export const PAD = "20px 24px";

/**
 * Titre de section hors carte. Un `h2` et non un simple `span` : le titre
 * gras de 18 px qu'il remplace en était un, et la page garde ainsi le même
 * plan pour un lecteur d'écran — seule l'encre recule.
 */
export function SectionHead({ children, action }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 28 }}>
      <h2 style={{ ...CELL_TITLE, margin: 0 }}>{children}</h2>
      {action}
    </div>
  );
}

/**
 * Un état, pas une pastille : un point de 6 px et son libellé gris, sans
 * aplat ni contour — le `Badge` du Daily flow. Les pastilles teintées
 * faisaient de chaque mode un petit bouton, et trois teintes vives par ligne
 * de programme rivalisaient avec l'heure, qui est ce qu'on vient lire.
 * Sans couleur, pas de point : un libellé neutre n'a rien à signaler.
 */
export function StateBadge({ color, children }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 6, ...TYPE.caption,
      color: T.textSub, whiteSpace: "nowrap", flexShrink: 0,
    }}>
      {color && <span aria-hidden style={{ width: 6, height: 6, borderRadius: "50%", background: color, flexShrink: 0 }} />}
      {children}
    </span>
  );
}

/**
 * Note de bas de bloc — ce que le blocage ou les programmes tiennent
 * réellement. Une carte comme les autres, au même retrait : c'est une limite
 * qu'on énonce, pas une alerte, elle n'a donc ni teinte ni cadre à elle.
 */
export function Notice({ children }) {
  return (
    <div style={{ ...CARD, padding: PAD, display: "flex", gap: 10, alignItems: "flex-start" }}>
      <Info size={15} color={T.textMut} style={{ flexShrink: 0, marginTop: 1 }} />
      <div style={{ ...TYPE.label, color: T.textSub, lineHeight: 1.6 }}>{children}</div>
    </div>
  );
}
