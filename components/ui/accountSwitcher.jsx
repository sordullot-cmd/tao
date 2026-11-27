"use client";

/**
 * Menu des comptes, ouvert depuis le nom du compte en tête de sa page.
 *
 * Il remplace l'aller-retour liste → firme → compte : passer d'un compte à
 * son voisin demandait de remonter à la firme, qui répétait la page du compte
 * sans rien apprendre de plus. Ici tous les comptes sont à un clic, rangés
 * par firme — la firme n'est qu'un intertitre, elle n'a plus de page.
 */

import React from "react";
import { Check, ChevronDown } from "lucide-react";
import { T } from "@/lib/ui/tokens";
import { TYPE, TABULAR } from "@/lib/ui/type";
import { fmt } from "@/lib/ui/format";
import Popover from "@/components/ui/Popover";
import { LogoTile } from "@/components/ui/accountRows";
import { firmLogo } from "@/lib/accountBrand";
import { resolvePlatformIcon } from "@/lib/brokers/platforms";

const TYPE_LABEL = { eval: "Eval", funded: "Funded", live: "Live", demo: "Démo", failed: "Échoué" };

/**
 * @param {{
 *   accounts: object[], failed: object[], firms: object[], trades: object[],
 *   currentId: string | null,
 *   onOpenAccount: (id: string) => void,
 *   children: React.ReactNode,
 * }} props
 * `accounts` : les comptes vivants ; `failed` à part. `children` : le titre
 * qui sert de déclencheur.
 */
export default function AccountSwitcher({ accounts = [], failed = [], firms = [], trades = [], currentId, onOpenAccount, children }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);
  const close = React.useCallback(() => setOpen(false), []);

  /* P&L par compte : de quoi choisir le compte à ouvrir sans l'ouvrir. */
  const pnlById = React.useMemo(() => {
    const m = new Map();
    for (const tr of trades || []) {
      if (!tr?.account_id) continue;
      m.set(tr.account_id, (m.get(tr.account_id) || 0) + (Number(tr.pnl) || 0));
    }
    return m;
  }, [trades]);

  const groups = React.useMemo(() => {
    const byFirm = new Map((firms || []).map(f => [f.id, { key: f.id, firm: f, name: f.name || "Firme", accounts: [] }]));
    const solo = { key: "solo", name: "Comptes isolés", accounts: [] };
    for (const a of accounts) ((a.firm_id && byFirm.get(a.firm_id)) || solo).accounts.push(a);
    const byName = (x, y) => String(x.name || "").localeCompare(String(y.name || ""), "fr", { numeric: true });
    const out = [...byFirm.values()].filter(g => g.accounts.length > 0).sort(byName);
    if (solo.accounts.length) out.push(solo);
    if (failed.length) out.push({ key: "failed", failed: true, name: "Comptes échoués", accounts: [...failed] });
    out.forEach(g => g.accounts.sort(byName));
    return out;
  }, [accounts, failed, firms]);

  const go = (fn) => { setOpen(false); fn(); };

  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Changer de compte"
        style={{
          display: "inline-flex", alignItems: "center", gap: 6, maxWidth: "100%",
          padding: 0, border: "none", background: "transparent", color: "inherit",
          cursor: "pointer", fontFamily: "inherit", textAlign: "left",
        }}
      >
        {children}
        <ChevronDown size={16} strokeWidth={1.75} style={{ flexShrink: 0, color: T.textMut }} />
      </button>

      <Popover
        anchorRef={ref}
        open={open}
        onClose={close}
        align="start"
        minWidth={280}
        maxHeight={420}
        role="listbox"
        className="anim-pop"
        style={{ background: T.white, border: "none", borderRadius: 12, boxShadow: "var(--elev-overlay)", padding: 6 }}
      >
        <>
          {groups.map((g, gi) => {
            return (
              <div key={g.key} style={{ display: "flex", flexDirection: "column", gap: 1, paddingTop: gi > 0 ? 6 : 0 }}>
                {gi > 0 && <div style={{ height: 1, background: T.border, margin: "0 4px 6px" }} />}
                <div style={{ ...optionStyle(false), cursor: "default" }}>
                  {g.firm && <LogoTile src={firmLogo(g.firm)} size={18} name={g.name} />}
                  <span style={{ ...TYPE.caption, textTransform: "uppercase", color: T.textMut, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {g.name}
                  </span>
                </div>

                {g.accounts.map(a => {
                  const active = a.id === currentId;
                  const pnl = pnlById.get(a.id) || 0;
                  const logo = !g.firm && a.broker ? resolvePlatformIcon(a.broker) : null;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => go(() => onOpenAccount(a.id))}
                      style={{ ...optionStyle(active), paddingLeft: g.firm ? 36 : 10 }}
                      onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = T.accentBg; }}
                      onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = "transparent"; }}
                    >
                      {logo && <LogoTile src={logo} size={18} name={a.name} />}
                      <span style={{ ...TYPE.label, color: T.text, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {a.name || "Compte"}
                      </span>
                      {TYPE_LABEL[a.account_type] && (
                        <span style={{ ...TYPE.caption, color: T.textMut }}>{TYPE_LABEL[a.account_type]}</span>
                      )}
                      <span style={{ ...TYPE.caption, ...TABULAR, minWidth: 64, textAlign: "right", color: pnl > 0 ? T.pnlPos : pnl < 0 ? T.pnlNeg : T.textMut }}>
                        {pnl === 0 ? "—" : `${pnl > 0 ? "+" : ""}${fmt(pnl, false)}`}
                      </span>
                      <Check size={14} strokeWidth={2} style={{ flexShrink: 0, color: T.textSub, opacity: active ? 1 : 0 }} />
                    </button>
                  );
                })}
              </div>
            );
          })}
        </>
      </Popover>
    </div>
  );
}

function optionStyle(active) {
  return {
    width: "100%", display: "flex", alignItems: "center", gap: 8,
    padding: "7px 10px", borderRadius: 8, border: "none",
    background: active ? T.accentBg : "transparent", color: T.text,
    fontFamily: "inherit", textAlign: "left", cursor: "pointer",
    transition: "background 120ms var(--ease-out, ease)",
  };
}
