/* Runs before the page paints. Kept as a separate file so the Content
   Security Policy can forbid inline scripts. */
(function () {
  var root = document.documentElement;
  root.classList.add("js");

  // The visitor's own choice wins; otherwise CSS follows the system setting.
  try {
    var stored = localStorage.getItem("cc-theme");
    if (stored === "light" || stored === "dark") root.setAttribute("data-theme", stored);
  } catch (e) {}

  // Links to the old single-page site looked like /#/events. Send them on.
  var hash = location.hash;
  if (location.pathname === "/" && hash.indexOf("#/") === 0) {
    var parts = hash.slice(2).split("/").filter(Boolean);
    var pages = ["events", "gallery", "demos", "speak", "partner", "join"];
    if (parts.length && pages.indexOf(parts[0]) !== -1) {
      if (parts[0] === "gallery") parts = ["events", "past"]; // photos are on each event's page now
      location.replace("/" + parts[0] + "/" + (parts[1] === "past" ? "#past" : ""));
    }
  }
})();

/* Moving between a list of events and one event's page: the date, title and
   photo of the card travel to their place on the page, and back again. The
   event page has fixed names for them in its own styles; here the one card
   that matches gets the same names, just for the move. Browsers without this
   (and visitors who asked for less motion) simply get the next page. */
(function () {
  if (!("onpagereveal" in window)) return;

  function eventIn(url) {
    var match = url && new URL(url).pathname.match(/^\/events\/([\w-]+)\/$/);
    return match ? match[1] : null;
  }
  // Names the parts of the card for `id`: the one nearest the middle of the screen.
  function name(id, transition) {
    var cards = Array.prototype.filter.call(document.querySelectorAll("[data-event]"), function (card) {
      var box = card.getBoundingClientRect();
      return card.getAttribute("data-event") === id && box.bottom > 0 && box.top < innerHeight;
    });
    if (!cards.length) return;
    var own = document.querySelectorAll("[data-own]");
    var parts = cards[0].querySelectorAll("[data-part]");
    own.forEach(function (el) { el.style.viewTransitionName = "none"; });
    parts.forEach(function (el) { el.style.viewTransitionName = "event-" + el.getAttribute("data-part"); });
    transition.finished.finally(function () {
      own.forEach(function (el) { el.style.viewTransitionName = ""; });
      parts.forEach(function (el) { el.style.viewTransitionName = ""; });
    });
  }

  addEventListener("pageswap", function (e) {
    var to = e.viewTransition && e.activation && eventIn(e.activation.entry.url);
    if (to) name(to, e.viewTransition);
  });
  addEventListener("pagereveal", function (e) {
    var last = e.viewTransition && window.navigation && navigation.activation && navigation.activation.from;
    var from = last && eventIn(last.url);
    // An event's own page already has the names.
    if (from && !document.querySelector("[data-own]")) name(from, e.viewTransition);
  });
})();
