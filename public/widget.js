/*!
 * WebAIAutomation chat widget
 * Add to any website, just before </body>:
 *   <script src="https://YOUR-APP/widget.js" data-assistant="ast_xxxxxxxxxxxxxxxx" async></script>
 * Any element with data-waa-chat-open (e.g. a "Chat with us" button) opens the chat.
 * Optional: data-open="true" opens the chat as soon as it loads.
 */
(function () {
  "use strict";

  var script = document.currentScript || document.querySelector('script[src*="/widget.js"][data-assistant]');
  if (!script) return;
  var ref = script.getAttribute("data-assistant");
  if (!ref || !/^(ast_[a-z0-9]{16}|site)$/.test(ref)) return;
  var base;
  try {
    base = new URL(script.src, location.href).origin;
  } catch {
    return;
  }
  if (document.querySelector('[data-waa-chat="' + ref + '"]')) return; // already on the page

  var MAX_STORED = 60;

  function readState(key) {
    try {
      var parsed = JSON.parse(localStorage.getItem(key) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  function writeState(key, state) {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      /* private mode or storage blocked: the chat still works for this page view */
    }
  }

  fetch(base + "/api/widget/config?id=" + encodeURIComponent(ref), { credentials: "omit" })
    .then(function (res) {
      return res.ok ? res.json() : null;
    })
    .then(function (config) {
      if (config && config.id) mount(config);
    })
    .catch(function () {
      /* chat unavailable: stay hidden */
    });

  function readableOn(hex) {
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62 ? "#111827" : "#ffffff";
  }

  var ICON_CHAT = '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12Z"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  var ICON_SEND = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  function css(accent, onAccent, side) {
    return (
      ":host{all:initial}" +
      "*{box-sizing:border-box}" +
      ".root{position:fixed;bottom:20px;" + side + ":20px;z-index:2147483000;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.45;color:#111827;--accent:" + accent + ";--on-accent:" + onAccent + "}" +
      ".launcher{position:relative;width:60px;height:60px;border-radius:50%;border:0;background:var(--accent);color:var(--on-accent);display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 10px 30px -8px rgba(17,24,39,.45);transition:transform .18s ease}" +
      ".launcher:hover{transform:scale(1.06)}" +
      ".launcher:focus-visible,.close:focus-visible,.send:focus-visible,.chip:focus-visible,.teaser button:focus-visible{outline:3px solid #2563eb;outline-offset:2px}" +
      ".dot{position:absolute;top:2px;" + (side === "right" ? "right" : "left") + ":2px;width:14px;height:14px;border-radius:50%;background:#ef4444;border:2px solid #fff}" +
      ".teaser{position:absolute;bottom:74px;" + side + ":0;width:260px;background:#fff;border-radius:16px;padding:14px 34px 14px 14px;box-shadow:0 12px 32px -10px rgba(17,24,39,.35);border:1px solid #e5e7eb;animation:pop .25s ease-out}" +
      ".teaser p{margin:0;font-size:14px;cursor:pointer}" +
      ".teaser button{position:absolute;top:6px;right:6px;width:26px;height:26px;border:0;border-radius:50%;background:transparent;color:#6b7280;cursor:pointer;font-size:18px;line-height:1}" +
      ".panel{position:absolute;bottom:76px;" + side + ":0;width:370px;height:min(600px,calc(100vh - 120px));background:#fff;border-radius:20px;box-shadow:0 24px 60px -16px rgba(17,24,39,.45);border:1px solid #e5e7eb;display:flex;flex-direction:column;overflow:hidden;animation:pop .2s ease-out}" +
      ".panel[hidden],.teaser[hidden]{display:none}" +
      "header{display:flex;align-items:center;gap:12px;padding:14px 14px 14px 16px;background:var(--accent);color:var(--on-accent)}" +
      ".avatar{width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,.22);display:flex;align-items:center;justify-content:center;font-weight:700;flex:none}" +
      ".title{flex:1;min-width:0}" +
      ".title strong{display:block;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
      ".title span{font-size:12.5px;opacity:.9}" +
      ".close{width:36px;height:36px;border:0;border-radius:10px;background:transparent;color:inherit;cursor:pointer;display:flex;align-items:center;justify-content:center}" +
      ".close:hover{background:rgba(255,255,255,.18)}" +
      ".log{flex:1;overflow-y:auto;padding:16px 14px 8px;display:flex;flex-direction:column;gap:8px;background:#f9fafb}" +
      ".msg{max-width:84%;padding:9px 13px;border-radius:16px;white-space:pre-wrap;word-wrap:break-word;overflow-wrap:anywhere}" +
      ".msg.bot{align-self:flex-start;background:#fff;border:1px solid #e5e7eb;border-bottom-left-radius:6px}" +
      ".msg.user{align-self:flex-end;background:var(--accent);color:var(--on-accent);border-bottom-right-radius:6px}" +
      ".msg.error{align-self:center;background:#fef2f2;color:#991b1b;border:1px solid #fecaca;font-size:13.5px}" +
      ".msg a{color:inherit;text-decoration:underline}" +
      ".typing{display:inline-flex;gap:4px;align-items:center;padding:13px 14px}" +
      ".typing i{width:7px;height:7px;border-radius:50%;background:#9ca3af;animation:blink 1.2s infinite}" +
      ".typing i:nth-child(2){animation-delay:.2s}.typing i:nth-child(3){animation-delay:.4s}" +
      ".chips{display:flex;flex-wrap:wrap;gap:6px;padding:4px 14px 10px;background:#f9fafb}" +
      ".chips:empty{display:none}" +
      ".chip{border:1px solid var(--accent);color:#111827;background:#fff;border-radius:999px;padding:6px 12px;font:inherit;font-size:13.5px;cursor:pointer}" +
      ".chip:hover{background:#f3f4f6}" +
      "form{display:flex;align-items:flex-end;gap:8px;padding:10px 12px;border-top:1px solid #e5e7eb;background:#fff}" +
      "textarea{flex:1;resize:none;border:1px solid #d1d5db;border-radius:14px;padding:10px 12px;font:inherit;color:#111827;background:#fff;max-height:112px;min-height:42px;outline:none}" +
      "textarea:focus{border-color:var(--accent);box-shadow:0 0 0 3px rgba(37,99,235,.15)}" +
      ".send{width:42px;height:42px;flex:none;border:0;border-radius:12px;background:var(--accent);color:var(--on-accent);cursor:pointer;display:flex;align-items:center;justify-content:center}" +
      ".send:disabled{opacity:.5;cursor:default}" +
      ".brand{padding:6px 12px 9px;text-align:center;font-size:11.5px;background:#fff}" +
      ".brand a{color:#6b7280;text-decoration:none}.brand a:hover{text-decoration:underline}" +
      ".sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}" +
      "@keyframes pop{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}" +
      "@keyframes blink{0%,80%,100%{opacity:.3}40%{opacity:1}}" +
      "@media (max-width:480px){.root.open{inset:0;bottom:0}.root.open .launcher,.root.open .teaser{display:none}.panel{position:fixed;inset:0;width:100%;height:100%;border-radius:0;border:0}}" +
      "@media (prefers-reduced-motion:reduce){.panel,.teaser{animation:none}.launcher{transition:none}.typing i{animation:none}}"
    );
  }

  function mount(config) {
    var storeKey = "waa-chat:" + config.id;
    var state = readState(storeKey);
    if (!Array.isArray(state.messages)) state.messages = [];

    var host = document.createElement("div");
    host.setAttribute("data-waa-chat", ref);
    var shadow = host.attachShadow({ mode: "open" });
    var accent = /^#[0-9a-fA-F]{6}$/.test(config.accentColor) ? config.accentColor : "#6d4aff";
    var side = config.position === "left" ? "left" : "right";

    shadow.innerHTML =
      "<style>" + css(accent, readableOn(accent), side) + "</style>" +
      '<div class="root">' +
      '<div class="teaser" hidden><p></p><button type="button" aria-label="Dismiss">&times;</button></div>' +
      '<section class="panel" role="dialog" aria-modal="false" hidden>' +
      '<header><div class="avatar" aria-hidden="true"></div><div class="title"><strong></strong><span>We usually reply instantly</span></div>' +
      '<button type="button" class="close" aria-label="Close chat">' + ICON_CLOSE + "</button></header>" +
      '<div class="log" role="log" aria-live="polite"></div>' +
      '<div class="chips"></div>' +
      '<form novalidate><label class="sr" for="waa-msg">Message</label>' +
      '<textarea id="waa-msg" rows="1" maxlength="1000" placeholder="Type your message…" autocomplete="off"></textarea>' +
      '<button type="submit" class="send" aria-label="Send message">' + ICON_SEND + "</button></form>" +
      '<div class="brand"><a target="_blank" rel="noopener">Powered by WebAIAutomation</a></div>' +
      "</section>" +
      '<button type="button" class="launcher" aria-expanded="false">' + ICON_CHAT + "</button>" +
      "</div>";

    var $ = function (sel) {
      return shadow.querySelector(sel);
    };
    var root = $(".root"), panel = $(".panel"), log = $(".log"), chips = $(".chips"), form = $("form"), input = $("textarea"), send = $(".send");
    var launcher = $(".launcher"), teaser = $(".teaser");
    panel.setAttribute("aria-label", "Chat with " + config.name);
    launcher.setAttribute("aria-label", "Open chat with " + config.name);
    $(".title strong").textContent = config.name;
    $(".avatar").textContent = (config.name || "?").trim().charAt(0).toUpperCase();
    $(".brand a").href = config.brandUrl;
    teaser.querySelector("p").textContent = config.greeting;

    var pending = false;
    var typingEl = null;

    // Open/closed is remembered for this browser tab only, so the chat stays open while the visitor browses.
    function rememberOpen(on) {
      try {
        if (on) sessionStorage.setItem(storeKey + ":open", "1");
        else sessionStorage.removeItem(storeKey + ":open");
      } catch {
        /* storage blocked */
      }
    }
    function wasOpen() {
      try {
        return sessionStorage.getItem(storeKey + ":open") === "1";
      } catch {
        return false;
      }
    }

    function persist() {
      state.messages = state.messages.slice(-MAX_STORED);
      writeState(storeKey, state);
    }

    function linkify(el, text) {
      var re = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;
      var last = 0, m;
      while ((m = re.exec(text))) {
        if (m.index > last) el.appendChild(document.createTextNode(text.slice(last, m.index)));
        var a = document.createElement("a");
        a.href = m[0];
        a.target = "_blank";
        a.rel = "noopener nofollow";
        a.textContent = m[0];
        el.appendChild(a);
        last = m.index + m[0].length;
      }
      if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
    }

    function bubble(role, text) {
      var el = document.createElement("div");
      el.className = "msg " + role;
      if (role === "bot") linkify(el, text);
      else el.textContent = text;
      log.appendChild(el);
      log.scrollTop = log.scrollHeight;
      return el;
    }

    function renderChips() {
      chips.innerHTML = "";
      var hasUser = state.messages.some(function (m) {
        return m.r === "u";
      });
      if (hasUser || !Array.isArray(config.quickReplies)) return;
      config.quickReplies.forEach(function (text) {
        var chip = document.createElement("button");
        chip.type = "button";
        chip.className = "chip";
        chip.textContent = text;
        chip.addEventListener("click", function () {
          submit(text);
        });
        chips.appendChild(chip);
      });
    }

    function renderLog() {
      log.innerHTML = "";
      bubble("bot", config.greeting);
      state.messages.forEach(function (m) {
        bubble(m.r === "u" ? "user" : "bot", m.t);
      });
      renderChips();
    }

    function setTyping(on) {
      if (on && !typingEl) {
        typingEl = document.createElement("div");
        typingEl.className = "msg bot typing";
        typingEl.setAttribute("aria-label", config.name + " is typing");
        typingEl.innerHTML = "<i></i><i></i><i></i>";
        log.appendChild(typingEl);
        log.scrollTop = log.scrollHeight;
      } else if (!on && typingEl) {
        typingEl.remove();
        typingEl = null;
      }
    }

    function setUnread(on) {
      var dot = launcher.querySelector(".dot");
      if (on && !dot) {
        dot = document.createElement("span");
        dot.className = "dot";
        launcher.appendChild(dot);
      } else if (!on && dot) dot.remove();
    }

    function open() {
      if (!host.isConnected) return;
      hideTeaser(true);
      panel.hidden = false;
      root.classList.add("open");
      launcher.setAttribute("aria-expanded", "true");
      launcher.setAttribute("aria-label", "Close chat with " + config.name);
      launcher.innerHTML = ICON_CLOSE;
      rememberOpen(true);
      renderLog();
      setTimeout(function () {
        input.focus();
      }, 50);
    }

    function close() {
      panel.hidden = true;
      root.classList.remove("open");
      launcher.setAttribute("aria-expanded", "false");
      launcher.setAttribute("aria-label", "Open chat with " + config.name);
      launcher.innerHTML = ICON_CHAT;
      rememberOpen(false);
      launcher.focus();
    }

    function hideTeaser(remember) {
      teaser.hidden = true;
      if (remember) {
        state.teaserSeen = true;
        persist();
      }
    }

    function autosize() {
      input.style.height = "auto";
      input.style.height = Math.min(input.scrollHeight, 112) + "px";
    }

    function submit(text) {
      text = (text || "").trim();
      if (!text || pending) return;
      if (text.length > 1000) text = text.slice(0, 1000);
      pending = true;
      send.disabled = true;
      state.messages.push({ r: "u", t: text });
      persist();
      bubble("user", text);
      chips.innerHTML = "";
      input.value = "";
      autosize();
      setTyping(true);

      fetch(base + "/api/widget/chat", {
        method: "POST",
        credentials: "omit",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assistant: config.id, conversation: state.key || null, message: text, page: location.href }),
      })
        .then(function (res) {
          return res
            .json()
            .catch(function () {
              return {};
            })
            .then(function (data) {
              return { ok: res.ok, data: data };
            });
        })
        .then(function (result) {
          setTyping(false);
          if (!result.ok || typeof result.data.reply !== "string") {
            bubble("error", result.data.error || "Sorry, something went wrong. Please try again.");
            return;
          }
          state.key = result.data.conversation;
          state.messages.push({ r: "a", t: result.data.reply });
          persist();
          bubble("bot", result.data.reply);
          if (panel.hidden) setUnread(true);
        })
        .catch(function () {
          setTyping(false);
          bubble("error", "You seem to be offline. Please check your connection and try again.");
        })
        .then(function () {
          pending = false;
          send.disabled = false;
        });
    }

    launcher.addEventListener("click", function () {
      if (panel.hidden) open();
      else close();
    });
    $(".close").addEventListener("click", close);
    teaser.querySelector("p").addEventListener("click", open);
    teaser.querySelector("button").addEventListener("click", function () {
      hideTeaser(true);
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      submit(input.value);
    });
    input.addEventListener("input", autosize);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        submit(input.value);
      }
    });
    shadow.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !panel.hidden) close();
    });
    document.addEventListener("click", function (e) {
      var target = e.target && e.target.closest ? e.target.closest("[data-waa-chat-open]") : null;
      if (target && host.isConnected) {
        e.preventDefault();
        open();
      }
    });

    document.body.appendChild(host);

    if (wasOpen() || script.getAttribute("data-open") === "true") open();
    else if (!state.teaserSeen && state.messages.length === 0) {
      setTimeout(function () {
        if (panel.hidden && host.isConnected) {
          teaser.hidden = false;
          state.teaserSeen = true;
          persist();
        }
      }, 6000);
    }
  }
})();
