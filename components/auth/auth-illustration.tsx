import { Check } from "lucide-react";

/**
 * Decorative artwork for the sign-in panel: a press proof with crop marks and a CMYK colour bar,
 * an invoice stamped paid, a follow-up and a small chart. Everything is drawn in code, sits on the
 * brand colour, and is hidden from screen readers. The figures are illustrative, not real data.
 */
export function AuthIllustration() {
  return (
    <div aria-hidden className="relative mx-auto h-[360px] w-full max-w-[460px] select-none">
      {/* Press proof sheet */}
      <div className="absolute top-2 left-4 h-[300px] w-[230px] -rotate-6 rounded-sm bg-[#fbfaf6] shadow-[0_24px_48px_-12px_rgb(0_0_0/0.35)]">
        <CropMarks />
        <div className="absolute inset-6 flex flex-col gap-3">
          <div className="h-24 rounded-sm bg-[linear-gradient(135deg,#e9c46a_0%,#e76f51_55%,#264653_100%)]" />
          <div className="h-2.5 w-4/5 rounded-full bg-[#1b1a17]/80" />
          <div className="h-2 w-full rounded-full bg-[#1b1a17]/15" />
          <div className="h-2 w-11/12 rounded-full bg-[#1b1a17]/15" />
          <div className="h-2 w-2/3 rounded-full bg-[#1b1a17]/15" />
          <div className="mt-auto flex gap-1">
            {["#00a3e0", "#e6007e", "#ffd400", "#1b1a17"].map((c) => (
              <span key={c} className="h-3 flex-1 rounded-[1px]" style={{ background: c }} />
            ))}
            {[80, 60, 40, 20].map((o) => (
              <span key={o} className="h-3 flex-1 rounded-[1px] bg-[#1b1a17]" style={{ opacity: o / 100 }} />
            ))}
          </div>
        </div>
      </div>

      {/* Invoice, stamped paid */}
      <div className="absolute top-16 right-2 w-[230px] rotate-3 rounded-xl bg-white p-4 text-[#1b1a17] shadow-[0_24px_48px_-12px_rgb(0_0_0/0.35)]">
        <div className="flex items-baseline justify-between">
          <span className="font-serif text-lg text-primary">Invoice</span>
          <span className="font-mono text-[10px] text-[#6b675e]">INV-0142</span>
        </div>
        <div className="mt-3 space-y-1.5">
          {[
            ["Calendars × 500", "24,000"],
            ["Price lists × 300", "6,000"],
            ["Design", "1,000"],
          ].map(([item, amt]) => (
            <div key={item} className="flex justify-between text-[11px]">
              <span className="text-[#4a4740]">{item}</span>
              <span className="tabular-nums">{amt}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 flex justify-between border-t border-[#e4e0d7] pt-2 text-xs font-semibold">
          <span>Total</span>
          <span className="tabular-nums">₹35,750</span>
        </div>
        <span className="absolute -right-3 -bottom-4 -rotate-12 rounded-md border-2 border-[#1f6b45] bg-white/90 px-2 py-0.5 font-serif text-sm tracking-[0.2em] text-[#1f6b45]">
          PAID
        </span>
      </div>

      {/* Follow-up reminder */}
      <div className="absolute bottom-6 left-0 flex w-[250px] items-center gap-3 rounded-xl bg-white/95 p-3 text-[#1b1a17] shadow-[0_18px_40px_-12px_rgb(0_0_0/0.35)]">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Check className="size-4" />
        </span>
        <div className="min-w-0 leading-tight">
          <p className="text-xs font-medium">Proof approved</p>
          <p className="truncate text-[11px] text-[#6b675e]">Wedding cards go to press at 3 pm</p>
        </div>
      </div>

      {/* Collections chart */}
      <div className="absolute right-6 bottom-0 w-[150px] rounded-xl bg-white/95 p-3 text-[#1b1a17] shadow-[0_18px_40px_-12px_rgb(0_0_0/0.35)]">
        <p className="text-[10px] text-[#6b675e]">Collected this month</p>
        <p className="font-serif text-base tabular-nums">₹2.36L</p>
        <div className="mt-2 flex h-10 items-end gap-1">
          {[38, 52, 44, 61, 49, 72, 66].map((v, i) => (
            <span
              key={i}
              className="flex-1 rounded-t-[2px]"
              style={{ height: `${(v / 72) * 100}%`, background: i === 6 ? "var(--primary)" : "#d6d1c5" }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Printer's crop marks at the four corners of the proof. */
function CropMarks() {
  const corner = "absolute size-4 border-[#1b1a17]/60";
  return (
    <>
      <span className={`${corner} top-2 left-2 border-t border-l`} />
      <span className={`${corner} top-2 right-2 border-t border-r`} />
      <span className={`${corner} bottom-2 left-2 border-b border-l`} />
      <span className={`${corner} right-2 bottom-2 border-r border-b`} />
    </>
  );
}
