// Counts visits of /play, taps on Play and games that reached a colony (src/lib/play-page-stats.ts).
// scripts/fetch-web-game.mjs puts this into the page. It must never disturb the game.
(() => {
	if (navigator.webdriver) return;
	const sent = {};
	const count = (event) => {
		if (sent[event]) return;
		sent[event] = true;
		fetch('/api/play-event', { method: 'POST', body: event, keepalive: true }).catch(() => {});
	};
	count('visit');
	document.addEventListener('click', (event) => {
		if (event.target.closest?.('#start-play')) count('start');
	}, true);
	const timer = setInterval(() => {
		if (!globalThis.provinciaPage?.playing) return;
		count('colony');
		clearInterval(timer);
	}, 2000);
})();
