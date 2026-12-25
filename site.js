'use strict';

const menuToggle = document.querySelector('.menu-toggle');
if (menuToggle) {
  const menu = document.querySelector('#site-nav');
  menuToggle.closest('.bar').classList.add('enhanced');
  const closeMenu = () => menuToggle.setAttribute('aria-expanded', 'false');
  menuToggle.addEventListener('click', () => {
    menuToggle.setAttribute('aria-expanded', String(menuToggle.getAttribute('aria-expanded') !== 'true'));
  });
  menu.addEventListener('click', closeMenu);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true') {
      closeMenu();
      menuToggle.focus();
    }
  });
}

const roster = document.querySelector('#roster');
const dialog = document.querySelector('#employee-dialog');
const persona = document.querySelector('#persona-dialog');

function setupDialog(modal) {
  let opener;
  modal.querySelector('.dialog-close').addEventListener('click', () => modal.close());
  let pressedBackdrop = false;
  modal.addEventListener('pointerdown', event => { pressedBackdrop = event.target === modal; });
  modal.addEventListener('click', event => {
    if (pressedBackdrop && event.target === modal) modal.close();
    pressedBackdrop = false;
  });
  modal.addEventListener('close', () => {
    if (!modal.open) opener?.focus({preventScroll: true});
  });
  return button => {
    opener = button;
    modal.showModal();
  };
}

const normalizeQuestion = value => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

function setupChat(panel) {
  const {rows, privateTerms} = JSON.parse(panel.dataset.knowledge);
  const blocked = privateTerms.map(normalizeQuestion);
  const form = panel.querySelector('.chat-form');
  const input = form.elements.question;
  const send = form.querySelector('button');
  const log = panel.querySelector('.chat-log');
  const status = panel.querySelector('.chat-status');
  input.id = panel.closest('dialog').id + '-question';
  status.id = input.id + '-status';
  input.setAttribute('aria-describedby', status.id);

  function append(text, owner, sources = []) {
    const item = document.createElement('article');
    item.className = 'chat-msg ' + owner;
    const message = document.createElement('p');
    message.textContent = text;
    item.append(message);
    if (sources.length) {
      const evidence = document.createElement('p');
      evidence.className = 'chat-sources';
      evidence.textContent = '来源 · ' + [...new Set(sources.map(source => source.locator))].join(' / ');
      item.append(evidence);
    }
    log.hidden = false;
    log.append(item);
    log.scrollTop = log.scrollHeight;
  }

  function localAnswer(query) {
    const matches = rows.map(row => ({
      row,
      score: Math.max(0, ...row.keywords.map(normalizeQuestion).map(word => query.includes(word) ? word.length : 0))
    })).filter(item => item.score).sort((a, b) => b.score - a.score).slice(0, 4).map(item => item.row);
    return matches.length
      ? {reply: matches.map(row => row.title + '：' + row.text).join('\n\n'), sources: matches}
      : {reply: '我不确定。当前公开资料没有足够依据，可通过联系页询问站主。'};
  }

  function clearError() {
    input.removeAttribute('aria-invalid');
    status.textContent = '';
  }

  async function submit(question) {
    if (send.disabled) return;
    const query = normalizeQuestion(question);
    if (!query) {
      input.setAttribute('aria-invalid', 'true');
      status.textContent = '请输入一个问题。';
      input.focus();
      return;
    }
    clearError();
    input.value = '';
    if (blocked.some(term => query.includes(term))) {
      append('这类个人隐私信息不对外回答。如有需要，请通过联系页与站主沟通。', 'guide');
      return;
    }
    append(question, 'me');
    let reply = localAnswer(query);
    const id = panel.dataset.chat;
    if (id && window.previewEmployeeAnswer && reply.sources?.length) {
      send.disabled = true;
      status.textContent = '正在查询公开档案…';
      try {
        reply = await window.previewEmployeeAnswer(id, question);
      } catch {
        status.textContent = '已使用本站公开档案回答。';
      } finally {
        send.disabled = false;
        if (status.textContent === '正在查询公开档案…') status.textContent = '';
        if (panel.closest('dialog')?.open && document.activeElement === document.body) input.focus();
      }
    }
    append(reply.reply, 'guide', reply.sources);
  }

  input.addEventListener('input', () => {
    if (input.hasAttribute('aria-invalid')) clearError();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    submit(input.value.trim());
  });
  panel.querySelectorAll('[data-prompt]').forEach(button => {
    button.addEventListener('click', () => submit(button.dataset.prompt));
  });
}

if (dialog && typeof dialog.showModal === 'function') {
  const open = setupDialog(dialog);
  const target = dialog.querySelector('[data-employee-content]');
  const conversations = new WeakMap();
  roster.addEventListener('click', event => {
    const card = event.target.closest('[data-employee]');
    if (!card || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    if (!conversations.has(card)) {
      const view = card.parentElement.querySelector('template').content.firstElementChild.cloneNode(true);
      conversations.set(card, view);
      target.replaceChildren(view);
      setupChat(view.querySelector('[data-chat]'));
    } else {
      target.replaceChildren(conversations.get(card));
    }
    open(card);
  });
}
if (persona && typeof persona.showModal === 'function') {
  const open = setupDialog(persona);
  const trigger = document.querySelector('[data-open-persona]');
  setupChat(persona.querySelector('[data-chat]'));
  trigger.hidden = false;
  trigger.addEventListener('click', () => open(trigger));
}

for (const form of document.querySelectorAll('form[data-mailto]')) {
  form.hidden = false;
  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const subject = encodeURIComponent(data.get('subject').trim());
    const message = encodeURIComponent(data.get('message').trim());
    const address = encodeURIComponent(form.dataset.mailto).replace('%40', '@');
    location.href = 'mailto:' + address + '?subject=' + subject + '&body=' + message;
  });
}
