(() => {
  'use strict';

  const motionStyle = getComputedStyle(document.documentElement);
  const revealDuration = parseFloat(motionStyle.getPropertyValue('--duration-reveal')) || 700;
  const revealEasing = motionStyle.getPropertyValue('--ease-standard').trim() || 'ease-out';

  const page = document.querySelector('.home-page');
  const video = document.getElementById('home-film');
  if (!page || !video) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const saveData = Boolean(navigator.connection?.saveData);
  const controls = document.querySelector('.home-film__controls');
  const toggle = document.querySelector('[data-film-toggle]');
  const seek = document.querySelector('[data-film-seek]');
  const chapters = [...document.querySelectorAll('[data-film-time]')];
  const animations = new Set();
  let paused = false;
  let userPaused = false;
  let userStarted = false;
  let playFailed = false;
  let mediaFailed = false;
  let inView = false;
  let requestedTime = null;
  let loaded = false;
  let scrubbing = false;

  const motionControl = document.createElement('button');
  motionControl.type = 'button';
  motionControl.className = 'home-motion-toggle';
  motionControl.innerHTML = '<span aria-hidden="true">Ⅱ</span><span data-motion-label>Rörelse på</span>';
  page.append(motionControl);

  const motionAllowed = () => !paused && !reduced.matches;
  const time = value => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(Math.floor(value % 60)).padStart(2, '0')}`;

  function updatePlayer() {
    const running = !video.paused && !video.ended;
    const duration = Number.isFinite(video.duration) ? video.duration : 18;
    toggle.querySelector('[data-film-icon]').textContent = running ? 'Ⅱ' : '▶';
    toggle.querySelector('[data-film-label]').textContent = running ? 'Pausa' : 'Spela';
    toggle.setAttribute('aria-label', running ? 'Pausa introduktionen' : 'Spela introduktionen');
    if (!scrubbing) {
      seek.max = duration;
      seek.value = requestedTime ?? video.currentTime;
    }
    seek.setAttribute('aria-valuetext', `${Math.floor(video.currentTime)} av ${Math.round(duration)} sekunder`);
    document.querySelector('[data-film-clock]').textContent = `${time(video.currentTime)} / ${time(duration)}`;
    const active = chapters.reduce((index, chapter, i) => video.currentTime >= Number(chapter.dataset.filmTime) ? i : index, 0);
    chapters.forEach((chapter, i) => chapter.setAttribute('aria-pressed', String(active === i)));
  }

  function loadMedia() {
    if (loaded || mediaFailed) return;
    loaded = true;
    video.preload = 'metadata';
    video.load();
  }

  function reconcile() {
    const canPlay = inView && !document.hidden && !paused && !userPaused && !playFailed && !mediaFailed
      && (userStarted || (motionAllowed() && !saveData));
    if (canPlay) {
      loadMedia();
      if (video.paused) video.play()?.catch(error => {
        if (error.name !== 'AbortError') playFailed = true;
        updatePlayer();
      });
    } else video.pause();
    updatePlayer();
  }

  function syncMotion() {
    const allowed = motionAllowed();
    page.dataset.homeMotion = allowed ? 'on' : 'off';
    motionControl.setAttribute('aria-pressed', String(allowed));
    motionControl.setAttribute('aria-label', reduced.matches ? 'Minskad rörelse enligt din systeminställning' : allowed ? 'Pausa film och illustrationer' : 'Starta film och illustrationer');
    motionControl.querySelector('[data-motion-label]').textContent = allowed ? 'Rörelse på' : 'Stilla läge';
    motionControl.firstElementChild.textContent = allowed ? 'Ⅱ' : '▶';
    motionControl.disabled = reduced.matches;
    if (!allowed) animations.forEach(animation => animation.cancel());
    reconcile();
  }

  motionControl.addEventListener('click', () => {
    paused = !paused;
    userStarted = false;
    syncMotion();
  });
  reduced.addEventListener('change', () => { userStarted = false; syncMotion(); });
  document.addEventListener('visibilitychange', () => {
    page.toggleAttribute('data-home-asleep', document.hidden);
    if (document.hidden) animations.forEach(animation => animation.cancel());
    reconcile();
  });

  toggle.addEventListener('click', () => {
    if (video.paused) {
      userPaused = false;
      userStarted = true;
      playFailed = false;
      paused = false;
      syncMotion();
    } else { userPaused = true; reconcile(); }
  });

  function setTime(value) {
    if (mediaFailed) return;
    requestedTime = value;
    loadMedia();
    video.preload = 'auto';
    applyRequestedTime();
  }
  function applyRequestedTime() {
    if (requestedTime !== null && video.readyState >= 1 && !video.seeking) {
      const target = Math.max(0, Math.min(requestedTime, Number.isFinite(video.duration) ? video.duration : 18));
      if (Math.abs(video.currentTime - target) > .001) video.currentTime = target;
      requestedTime = null;
      updatePlayer();
    }
  }
  function seekFromPointer(event) {
    const bounds = seek.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    seek.value = fraction * Number(seek.max);
    setTime(Number(seek.value));
  }
  seek.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    seek.focus({ preventScroll: true });
    scrubbing = true;
    seek.setPointerCapture(event.pointerId);
    seekFromPointer(event);
  });
  seek.addEventListener('pointermove', event => {
    if (scrubbing && seek.hasPointerCapture(event.pointerId)) seekFromPointer(event);
  });
  seek.addEventListener('pointerup', event => {
    if (!scrubbing || !seek.hasPointerCapture(event.pointerId)) return;
    seekFromPointer(event);
    seek.releasePointerCapture(event.pointerId);
  });
  function finishScrubbing() {
    scrubbing = false;
    updatePlayer();
  }
  seek.addEventListener('lostpointercapture', finishScrubbing);
  seek.addEventListener('pointercancel', finishScrubbing);
  seek.addEventListener('input', () => setTime(Number(seek.value)));
  chapters.forEach(chapter => chapter.addEventListener('click', () => setTime(Number(chapter.dataset.filmTime) + .9)));
  document.querySelector('[data-film-restart]').addEventListener('click', () => {
    setTime(0);
    userStarted = true;
    userPaused = false;
    playFailed = false;
    paused = false;
    syncMotion();
  });
  video.addEventListener('loadedmetadata', () => {
    if (requestedTime !== null) setTime(requestedTime);
    updatePlayer();
  });
  video.addEventListener('seeked', applyRequestedTime);
  ['timeupdate', 'play', 'pause', 'seeked', 'ended'].forEach(event => video.addEventListener(event, updatePlayer));
  video.addEventListener('error', () => {
    mediaFailed = true;
    video.pause();
    controls.hidden = true;
    document.querySelector('.home-film__chapters').hidden = true;
    document.querySelector('[data-film-error]').hidden = false;
  });

  function reveal(element, delay) {
    if (!motionAllowed() || document.hidden || !element.animate) return;
    const animation = element.animate([
      { opacity: .15, transform: 'translateY(22px)' },
      { opacity: 1, transform: 'translateY(0)' }
    ], { duration: revealDuration, delay, easing: revealEasing, fill: 'backwards' });
    animations.add(animation);
    animation.finished.then(() => animations.delete(animation), () => animations.delete(animation));
  }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      inView = entries[0].isIntersecting && entries[0].intersectionRatio >= .15;
      reconcile();
    }, { threshold: [0, .15] }).observe(video);
    const reveals = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      reveal(entry.target, Number(entry.target.dataset.homeDelay || 0));
      reveals.unobserve(entry.target);
    }), { threshold: .08 });
    document.querySelectorAll('.home-film__heading, .home-how__copy, .home-how__steps > li, .hero-value__item, .gift-card-copy, .newsletter-intro').forEach((element, index) => {
      element.dataset.homeDelay = (index % 3) * 65;
      reveals.observe(element);
    });
    const scenes = new IntersectionObserver(entries => entries.forEach(entry => entry.target.classList.toggle('is-sleeping', !entry.isIntersecting)), { threshold: .05 });
    document.querySelectorAll('.home-scene').forEach(scene => scenes.observe(scene));
  } else inView = true;

  video.controls = false;
  controls.hidden = false;
  document.querySelector('.home-film__chapters').hidden = false;
  syncMotion();
})();
