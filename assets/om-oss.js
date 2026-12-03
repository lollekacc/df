(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const animations = new Set();
  reduced.addEventListener('change', () => { if (reduced.matches) animations.forEach(animation => animation.cancel()); });
  if (!('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    observer.unobserve(entry.target);
    if (reduced.matches || !entry.target.animate) return;
    const animation = entry.target.animate([
      { opacity: .2, transform: 'translateY(20px)' },
      { opacity: 1, transform: 'translateY(0)' }
    ], { duration: 700, easing: 'cubic-bezier(.16,1,.3,1)' });
    animations.add(animation);
    animation.finished.then(() => animations.delete(animation), () => animations.delete(animation));
  }), { threshold: .1 });
  document.querySelectorAll('.about-art, .about-process-card, .about-film, .about-clarity-copy').forEach(element => observer.observe(element));
})();
