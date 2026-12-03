(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const money = value => new Intl.NumberFormat('sv-SE', { style: 'currency', currency: 'SEK', maximumFractionDigits: 0 }).format(value);
  const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const names = { studier: 'Studier', arbete: 'Arbete', vardag: 'Vardag', resa: 'På resan', skapande: 'Skapande', spel: 'Gaming' };
  const products = window.DealettLaptopDemoCatalogue || [];
  let selected = [], focusProduct = null;
  let answers = { use: null, budget: null, priority: null };
  let stage = 'use';
  const specs = product => [
    ['Exempelpris inkl. moms', money(product.price)], ['Processor', product.cpu], ['Arbetsminne', `${product.ram} GB RAM`], ['Lagring', `${product.storage} GB SSD`], ['Skärm', product.screen], ['Grafik', product.gpu], ['Vikt', `${product.weight.toLocaleString('sv-SE')} kg`], ['Operativsystem', product.os], ['Passar för', product.tags.map(tag => names[tag]).join(', ')], ['Att tänka på', product.limitation],
  ];
  function updateSelection() {
    $('lp-compare-bar').hidden = !selected.length;
    $('lp-selection-count').textContent = `${selected.length} av 2 datorer valda`;
    $('lp-show-compare').disabled = selected.length !== 2;
    document.querySelectorAll('[data-compare]').forEach(input => { input.checked = selected.includes(input.dataset.compare); });
  }
  function render() {
    const search = $('lp-search').value.trim().toLocaleLowerCase('sv-SE');
    const use = $('lp-use').value, price = Number($('lp-price').value) || Infinity;
    const matches = products.filter(p => (!use || p.tags.includes(use)) && p.price <= price && [p.name, p.cpu, p.description, p.screen, `${p.ram} GB RAM`, `${p.storage} GB SSD`].join(' ').toLocaleLowerCase('sv-SE').includes(search));
    matches.sort((a, b) => $('lp-sort').value === 'weight' ? a.weight - b.weight : $('lp-sort').value === 'price-desc' ? b.price - a.price : a.price - b.price);
    $('lp-count').textContent = `${matches.length} demokonfigurationer`;
    $('lp-products').innerHTML = matches.length ? matches.map(p => `<article class="lp-card"><div class="lp-card-top"><span class="lp-tag">${escape(names[p.tags[0]])}</span><span>Demomodell</span></div><img src="${escape(new URL(p.image.replace(/^\//, ''), window.location.href).href)}" alt="Illustration av laptop, inte ett produktfoto av ${escape(p.name)}" width="640" height="420" loading="lazy"><h3>${escape(p.name)}</h3><div class="lp-card-specs"><span>${p.ram} GB RAM</span><span>${p.storage} GB SSD</span><span>${escape(p.screen.split(' · ')[0])}</span></div><p>${escape(p.description)}</p><div class="lp-price">${money(p.price)}<small>Exempelpris inkl. moms · ej till försäljning</small></div><div class="lp-card-actions"><button class="lp-button lp-secondary" type="button" data-detail="${p.id}">Visa detaljer</button><button class="lp-button" type="button" data-explain="${p.id}">Fråga guiden</button></div><label class="lp-check"><input type="checkbox" data-compare="${p.id}" ${selected.includes(p.id) ? 'checked' : ''}>Jämför ${escape(p.name)}</label></article>`).join('') : '<div class="lp-empty"><h3>Inga datorer matchar filtret.</h3><p>Prova ett annat sökord eller en högre prisgräns.</p><button class="lp-button lp-secondary" type="button" id="lp-reset-filters">Rensa filter</button></div>';
    updateSelection();
  }
  function comparison(ids, scroll = true) {
    const items = ids.map(id => products.find(p => p.id === id)).filter(Boolean);
    if (!items.length) { $('lp-comparison').hidden = true; return; }
    $('lp-comparison').hidden = false;
    $('compare-title').textContent = items.length === 2 ? 'Dina två alternativ.' : 'Ditt alternativ.';
    $('lp-compare-content').innerHTML = `<div class="lp-table-wrap"><table><caption class="visually-hidden">Jämförelse av valda demodatorer</caption><thead><tr><th scope="col">Egenskap</th>${items.map(p => `<th scope="col">${escape(p.name)}</th>`).join('')}</tr></thead><tbody>${specs(items[0]).map(([label], index) => `<tr><th scope="row">${escape(label)}</th>${items.map(p => `<td>${escape(specs(p)[index][1])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    if (scroll) $('lp-comparison').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function message(text, label, user = false) {
    const entry = document.createElement('p');
    entry.className = `lp-message${user ? ' lp-message-user' : ''}`;
    const title = document.createElement('span'); title.className = 'lp-message-label'; title.textContent = label;
    entry.append(title, document.createTextNode(text)); $('lp-conversation').append(entry);
    $('lp-conversation').scrollTop = $('lp-conversation').scrollHeight;
  }
  const questions = {
    use: { title: 'Hej! Vad ska du främst använda din laptop till?', options: [['Studier', 'studier'], ['Jobb', 'arbete'], ['Gaming', 'spel'], ['Foto & video', 'skapande'], ['Vardag', 'vardag']] },
    budget: { title: 'Vad får din laptop kosta som mest?', options: [['8 000 kr', 8000], ['12 000 kr', 12000], ['18 000 kr', 18000], ['Ingen maxbudget', Infinity]] },
    priority: { title: 'Vad är viktigast för dig?', options: [['Lätt att bära', 'weight'], ['Stor skärm', 'screen'], ['Mer prestanda', 'power'], ['Lägsta pris', 'price']] },
  };
  function choices(options) {
    $('lp-choices').replaceChildren();
    for (const [label, value] of options) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
      button.addEventListener('click', () => answer(label, value)); $('lp-choices').append(button);
    }
  }
  function nextQuestion() {
    stage = !answers.use ? 'use' : answers.budget === null ? 'budget' : !answers.priority ? 'priority' : 'done';
    if (stage === 'done') return recommend();
    const question = questions[stage];
    $('lp-step').textContent = `Fråga ${['use', 'budget', 'priority'].indexOf(stage) + 1} av 3`;
    message(question.title, 'Laptopguiden'); choices(question.options);
  }
  function recommend() {
    const eligible = products.filter(p => p.price <= answers.budget);
    const score = p => (p.tags.includes(answers.use) ? 100 : 0)
      + (answers.priority === 'weight' ? (3 - p.weight) * 12 : answers.priority === 'screen' ? parseFloat(p.screen.replace(',', '.')) * 3 : answers.priority === 'power' ? p.ram + (p.gpu === 'Separat grafik' ? 20 : 0) : -p.price / 300);
    const matches = eligible.sort((a, b) => score(b) - score(a) || a.price - b.price).slice(0, 2);
    selected = matches.map(p => p.id); updateSelection(); comparison(selected, false);
    $('lp-step').textContent = 'Din matchning'; $('lp-choices').replaceChildren();
    $('lp-matches').hidden = !matches.length;
    if (!matches.length) {
      message('Ingen demodator ryms inom budgeten. Vill du prova en högre gräns?', 'Laptopguiden');
      answers.budget = null; stage = 'budget'; choices(questions.budget.options); return;
    }
    const priorityText = { weight: 'låg vikt', screen: 'stor skärm', power: 'prestanda', price: 'lågt pris' }[answers.priority];
    const difference = matches.length === 2 ? ` ${matches[0].name} väger ${matches[0].weight.toLocaleString('sv-SE')} kg och har ${matches[0].ram} GB RAM; ${matches[1].name} väger ${matches[1].weight.toLocaleString('sv-SE')} kg och har ${matches[1].ram} GB RAM. Prisskillnaden är ${money(Math.abs(matches[0].price - matches[1].price))}.` : ' Bara en demodator ryms inom budgeten.';
    message(`Jag har vägt in ${names[answers.use].toLowerCase()} och ${priorityText}.${difference}${matches.some(p => !p.tags.includes(answers.use)) ? ' Alla alternativen passar inte ditt användningsområde lika bra – kontrollera begränsningarna nedan.' : ''}`, 'Laptopguiden');
    $('lp-matches').innerHTML = matches.map((p, index) => `<article class="lp-match"><span>${index === 0 ? 'Närmaste matchningen' : 'Alternativet'}</span><strong>${escape(p.name)}</strong><b>${money(p.price)}</b><p>${escape(p.description)}</p><p class="lp-match-limit">${escape(p.limitation)}</p><button class="lp-text-button" type="button" data-explain="${p.id}">Fråga om ${escape(p.name)}</button></article>`).join('');
    $('lp-advice-status').textContent = 'Demomatchning utifrån dina svar. Jämförelsen finns direkt nedanför.';
    $('lp-question').placeholder = 'Fråga om RAM, lagring, vikt eller pris…';
  }
  function explain(id, question = '') {
    const p = products.find(item => item.id === id); if (!p) return;
    focusProduct = id; $('lp-detail').close(); $('radgivare').scrollIntoView({ behavior: 'smooth' });
    let reply = `${p.name}: ${p.description} ${p.limitation}`;
    if (/ram|minne/i.test(question)) reply = `${p.name} har ${p.ram} GB RAM. Arbetsminnet håller program och flikar igång. Mer RAM ger mer utrymme för flera uppgifter samtidigt.`;
    else if (/ssd|lagr|utrymme/i.test(question)) reply = `${p.name} har ${p.storage} GB SSD. Där sparas dina program och filer. Stora spel och videoprojekt behöver mer utrymme.`;
    else if (/vikt|lätt|bär/i.test(question)) reply = `${p.name} väger ${p.weight.toLocaleString('sv-SE')} kg. En lägre vikt gör datorn enklare att ta med.`;
    else if (/pris|kost/i.test(question)) reply = `${p.name} har exempelpriset ${money(p.price)} inklusive moms. Den går inte att köpa i demon.`;
    else if (/batter|garanti|leverans/i.test(question)) reply = 'Demon har inga bekräftade uppgifter om batteritid, garanti eller leverans.';
    message(reply, 'Laptopguiden · demo');
    $('lp-advice-status').textContent = `Frågor gäller nu ${p.name}. Börja om för en ny matchning.`;
  }
  function answer(text, value) {
    const trimmed = text.trim(); if (!trimmed) return;
    message(trimmed, 'Du', true); $('lp-question').value = '';
    if (value !== undefined) { focusProduct = null; answers[stage] = value; return nextQuestion(); }
    if (focusProduct) return explain(focusProduct, trimmed);
    if (stage === 'done') {
      const product = selected.map(id => products.find(p => p.id === id)).find(p => trimmed.toLowerCase().includes(p.name.toLowerCase()));
      if (product || selected.length) return explain(product?.id || selected[0], trimmed);
    }
    const use = [['studier', /stud|plugg|skol/i], ['arbete', /jobb|arbet|excel|office|kod/i], ['spel', /spel|gaming/i], ['skapande', /foto|video|rediger|design/i], ['vardag', /vardag|surf|web|mail/i]].find(([, pattern]) => pattern.test(trimmed));
    if (use) answers.use = use[0];
    const budget = trimmed.match(/(?:max|under|budget|högst)?\s*(\d[\d ]*(?:[.,]\d+)?)\s*(kr|tusen|k\b)?/i);
    if (budget && (stage === 'budget' || /max|under|budget|högst|kr|tusen|\d+k\b/i.test(trimmed))) answers.budget = Number(budget[1].replace(/ /g, '').replace(',', '.')) * (/^(k|tusen)$/i.test(budget[2] || '') ? 1000 : 1);
    if (/ingen max|obegräns|spelar ingen roll/i.test(trimmed)) answers.budget = Infinity;
    const priority = [['weight', /lätt|bära|vikt|resa/i], ['screen', /stor skärm|stor arbetsyta/i], ['power', /prestanda|kraft|snabb/i], ['price', /billig|lägsta pris/i]].find(([, pattern]) => pattern.test(trimmed));
    if (priority) answers.priority = priority[0];
    nextQuestion();
  }
  function reset() {
    answers = { use: null, budget: null, priority: null }; focusProduct = null; selected = [];
    $('lp-conversation').replaceChildren(); $('lp-matches').replaceChildren(); $('lp-matches').hidden = true;
    $('lp-question').value = ''; $('lp-question').placeholder = 'Eller skriv ditt svar…';
    $('lp-advice-status').textContent = 'Allt sker här i webbläsaren.';
    comparison([]); updateSelection(); nextQuestion();
  }
  $('lp-advisor-form').addEventListener('submit', event => { event.preventDefault(); answer($('lp-question').value); });
  $('lp-reset').addEventListener('click', reset);
  $('lp-matches').addEventListener('click', event => { const button = event.target.closest('[data-explain]'); if (button) explain(button.dataset.explain); });
  ['lp-search', 'lp-use', 'lp-price', 'lp-sort'].forEach(id => $(id).addEventListener(id === 'lp-search' ? 'input' : 'change', render));
  $('lp-products').addEventListener('click', event => {
    const detail = event.target.closest('[data-detail]'), explainButton = event.target.closest('[data-explain]');
    if (explainButton) explain(explainButton.dataset.explain);
    if (event.target.closest('#lp-reset-filters')) { ['lp-search', 'lp-use', 'lp-price'].forEach(id => { $(id).value = ''; }); render(); }
    if (detail) {
      const p = products.find(item => item.id === detail.dataset.detail);
      $('lp-detail-content').innerHTML = `<img src="${escape(new URL(p.image.replace(/^\//, ''), window.location.href).href)}" alt="Laptopillustration"><p>Demokonfiguration</p><h2 id="lp-detail-title">${escape(p.name)}</h2><p>${escape(p.description)}</p><dl>${specs(p).map(([label, value]) => `<dt>${escape(label)}</dt><dd>${escape(value)}</dd>`).join('')}</dl><p>Den här demomodellen går inte att beställa. Pris, lager, leverans och köpvillkor bekräftas när riktiga produkter finns.</p><button class="lp-button" type="button" data-explain="${p.id}">Fråga om den här datorn</button><button class="lp-button lp-secondary" type="button" disabled>Köp öppnar senare</button>`;
      $('lp-detail').showModal();
    }
  });
  $('lp-products').addEventListener('change', event => {
    const input = event.target.closest('[data-compare]'); if (!input) return;
    if (input.checked && selected.length >= 2) { input.checked = false; $('lp-selection-status').textContent = 'Du kan jämföra två datorer. Avmarkera en för att välja en annan.'; return; }
    selected = input.checked ? [...selected, input.dataset.compare] : selected.filter(id => id !== input.dataset.compare);
    $('lp-selection-status').textContent = ''; updateSelection();
    if (!$('lp-comparison').hidden) comparison(selected, false);
  });
  $('lp-show-compare').addEventListener('click', () => comparison(selected));
  $('lp-clear-compare').addEventListener('click', () => { selected = []; comparison([]); updateSelection(); });
  $('lp-detail').querySelector('.lp-dialog-close').addEventListener('click', () => $('lp-detail').close());
  $('lp-detail-content').addEventListener('click', event => { const button = event.target.closest('[data-explain]'); if (button) explain(button.dataset.explain); });
  render();
  reset();
})();
