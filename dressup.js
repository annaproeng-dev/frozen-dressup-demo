/*! Frozen dress-up board — offline, no dependencies.
 *  Usage:  FrozenDressUp.mount(element, { onChange: fn, character: 'anna', base: 'path/to/frozen-dressup/' })
 *  Needs data.js (window.FROZEN_DRESSUP_DATA) loaded first and dressup.css on the page.
 */
(function (global) {
  'use strict';
  var SCRIPT_BASE = (function () {
    var s = document.currentScript;
    return s && s.src ? s.src.replace(/[^\/]*$/, '') : '';
  })();

  var SLOT_LABEL = { dress: 'Dresses', shoes: 'Shoes', crown: 'Tiara', top: 'Tops', pants: 'Trousers & shorts', hat: 'Hats' };
  var SLOT_NONE = { dress: 'No dress', shoes: 'No shoes', crown: 'No tiara', top: 'No top', pants: 'No trousers or shorts', hat: 'No hat' };
  var SLOT_ORDER = ['dress', 'top', 'pants', 'shoes', 'hat', 'crown'];

  function el(tag, cls, attrs) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }

  function mount(host, opts) {
    opts = opts || {};
    var data = opts.data || global.FROZEN_DRESSUP_DATA;
    if (!data) throw new Error('FROZEN_DRESSUP_DATA is missing: load data.js before dressup.js');
    var base = opts.base != null ? opts.base : SCRIPT_BASE;
    if (base && base.charAt(base.length - 1) !== '/') base += '/';
    var chars = data.characters;
    var byId = {};
    chars.forEach(function (c) {
      byId[c.id] = c;
      c.itemById = {};
      c.items.forEach(function (i) { c.itemById[i.id] = i; });
      c.slots = SLOT_ORDER.filter(function (s) { return c.items.some(function (i) { return i.slot === s; }); });
    });

    var lockedIds = opts.locked || chars.filter(function (c) { return c.locked; }).map(function (c) { return c.id; });
    function isLocked(id) { return lockedIds.indexOf(id) !== -1; }
    var firstOpen = chars.filter(function (c) { return !isLocked(c.id); })[0] || chars[0];
    var buyUrl = opts.buyUrl || data.buyUrl || '';
    var state = { current: (opts.character && byId[opts.character] && !isLocked(opts.character)) ? opts.character : firstOpen.id, tab: {}, worn: {} };
    chars.forEach(function (c) { state.worn[c.id] = {}; state.tab[c.id] = c.slots[0]; });

    /* ---------- skeleton ---------- */
    host.innerHTML = '';
    var root = el('div', 'fd-root'); root.setAttribute('role', 'application'); root.setAttribute('aria-label', 'Dress-up board');
    var snow = el('div', 'fd-snow');
    var charsCol = el('div', 'fd-chars'); charsCol.setAttribute('role', 'group'); charsCol.setAttribute('aria-label', 'Character');
    var stageWrap = el('div', 'fd-stagewrap');
    var stageBox = el('div', 'fd-stagebox');
    var nameEl = el('div', 'fd-name');
    var stage = el('div', 'fd-stage');
    stageBox.appendChild(stage); stageBox.appendChild(nameEl);
    var actions = el('div', 'fd-actions');
    var resetBtn = el('button', 'fd-reset', { type: 'button' });
    resetBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg><span>Reset outfit</span>';
    actions.appendChild(resetBtn);
    stageWrap.appendChild(stageBox); stageWrap.appendChild(actions);
    var ward = el('div', 'fd-ward');
    var tabs = el('div', 'fd-tabs'); tabs.setAttribute('role', 'tablist');
    var grid = el('div', 'fd-grid');
    var hint = el('div', 'fd-hint'); hint.textContent = 'Tap a piece of clothing or drag it onto the character. To take it off, tap it again or drag it away.';
    ward.appendChild(tabs); ward.appendChild(grid); ward.appendChild(hint);
    root.appendChild(snow); root.appendChild(charsCol); root.appendChild(stageWrap); root.appendChild(ward);
    host.appendChild(root);

    function url(p) { return /^(?:[a-z]+:|\/)/i.test(p) ? p : base + p; }

    /* ---------- characters ---------- */
    var charBtns = {};
    chars.forEach(function (c) {
      var b = el('button', 'fd-char', { type: 'button', 'aria-pressed': 'false', 'data-char': c.id });
      var im = el('img', '', { alt: '', src: url(c.portrait), draggable: 'false' });
      var sp = el('span'); sp.textContent = c.name;
      b.appendChild(im); b.appendChild(sp);
      if (isLocked(c.id)) {
        b.classList.add('fd-locked');
        b.setAttribute('aria-label', c.name + ' — full version');
        var lk = el('span', 'fd-lock'); lk.setAttribute('aria-hidden', 'true');
        lk.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3H9z"/></svg>';
        b.appendChild(lk);
      }
      b.addEventListener('click', function () { selectCharacter(c.id); });
      charsCol.appendChild(b); charBtns[c.id] = b;
    });

    /* ---------- stage rendering ---------- */
    var layerNodes = {};   // itemId -> [img]
    var extraNodes = [];

    function pct(v, total) { return (v / total * 100).toFixed(3) + '%'; }
    function place(img, L, S) {
      img.style.left = pct(L.x, S.w); img.style.top = pct(L.y, S.h);
      img.style.width = pct(L.w, S.w); img.style.height = pct(L.h, S.h);
    }
    function buildStage() {
      var c = byId[state.current], S = c.stage;
      stage.innerHTML = ''; layerNodes = {};
      stage.setAttribute('data-char', c.id);
      var b = el('img', '', { alt: c.name, src: url(c.base.src), draggable: 'false' }); place(b, c.base, S); b.style.zIndex = 1; stage.appendChild(b);
      extraNodes = [];
      (c.extras || []).forEach(function (E) {
        var n = el('img', '', { alt: '', src: url(E.src), draggable: 'false' }); place(n, E, S); n.style.zIndex = 2; stage.appendChild(n);
        extraNodes.push({ node: n, hide: E.hideWhen });
      });
      nameEl.textContent = c.name;
      var worn = state.worn[c.id];
      for (var slot in worn) addLayers(c, c.itemById[worn[slot]], false);
      syncFeet();
      fit();
    }
    function addLayers(c, item, animate) {
      var S = c.stage, nodes = [];
      item.layers.forEach(function (L) {
        var im = el('img', animate === false ? '' : 'fd-layer', { alt: '', src: url(L.src), draggable: 'false' });
        place(im, L, S); im.style.zIndex = 10 + L.z; stage.appendChild(im); nodes.push(im);
      });
      layerNodes[item.id] = nodes;
    }
    function removeLayers(itemId) {
      (layerNodes[itemId] || []).forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
      delete layerNodes[itemId];
    }
    function syncFeet() {   // base parts (bare feet, undershirt, shorts) vanish while the matching slot is dressed
      var w = state.worn[state.current];
      extraNodes.forEach(function (E) { E.node.style.display = w[E.hide] ? 'none' : ''; });
    }
    function fit() {
      var c = byId[state.current], S = c.stage;
      root.classList.toggle('fd-narrow', root.clientWidth < 760 || root.clientWidth < root.clientHeight * 0.95);
      var bw = stageBox.clientWidth, bh = stageBox.clientHeight;
      if (!bw || !bh) return;
      var padTop = Math.min(48, bh * 0.07);
      var k = Math.min(bw / S.w, (bh - padTop) / S.h);
      stage.style.width = Math.floor(S.w * k) + 'px'; stage.style.height = Math.floor(S.h * k) + 'px';
    }

    /* ---------- wardrobe ---------- */
    function renderTabs() {
      var c = byId[state.current]; tabs.innerHTML = '';
      c.slots.forEach(function (s) {
        var t = el('button', 'fd-tab', { type: 'button', role: 'tab', 'aria-selected': String(state.tab[c.id] === s) });
        t.textContent = SLOT_LABEL[s];
        t.addEventListener('click', function () { state.tab[c.id] = s; renderTabs(); renderGrid(); });
        tabs.appendChild(t);
      });
    }
    function renderGrid() {
      var c = byId[state.current], slot = state.tab[c.id]; grid.innerHTML = '';
      var wornId = state.worn[c.id][slot];
      var none = el('button', 'fd-card fd-none', { type: 'button', 'aria-pressed': String(!wornId), 'data-none': slot });
      none.innerHTML = '<div class="fd-x" aria-hidden="true">✕</div>'; var ns = el('span'); ns.textContent = SLOT_NONE[slot]; none.appendChild(ns);
      none.addEventListener('click', function () { unequip(c.id, slot); });
      grid.appendChild(none);
      c.items.filter(function (i) { return i.slot === slot; }).forEach(function (item) {
        var card = el('button', 'fd-card', { type: 'button', 'aria-pressed': String(wornId === item.id), 'data-item': item.id, 'aria-label': item.label });
        var im = el('img', '', { alt: '', src: url(item.thumb), draggable: 'false' });
        var sp = el('span'); sp.textContent = item.label;
        card.appendChild(im); card.appendChild(sp);
        bindCard(card, c, item);
        grid.appendChild(card);
      });
    }
    function refreshCards() {
      var c = byId[state.current], slot = state.tab[c.id], wornId = state.worn[c.id][slot];
      Array.prototype.forEach.call(grid.children, function (card) {
        if (card.hasAttribute('data-none')) card.setAttribute('aria-pressed', String(!wornId));
        else card.setAttribute('aria-pressed', String(card.getAttribute('data-item') === wornId));
      });
    }

    /* ---------- tap / drag on cards ---------- */
    function bindCard(card, c, item) {
      var down = null, ghost = null;
      function over(x, y) {
        var r = stageBox.getBoundingClientRect();
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      }
      function end() {
        if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
        ghost = null; card.classList.remove('fd-drag-src'); stageBox.classList.remove('fd-over'); down = null;
      }
      card.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        down = { x: e.clientX, y: e.clientY, id: e.pointerId, drag: false };
      });
      card.addEventListener('pointermove', function (e) {
        if (!down || e.pointerId !== down.id) return;
        var dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (!down.drag) {
          var far = Math.sqrt(dx * dx + dy * dy) > 12;
          // touch: a mostly vertical move is a scroll of the list, not a drag
          if (!far || (e.pointerType !== 'mouse' && Math.abs(dy) > Math.abs(dx) * 1.2)) return;
          down.drag = true;
          try { card.setPointerCapture(e.pointerId); } catch (err) {}
          ghost = el('div', 'fd-ghost'); var gi = el('img', '', { alt: '', src: url(item.thumb) }); ghost.appendChild(gi); document.body.appendChild(ghost);
          card.classList.add('fd-drag-src');
        }
        ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
        stageBox.classList.toggle('fd-over', over(e.clientX, e.clientY));
        e.preventDefault();
      });
      card.addEventListener('pointerup', function (e) {
        if (!down || e.pointerId !== down.id) return;
        var wasDrag = down.drag, inside = over(e.clientX, e.clientY);
        end();
        if (!wasDrag) { toggle(c.id, item); return; }
        var isWorn = state.worn[c.id][item.slot] === item.id;
        if (inside) { if (!isWorn) equip(c.id, item); }
        else if (isWorn) unequip(c.id, item.slot);   // dragged off the character = take off
      });
      card.addEventListener('pointercancel', end);
      card.addEventListener('lostpointercapture', function () { if (down && down.drag) end(); });
      card.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    }

    /* ---------- state changes ---------- */
    function emit(reason, extra) {
      var detail = api.getState(); detail.reason = reason; if (extra) for (var k in extra) detail[k] = extra[k];
      try { host.dispatchEvent(new CustomEvent('frozen-dressup:change', { bubbles: true, detail: detail })); } catch (e) {}
      if (typeof opts.onChange === 'function') { try { opts.onChange(detail); } catch (e) { console.error(e); } }
      if (opts.postMessage !== false && global.parent && global.parent !== global) {
        try { global.parent.postMessage({ type: 'frozen-dressup:change', detail: detail }, '*'); } catch (e) {}
      }
    }
    function equip(cid, item, silent) {
      var worn = state.worn[cid], prev = worn[item.slot];
      if (prev === item.id) return;
      var visible = cid === state.current;
      if (prev && visible) removeLayers(prev);
      worn[item.slot] = item.id;
      if (visible) { addLayers(byId[cid], item, true); syncFeet(); refreshCards(); }
      if (!silent) emit('equip', { item: item.id });
    }
    function unequip(cid, slot, silent) {
      var worn = state.worn[cid], prev = worn[slot];
      if (!prev) return;
      delete worn[slot];
      if (cid === state.current) { removeLayers(prev); syncFeet(); refreshCards(); }
      if (!silent) emit('unequip', { item: prev });
    }
    function toggle(cid, item) { if (state.worn[cid][item.slot] === item.id) unequip(cid, item.slot); else equip(cid, item); }
    function reset() {
      var cid = state.current, worn = state.worn[cid], any = false;
      for (var s in worn) { any = true; removeLayers(worn[s]); }
      state.worn[cid] = {}; syncFeet(); refreshCards();
      if (any) emit('reset');
    }
    /* ---------- paywall ---------- */
    var pay = el('div', 'fd-pay', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'fd-pay-title', hidden: '' });
    var payCard = el('div', 'fd-pay-card');
    var payFaces = el('div', 'fd-pay-faces');
    chars.filter(function (c) { return isLocked(c.id); }).forEach(function (c) {
      payFaces.appendChild(el('img', '', { alt: '', src: url(c.portrait), draggable: 'false' }));
    });
    var payTitle = el('h2', 'fd-pay-title', { id: 'fd-pay-title' });
    var payText = el('p', 'fd-pay-text');
    var lockedNames = chars.filter(function (c) { return isLocked(c.id); }).map(function (c) { return c.name; });
    payText.textContent = 'In the demo you can dress ' + firstOpen.name + '. The full version unlocks every character: ' +
      chars.map(function (c) { return c.name; }).join(', ') + ', with all their dresses, outfits, shoes and hats.';
    var payBtns = el('div', 'fd-pay-btns');
    var buy = el('a', 'fd-pay-buy', { href: buyUrl || '#', target: '_top', rel: 'noopener' });
    buy.textContent = 'Get the full version';
    if (!buyUrl) buy.hidden = true;
    var back = el('button', 'fd-pay-back', { type: 'button' });
    back.textContent = 'Keep playing with ' + firstOpen.name;
    payBtns.appendChild(buy); payBtns.appendChild(back);
    payCard.appendChild(payFaces); payCard.appendChild(payTitle); payCard.appendChild(payText); payCard.appendChild(payBtns);
    pay.appendChild(payCard); root.appendChild(pay);
    function showPaywall(id) {
      payTitle.textContent = byId[id].name + ' is in the full version';
      pay.hidden = false; back.focus();
      emit('locked', { requested: id });
    }
    function hidePaywall() { pay.hidden = true; }
    back.addEventListener('click', hidePaywall);
    pay.addEventListener('click', function (e) { if (e.target === pay) hidePaywall(); });
    root.addEventListener('keydown', function (e) { if (e.key === 'Escape') hidePaywall(); });

    function selectCharacter(id) {
      if (!byId[id]) return;
      if (isLocked(id)) { showPaywall(id); return; }
      state.current = id;
      for (var k in charBtns) charBtns[k].setAttribute('aria-pressed', String(k === id));
      buildStage(); renderTabs(); renderGrid();
      emit('character');
    }

    resetBtn.addEventListener('click', reset);

    /* ---------- layout ---------- */
    var ro = null;
    if (global.ResizeObserver) { ro = new ResizeObserver(fit); ro.observe(root); ro.observe(stageBox); }
    else global.addEventListener('resize', fit);

    /* ---------- public api ---------- */
    var api = {
      getState: function () {
        var out = { character: state.current, outfits: {} };
        chars.forEach(function (c) { out.outfits[c.id] = JSON.parse(JSON.stringify(state.worn[c.id])); });
        out.outfit = out.outfits[state.current];
        return out;
      },
      setOutfit: function (cid, outfit) {
        if (!byId[cid]) return;
        var c = byId[cid];
        Object.keys(state.worn[cid]).forEach(function (s) { unequip(cid, s, true); });
        for (var slot in (outfit || {})) { var it = c.itemById[outfit[slot]]; if (it) equip(cid, it, true); }
        emit('set');
      },
      reset: reset,
      selectCharacter: selectCharacter,
      destroy: function () { if (ro) ro.disconnect(); else global.removeEventListener('resize', fit); host.innerHTML = ''; }
    };

    // preload every image once so changing outfits never flashes
    setTimeout(function () {
      chars.forEach(function (c) {
        if (isLocked(c.id)) return;
        [c.portrait, c.base.src].concat((c.extras || []).map(function (E) { return E.src; })).forEach(function (p) { new Image().src = url(p); });
        c.items.forEach(function (i) { new Image().src = url(i.thumb); i.layers.forEach(function (L) { new Image().src = url(L.src); }); });
      });
    }, 300);

    selectCharacter(state.current);
    return api;
  }

  global.FrozenDressUp = { mount: mount };

  // auto-mount: <div data-frozen-dressup data-character="anna"></div>
  function auto() {
    var nodes = document.querySelectorAll('[data-frozen-dressup]');
    Array.prototype.forEach.call(nodes, function (n) {
      if (n.__fd) return;
      n.__fd = mount(n, { character: n.getAttribute('data-character') || undefined, buyUrl: n.getAttribute('data-buy-url') || undefined, base: n.getAttribute('data-base') != null ? n.getAttribute('data-base') : undefined });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto); else auto();
})(window);
