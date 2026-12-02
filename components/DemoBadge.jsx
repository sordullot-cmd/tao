"use client";

/**
 * DemoBadge — rappelle qu'on est dans le compte démo, et en fait sortir.
 *
 * Toujours visible tant qu'on y est : des données inventées qu'on prendrait
 * pour les siennes, c'est le seul vrai risque de ce compte. Monté dans le
 * layout racine, à côté d'OfflineBadge : il suit toutes les pages.
 */

import { useEffect, useState } from "react";
import { T } from "@/lib/ui/tokens";
import { TYPE } from "@/lib/ui/type";
import { isDemoMode, exitDemo } from "@/lib/devDemo";

export default function DemoBadge() {
  // Lu après le montage : le serveur ne voit pas le localStorage, et l'écart
  // ferait échouer l'hydratation.
  const [demo, setDemo] = useState(false);
  useEffect(() => { setDemo(isDemoMode()); }, []);
  if (!demo) return null;

  const leave = () => {
    exitDemo();
    window.location.href = "/login";
  };

  return (
    <div
      role="status"
      style={{
        position: "fixed", left: "50%", bottom: 16, transform: "translateX(-50%)", zIndex: 60,
        display: "flex", alignItems: "center", gap: 10,
        padding: "6px 6px 6px 14px", borderRadius: 999,
        background: T.white, color: T.text, boxShadow: T.elevCard,
        ...TYPE.caption,
      }}
    >
      <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: T.amber, flexShrink: 0 }} />
      Compte démo — données fictives
      <button
        type="button"
        onClick={leave}
        style={{
          border: "none", cursor: "pointer", fontFamily: "inherit", borderRadius: 999,
          padding: "6px 12px", background: T.text, color: T.textInverted,
          ...TYPE.caption, fontWeight: 600,
        }}
      >
        Revenir à mon compte
      </button>
    </div>
  );
}
