(() => {
  'use strict';

  const motionStyle = getComputedStyle(document.documentElement);
  const revealDuration = parseFloat(motionStyle.getPropertyValue('--duration-reveal')) || 700;
  const revealEasing = motionStyle.getPropertyValue('--ease-standard').trim() || 'ease-out';

  const page = document.querySelector('.plans-studio-page');
  const art = document.querySelector('.mobile-art');
  const control = document.querySelector('[data-mobile-motion]');
  const offers = (document.getElementById('offers-container') || document.getElementById('offers'));
  if (!page || !art || !control || !offers) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const animations = new Set();
  let paused = false;
  const enabled = () => !paused && !reduced.matches && !document.hidden;
  function sync() {
    const allowed = enabled();
    page.dataset.mobileMotion = allowed ? 'on' : 'off';
    control.disabled = reduced.matches;
    control.setAttribute('aria-pressed', String(allowed));
    control.setAttribute('aria-label', reduced.matches ? 'Minskad rörelse enligt din systeminställning' : allowed ? 'Pausa illustrationer och animationer' : 'Starta illustrationer och animationer');
    control.querySelector('[data-mobile-motion-label]').textContent = allowed ? 'Rörelse på' : 'Stilla läge';
    control.firstElementChild.textContent = allowed ? 'Ⅱ' : '▶';
    if (!allowed) animations.forEach(animation => animation.cancel());
  }
  control.addEventListener('click', () => { paused = !paused; sync(); });
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  control.hidden = false;
  sync();

  function reveal(element, delay = 0) {
    if (!enabled() || !element.animate) return;
    const animation = element.animate([
      { opacity: .2, transform: 'translateY(18px)' },
      { opacity: 1, transform: 'translateY(0)' }
    ], { duration: revealDuration, delay, easing: revealEasing, fill: 'backwards' });
    animations.add(animation);
    animation.finished.then(() => animations.delete(animation), () => animations.delete(animation));
  }

  if (!('IntersectionObserver' in window)) return;
  new IntersectionObserver(entries => {
    art.classList.toggle('is-sleeping', !entries[0].isIntersecting);
  }, { threshold: .05 }).observe(art);
  const pending = new Set();
  const seen = new WeakSet();
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    reveal(entry.target, Number(entry.target.dataset.mobileDelay || 0));
    observer.unobserve(entry.target);
    pending.delete(entry.target);
  }), { threshold: .06 });

  function observeCards() {
    pending.forEach(card => {
      if (!card.isConnected) { observer.unobserve(card); pending.delete(card); }
    });
    offers.querySelectorAll('.subscription-offer-card, .bredband-offer-card').forEach((card, index) => {
      if (seen.has(card)) return;
      seen.add(card);
      card.dataset.mobileDelay = (index % 3) * 55;
      pending.add(card);
      observer.observe(card);
    });
  }
  new MutationObserver(observeCards).observe(offers, { childList: true });
  observeCards();
  document.querySelectorAll('.shop-hero-content, .bredband-hero-copy, .mobile-art, .mobile-catalog-heading').forEach(element => observer.observe(element));
})();
