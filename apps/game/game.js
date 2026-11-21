(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const panel = $('panel');
  const phone = $('phone');
  const scene = $('scene');
  const goal = $('goal');
  const placeNames = { home: 'Дом', map: 'Карта района', cafe: 'Кафе', pickup: 'Пункт выдачи' };
  const recipient = 'Сотрудница';
  const code = '204';
  const coffeeGoal = { drink: 'Coffee', service: 'For here' };
  const guestOrder = { drink: 'drinkTea', cup: 'paperCup' };
  const parcel = { step: 'welcome', chosen: '', hint: 0 };
  const message = { read: false };
  const map = { directions: false, hint: 0 };
  const state = { location: 'home', cafe: newCafe(), cafeRole: 'customer', shift: null };
  const messageSupport = { hint: 0 };

  const synth = window.speechSynthesis;
  const androidSpeech = window.CornerCafeSpeech;
  let activeSpeech;
  let speechVersion = 0;
  let speechTimer;
  let playingButton;
  let onSpeechFailure;

  function newCafe() {
    return {
      step: null, hint: 0, said: { drink: null, service: null },
      corrected: false, mistakeUsed: false, receipt: null, paper: false,
    };
  }

  function node(tag, className = '', content = '') {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = content;
    return el;
  }

  function button(text, action, className = 'subtle') {
    const el = node('button', className, text);
    el.type = 'button';
    el.addEventListener('click', action);
    return el;
  }

  function announce(text) {
    const scope = phone.open ? phone : panel;
    const status = scope.querySelector('.audio-status');
    if (status) status.textContent = text;
  }

  function finishAudio() {
    clearTimeout(speechTimer);
    if (playingButton) playingButton.setAttribute('aria-pressed', 'false');
    playingButton = undefined;
    activeSpeech = undefined;
    onSpeechFailure = undefined;
  }

  function stopAudio() {
    speechVersion += 1;
    if (androidSpeech) androidSpeech.stop();
    else if (synth) synth.cancel();
    finishAudio();
  }

  function canSpeak() {
    if (androidSpeech) return androidSpeech.isAvailable();
    if (!synth || !window.SpeechSynthesisUtterance) return false;
    const voices = synth.getVoices();
    return voices.length === 0 || voices.some(voice => isEnglish(voice.lang));
  }

  function isEnglish(lang) {
    return /^en(?:[-_]|$)/i.test(lang);
  }

  window.addEventListener('corner-cafe-speech', ({ detail }) => {
    if (detail.token !== speechVersion) return;
    if (detail.status === 'started') clearTimeout(speechTimer);
    if (detail.status === 'finished') finishAudio();
    if (detail.status === 'unavailable' && onSpeechFailure) onSpeechFailure();
  });

  function playLine(id, control, revealOnFailure) {
    stopAudio();
    const current = speechVersion;
    const line = lines[id];
    const fail = () => {
      if (current !== speechVersion) return;
      stopAudio();
      announce('Озвучка недоступна. Английская реплика доступна на экране.');
      const scope = phone.open ? phone : panel;
      const card = scope.querySelector('.phrase');
      if (card) card.dispatchEvent(new Event('speech-unavailable'));
      if (revealOnFailure) revealOnFailure(line.en);
    };
    try {
      if (!canSpeak()) {
        fail();
        return;
      }
      announce('');
      playingButton = control;
      if (control) control.setAttribute('aria-pressed', 'true');
      onSpeechFailure = fail;
      speechTimer = setTimeout(fail, 5000);
      if (androidSpeech) {
        androidSpeech.speak(line.say || line.en, current);
        return;
      }

      const english = synth.getVoices().filter(v => isEnglish(v.lang));
      const preference = line.voice === 'zira' ? /zira|samantha|jenny/i : /david|daniel|guy/i;
      const voice = english.find(v => preference.test(v.name) && v.localService)
        || english.find(v => v.localService) || english[0];
      const utterance = new SpeechSynthesisUtterance(line.say || line.en);
      if (voice) utterance.voice = voice;
      utterance.lang = voice ? voice.lang : 'en-US';
      utterance.rate = .86;
      utterance.onstart = () => {
        if (current === speechVersion) clearTimeout(speechTimer);
      };
      utterance.onend = () => {
        if (current === speechVersion) finishAudio();
      };
      utterance.onerror = fail;
      activeSpeech = utterance;
      synth.speak(activeSpeech);
    } catch {
      fail();
    }
  }

  function audioButton(id, compact = false) {
    const el = button('', () => playLine(id, el), 'audio');
    if (compact) el.setAttribute('aria-label', `Послушать «${lines[id].en}»`);
    el.setAttribute('aria-pressed', 'false');
    const icon = document.createElement('canvas');
    icon.width = icon.height = 48;
    icon.className = 'sound-icon';
    icon.setAttribute('aria-hidden', 'true');
    const pen = icon.getContext('2d');
    pen.fillStyle = pen.strokeStyle = compact ? '#304b69' : '#884327';
    pen.lineWidth = 3.5;
    pen.lineCap = 'round';
    pen.fill(new Path2D('M5 19H12L23 10V38L12 29H5Z'));
    pen.stroke(new Path2D('M29 17Q36 24 29 31M35 11Q47 24 35 37'));
    el.append(icon);
    if (!compact) el.append('Послушать');
    return el;
  }

  function phrase(speaker, id, progress, { inPhone = false, listening = false } = {}) {
    const line = lines[id];
    const card = node('section', 'phrase');
    const head = node('div', 'phrase-head');
    const audio = audioButton(id);
    audio.classList.add('line-audio');
    const portraits = { 'Мия': 'mia', 'Сотрудница': 'clerk', 'Пункт выдачи': 'message', 'Вы': 'player' };
    head.append(District.avatar(portraits[speaker] || 'guest'), node('p', 'speaker', speaker), audio);
    const speech = node(inPhone ? 'p' : 'h2', inPhone ? 'spoken' : '', line.en);
    speech.lang = 'en';
    if (!inPhone) speech.tabIndex = -1;
    const assistance = node('div', 'assistance');
    const translation = node('div', 'translation');
    translation.setAttribute('role', 'status');
    const audioStatus = node('p', 'audio-status');
    audioStatus.setAttribute('role', 'status');
    const hint = button('', () => {
      progress.hint = (progress.hint + 1) % 3;
      updateHint();
    }, 'utility');
    assistance.append(hint);
    if (listening && !progress.revealed && canSpeak()) {
      speech.textContent = 'Послушай реплику клиента';
      speech.lang = 'ru';
      speech.classList.add('listening');
      const reveal = button('Показать текст', () => {
        revealSpeech();
        speech.focus({ preventScroll: true });
      }, 'utility');
      assistance.prepend(reveal);
      card.addEventListener('speech-unavailable', revealSpeech, { once: true });
      function revealSpeech() {
        progress.revealed = true;
        speech.textContent = line.en;
        speech.lang = 'en';
        speech.classList.remove('listening');
        reveal.remove();
      }
    } else if (listening && !canSpeak()) {
      audioStatus.textContent = 'Озвучка недоступна. Прочитай реплику клиента.';
    }
    card.append(head, speech, assistance, translation, audioStatus);

    function updateHint() {
      const level = progress.hint;
      hint.textContent = ['Подсказка', 'Показать перевод', 'Скрыть перевод'][level];
      hint.setAttribute('aria-expanded', String(level > 0));
      translation.textContent = '';
      translation.hidden = !level;
      if (!level) return;
      const key = node('p');
      const english = node('strong', '', line.phrase);
      english.lang = 'en';
      key.append(english, ` — ${line.meaning}`);
      translation.append(key);
      if (level === 2) translation.append(node('p', '', line.ru));
    }
    updateHint();
    return card;
  }

  function choices(options) {
    const list = node('div', 'choices');
    const head = node('div', 'choice-head');
    head.append(District.avatar('player'), node('p', 'speaker', 'Вы'));
    list.append(head);
    options.forEach(([id, action], index) => {
      const row = node('div', 'choice');
      const answer = button('', action, 'answer');
      const key = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[index] || '';
      const label = node('span', 'key', key);
      label.setAttribute('aria-hidden', 'true');
      if (key) {
        answer.dataset.key = `Key${key}`;
        answer.setAttribute('aria-keyshortcuts', key);
      }
      answer.lang = 'en';
      answer.append(label, lines[id].en);
      row.append(answer, audioButton(id, true));
      if (lines[id].ru) {
        const help = node('details', 'answer-help');
        help.append(node('summary', '', 'Подсказка'), node('p', '', lines[id].phrase + ' — ' + lines[id].meaning));
        const full = node('details');
        full.append(node('summary', '', 'Перевод'), node('p', '', lines[id].ru));
        help.append(full);
        row.append(help);
      }
      list.append(row);
    });
    return list;
  }

  function intro(title, copy) {
    const block = node('div', 'intro');
    const heading = node('h2', '', title);
    heading.tabIndex = -1;
    block.append(heading);
    if (copy) block.append(node('p', '', copy));
    return block;
  }

  function setGoal(text = '') {
    goal.textContent = text;
    goal.hidden = !text;
  }

  function focusPanel() {
    const heading = panel.querySelector('h2');
    if (!heading) return;
    heading.focus({ preventScroll: true });
    const bounds = heading.getBoundingClientRect();
    if (bounds.top < (goal.hidden ? 0 : goal.getBoundingClientRect().bottom) || bounds.bottom > innerHeight) {
      heading.scrollIntoView({ block: 'center' });
    }
  }

  function navigate(next) {
    stopAudio();
    if (phone.open) phone.close();
    if (next === 'cafe' && (!state.cafe.step || (state.cafe.step === 'wrongDoor' && parcel.step === 'received'))) {
      state.cafe.step = message.read && parcel.step !== 'received' ? 'wrongDoor' : 'welcome';
      state.cafe.hint = 0;
    }
    state.location = next;
    window.scrollTo(0, 0);
    render();
    focusPanel();
  }

  function render() {
    const { location } = state;
    $('location-name').textContent = placeNames[location];
    $('map-back').hidden = location === 'home' || location === 'map';
    $('map-hotspots').hidden = location !== 'map';
    $('phone-hotspot').hidden = location !== 'home';
    $('phone-hotspot').setAttribute('aria-label', message.read ? 'Открыть телефон' : 'Телефон, непрочитанное сообщение');
    scene.dataset.location = location;
    $('cafe-canvas').hidden = location !== 'cafe';
    $('district-canvas').hidden = location === 'cafe';
    District.show(location, parcel.step === 'ready', !message.read);
    CafeScene.setPaperCup(state.cafe.paper);
    panel.textContent = '';
    setGoal();
    if (location === 'home') renderHome();
    if (location === 'map') renderMap();
    if (location === 'pickup') renderPickup();
    if (location === 'cafe') renderCafe();
  }

  function renderHome() {
    panel.append(intro('Рабочий стол'));
    const label = parcel.step === 'received' ? 'Телефон · Посылка получена' : 'Открыть телефон';
    panel.append(button(label, openPhone, message.read ? 'subtle' : 'primary'));
    if (message.read) panel.append(button('Открыть карту', () => navigate('map')));
  }

  function renderMap() {
    panel.append(intro('Куда пойдём?', 'Коснись здания на карте, чтобы войти.'));
    const status = node('div', 'route-status');
    status.append(node('p', '', `Посылка · ${parcel.step === 'received' ? 'Получена' : 'Готова к выдаче'}`));
    status.append(node('p', '', `Кофе · ${state.cafe.step === 'served' ? 'Заказ оформлен' : 'Можно заказать'}`));
    if (state.cafe.step === 'served') {
      const shift = state.shift;
      const statusText = !shift ? 'Можно помочь' : shift.step === 'finished' ? 'Заказ собран' : 'Заказ в работе';
      status.append(node('p', '', `За стойкой · ${statusText}`));
    }
    panel.append(status);
    if (parcel.step === 'received') return;
    if (map.directions) panel.append(phrase('Прохожий', 'directions', map));
    const toggle = button(map.directions ? 'Закрыть подсказку о дороге' : 'Спросить дорогу', () => {
      map.directions = !map.directions;
      stopAudio();
      render();
      if (map.directions) panel.querySelector('.phrase h2').focus();
      else panel.querySelector('.subtle').focus();
    });
    panel.append(toggle);
  }

  function openPhone() {
    message.read = true;
    $('phone-hotspot').setAttribute('aria-label', 'Открыть телефон');
    District.show(state.location, parcel.step === 'ready', false);
    stopAudio();
    phone.textContent = '';
    const head = node('div', 'phone-head');
    const title = node('h2', '', 'Сообщение');
    title.id = 'phone-title';
    const close = button('Закрыть', () => phone.close(), 'nav-button');
    close.autofocus = true;
    head.append(title, close);
    phone.append(head, phrase('Пункт выдачи', 'message', messageSupport, { inPhone: true }));

    if (parcel.step === 'received') phone.append(node('p', 'phone-status', '✓ Получено'));
    if (state.location === 'home') {
      phone.append(button('Открыть карту', () => navigate('map'), 'primary'));
    }
    if (state.location === 'pickup' && ['code', 'confirm', 'retry'].includes(parcel.step)) {
      phone.append(button('Показать экран сотруднице', () => {
        phone.close('show');
        setParcelStep('ready');
      }, 'primary'));
    }
    phone.showModal();
  }

  function setParcelStep(step) {
    stopAudio();
    parcel.step = step;
    parcel.hint = 0;
    if (step === 'ready') District.startDelivery();
    render();
    focusPanel();
  }

  function pickCode(selected) {
    parcel.chosen = selected;
    setParcelStep('confirm');
  }

  function restartParcel() {
    if (parcel.step === 'received') return;
    parcel.chosen = '';
    setParcelStep('welcome');
  }

  function renderPickup() {
    let id;
    let task;
    let options;
    setGoal(parcel.step === 'received' ? 'Посылка получена' : 'Забери посылку');
    switch (parcel.step) {
      case 'welcome':
        id = 'help';
        task = 'Объясни, зачем ты пришёл.';
        options = [['collect', () => setParcelStep('code')]];
        break;
      case 'code':
        id = 'askCode';
        task = 'Назови код получения или покажи сообщение.';
        options = [['code204', () => pickCode('204')], ['code214', () => pickCode('214')], ['code240', () => pickCode('240')]];
        break;
      case 'confirm':
        id = `repeat${parcel.chosen}`;
        task = 'Сверь услышанный код с сообщением.';
        options = [
          ['right', () => setParcelStep(parcel.chosen === code ? 'ready' : 'retry')],
          ['correctCode', () => pickCode(code)],
          ['repeatPlease', () => playLine(id, panel.querySelector('.line-audio'))],
        ];
        break;
      case 'retry':
        id = 'checkMessage';
        task = 'Этот код не подошёл. Проверь сообщение, затем попробуй снова.';
        options = [['check', () => setParcelStep('code')]];
        break;
      case 'ready':
        id = 'parcelHandOff';
        task = 'Сотрудница поставила твою посылку на стойку.';
        break;
      case 'received':
        id = 'thanks';
        task = 'На телефоне отмечено, что посылка получена.';
        break;
    }

    panel.append(phrase(parcel.step === 'received' ? 'Вы' : recipient, id, parcel), node('p', 'task', task));
    if (options) panel.append(choices(options));
    if (parcel.step === 'ready') panel.append(button('Забрать', () => {
      if (parcel.step === 'ready') setParcelStep('received');
    }, 'primary'));
    if (parcel.step === 'received') panel.append(button('Вернуться на карту', () => navigate('map'), 'primary'));
    footer([
      ['Открыть сообщение', openPhone, 'subtle'],
      ...(['welcome', 'received'].includes(parcel.step) ? [] : [['Начать визит заново', restartParcel, 'utility']]),
    ]);
  }

  function setCafeStep(step) {
    stopAudio();
    state.cafe.step = step;
    state.cafe.hint = 0;
    render();
    focusPanel();
  }

  function restartCafe() {
    state.cafe = newCafe();
    setCafeStep('welcome');
  }

  function openReceipt(correcting = false) {
    const cafe = state.cafe;
    cafe.said.service = coffeeGoal.service;
    if (correcting) cafe.corrected = true;
    const slip = !cafe.corrected && !cafe.mistakeUsed;
    if (slip) cafe.mistakeUsed = true;
    cafe.receipt = { ...cafe.said, service: slip ? 'To go' : cafe.said.service };
    setCafeStep('receipt');
  }

  function repairReceipt() {
    const cafe = state.cafe;
    cafe.said.service = coffeeGoal.service;
    cafe.corrected = true;
    cafe.receipt.service = cafe.said.service;
    cafe.paper = false;
    setCafeStep('corrected');
  }

  function confirmReceipt() {
    const cafe = state.cafe;
    if (cafe.receipt.drink === coffeeGoal.drink && cafe.receipt.service === coffeeGoal.service) {
      setCafeStep('served');
    } else {
      cafe.paper = true;
      setCafeStep('receiptToGo');
    }
  }

  function orderCard(title, rows) {
    const card = node('section', 'receipt');
    card.append(node('h3', '', title));
    const fields = node('dl');
    rows.forEach(([label, value]) => {
      const row = node('div');
      const answer = node('dd', '', value);
      answer.lang = 'en';
      row.append(node('dt', '', label), answer);
      fields.append(row);
    });
    card.append(fields);
    return card;
  }

  function receiptCard(completed) {
    const { receipt } = state.cafe;
    return orderCard(completed ? 'Заказ оформлен' : 'Чек', [
      ['Напиток', receipt.drink], ['Подача', receipt.service],
    ]);
  }

  function renderCafe() {
    if (state.cafeRole === 'staff') {
      renderShift();
      return;
    }
    const cafe = state.cafe;
    let id;
    let task;
    let options;
    if (cafe.step === 'wrongDoor') {
      panel.append(phrase('Мия', 'nextDoor', cafe));
      footer([
        ['Вернуться на карту', () => navigate('map'), 'subtle'],
        ['Заказать кофе', () => setCafeStep('welcome'), 'primary'],
      ]);
      return;
    }
    setGoal('Цель · Выпить кофе здесь');

    const authored = firstOrder.find(item => item.id === cafe.step);
    if (authored) {
      id = authored.line;
      task = authored.task;
      options = authored.answers.map(answer => [answer.line, () => {
        switch (answer.effect) {
          case 'correctCoffee': cafe.corrected = true;
          // Both coffee choices record the drink.
          case 'coffee': cafe.said.drink = coffeeGoal.drink; break;
          case 'tea': cafe.said.drink = 'Tea'; break;
          case 'toGo': cafe.said.service = 'To go'; break;
          case 'receipt': return openReceipt();
          case 'correctReceipt': return openReceipt(true);
        }
        setCafeStep(answer.to);
      }]);
    } else switch (cafe.step) {
      case 'receipt':
        id = 'receipt';
        task = 'Сверь чек с целью визита.';
        options = [['right', confirmReceipt]];
        if (cafe.receipt.service !== coffeeGoal.service) options.push(['clarifyHere', repairReceipt]);
        break;
      case 'receiptToGo':
        id = 'confirmToGo';
        task = 'На стойке появился бумажный стакан. Уточни, где будешь пить кофе.';
        options = [['clarifyHere', repairReceipt]];
        break;
      case 'corrected':
        id = 'correctedReceipt';
        task = 'Сверь исправленный чек.';
        options = [['right', confirmReceipt]];
        break;
      case 'served':
        id = 'served';
        break;
    }

    panel.append(phrase(authored?.speaker || 'Мия', id, cafe));
    if (task) panel.append(node('p', 'task', task));
    if (['receipt', 'receiptToGo', 'corrected', 'served'].includes(cafe.step)) {
      panel.append(receiptCard(cafe.step === 'served'));
    }
    if (options) panel.append(choices(options));
    if (cafe.step === 'served') {
      const shift = state.shift;
      const label = !shift ? 'Помочь за стойкой' : shift.step === 'finished' ? 'Снова помочь за стойкой' : 'Продолжить за стойкой';
      panel.append(button(label, enterShift, 'primary'), button('Вернуться на карту', () => navigate('map')));
    }
    if (cafe.step !== 'welcome') footer([['Начать визит заново', restartCafe, 'utility']]);
  }

  function enterShift() {
    stopAudio();
    if (!state.shift || state.shift.step === 'finished') {
      state.shift = { step: 'order', hint: 0, revealed: false, drink: '', cup: '' };
    }
    state.cafeRole = 'staff';
    render();
    focusPanel();
  }

  function setShiftStep(step) {
    stopAudio();
    Object.assign(state.shift, { step, hint: 0, revealed: false });
    render();
    focusPanel();
  }

  function returnToCoffee() {
    stopAudio();
    state.cafeRole = 'customer';
    render();
    focusPanel();
  }

  function renderShift() {
    const shift = state.shift;
    const finished = shift.step === 'finished';
    setGoal(finished ? 'За стойкой · Заказ клиента собран' : 'За стойкой · Прими и собери заказ');
    const line = {
      order: 'guestTea', clarify: 'guestJustTea', assemble: 'guestToGo', finished: 'thanks',
    }[shift.step];
    panel.append(phrase('Клиент', line, shift, { listening: !finished }));

    if (shift.step === 'order' || shift.step === 'clarify') {
      const responses = [['askService', () => setShiftStep('assemble')]];
      if (shift.step === 'order') responses.unshift(['askFood', () => setShiftStep('clarify')]);
      panel.append(node('p', 'task', 'Уточни, как подать напиток.'), choices(responses));
    } else if (shift.step === 'assemble') {
      panel.append(node('p', 'task', 'Выбери напиток и посуду.'), assemblyForm(shift));
    } else {
      panel.append(orderCard('Заказ клиента собран', [
        ['Напиток', lines[guestOrder.drink].en],
        ['Посуда', lines[guestOrder.cup].en],
      ]), button('Вернуться на карту', () => navigate('map'), 'primary'));
    }
    footer([['К своему заказу', returnToCoffee, 'utility']]);
  }

  function assemblyForm(shift) {
    const form = node('form', 'order-form');
    const feedback = node('p', 'order-feedback');
    feedback.setAttribute('role', 'status');
    const reviewText = node('p', 'order-review');
    reviewText.lang = 'en';
    reviewText.setAttribute('role', 'status');
    const review = button('Повторить весь заказ', () => {
      playLine('guestWholeOrder', review, text => { reviewText.textContent = text; });
    }, 'utility');
    const submit = node('button', 'primary', 'Проверить заказ');
    submit.type = 'submit';
    const drink = orderField('Напиток', 'drink', ['drinkCoffee', 'drinkTea']);
    const cup = orderField('Посуда', 'cup', ['ceramicCup', 'paperCup']);
    form.append(drink, cup, feedback, submit, review, reviewText);
    updateSubmit();
    form.addEventListener('change', ({ target }) => {
      if (target.type !== 'radio') return;
      shift[target.name] = target.value;
      target.closest('fieldset').removeAttribute('aria-invalid');
      feedback.textContent = '';
      updateSubmit();
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (submit.disabled) return;
      const wrongDrink = shift.drink !== guestOrder.drink;
      const wrongCup = shift.cup !== guestOrder.cup;
      if (!wrongDrink && !wrongCup) {
        setShiftStep('finished');
        return;
      }
      drink.setAttribute('aria-invalid', String(wrongDrink));
      cup.setAttribute('aria-invalid', String(wrongCup));
      const fields = wrongDrink && wrongCup ? 'напиток и посуду' : wrongDrink ? 'напиток' : 'посуду';
      feedback.textContent = `Переслушай заказ и проверь ${fields}.`;
    });

    function orderField(title, name, ids) {
      const group = node('fieldset', 'order-field');
      group.append(node('legend', '', title));
      const options = node('div', 'order-options');
      for (const id of ids) {
        const choice = node('div', 'choice');
        const label = node('label', 'order-option');
        label.lang = 'en';
        const input = node('input');
        input.type = 'radio';
        input.name = name;
        input.value = id;
        input.checked = shift[name] === id;
        label.append(input, lines[id].en);
        choice.append(label, audioButton(id, true));
        options.append(choice);
      }
      group.append(options);
      return group;
    }

    function updateSubmit() {
      submit.disabled = !shift.drink || !shift.cup;
    }
    return form;
  }

  function footer(actions) {
    const row = node('div', 'footer-actions');
    for (const [label, action, style] of actions) row.append(button(label, action, style));
    panel.append(row);
  }

  phone.addEventListener('close', () => {
    stopAudio();
    if (state.location !== 'home' || phone.open) return;
    const focusedArt = document.activeElement === $('phone-hotspot');
    render();
    if (!focusedArt) panel.querySelector('button').focus({ preventScroll: true });
  });
  $('phone-hotspot').addEventListener('click', openPhone);
  $('map-back').addEventListener('click', () => navigate('map'));
  for (const hotspot of $('map-hotspots').querySelectorAll('button')) {
    const label = node('span', '', hotspot.textContent);
    hotspot.textContent = '';
    hotspot.append(label);
    const location = hotspot.dataset.destination;
    const keyboardFocus = () => CSS.supports('selector(:focus-visible)')
      ? hotspot.matches(':focus-visible') : document.activeElement === hotspot;
    hotspot.addEventListener('click', () => navigate(location));
    hotspot.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'touch') District.highlight(location);
    });
    hotspot.addEventListener('pointerleave', () => District.highlight(keyboardFocus() ? location : null));
    hotspot.addEventListener('focus', () => {
      if (keyboardFocus()) District.highlight(location);
    });
    hotspot.addEventListener('blur', () => District.highlight(null));
  }
  document.addEventListener('keydown', event => {
    if (phone.open || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
    const answer = [...panel.querySelectorAll('[data-key]')].find(option => option.dataset.key === event.code);
    if (answer) {
      event.preventDefault();
      answer.click();
    }
  });

  window.CornerCafe = {
    back() {
      if (phone.open) {
        phone.close();
        return true;
      }
      if (state.location === 'home') return false;
      navigate(state.location === 'map' ? 'home' : 'map');
      return true;
    },
    pause: stopAudio,
  };

  const preview = new URLSearchParams(location.search).get('step');
  if (firstOrder.some(item => item.id === preview)) {
    state.location = 'cafe';
    state.cafe.step = preview;
    state.cafe.said.drink = coffeeGoal.drink;
  }
  render();
})();
