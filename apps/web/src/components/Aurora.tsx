/**
 * Slow-moving colour behind dark surfaces. The parent needs the surface-ink class.
 * Smaller on phones, where full-size glows would overlap and wash out the text.
 */
export function Aurora() {
  return (
    <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
      <div className="absolute -top-1/3 -right-1/4 size-64 sm:size-[36rem] animate-drift rounded-full bg-peacock-400/30 blur-3xl" />
      <div className="absolute -bottom-1/2 left-1/4 size-48 sm:size-[28rem] animate-drift rounded-full bg-marigold-400/20 blur-3xl [animation-delay:-6s]" />
      <div className="absolute -bottom-1/3 -left-1/4 size-44 sm:size-[26rem] animate-drift rounded-full bg-coral-500/20 blur-3xl [animation-delay:-12s]" />
    </div>
  );
}
