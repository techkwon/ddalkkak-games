'use strict';

// Keep the same address even if the visitor arrived with a fragment or a campaign parameter.
const link = document.querySelector('link[rel="canonical"]').getAttribute('href');
const share = document.querySelector('.share');
const notice = document.querySelector('.notice');
const copy = share.querySelector('.copy');
const native = share.querySelector('.native');
const fallback = document.querySelector('dialog');
let noticeTimer;

function announce(text) {
  clearTimeout(noticeTimer);
  notice.textContent = text;
  noticeTimer = setTimeout(() => { notice.textContent = ''; }, 2600);
}

function manualCopy() {
  if (typeof fallback.showModal !== 'function') {
    window.prompt('이 링크를 복사해 주세요', link);
    return;
  }
  fallback.showModal();
  const input = fallback.querySelector('input');
  input.focus();
  input.select();
}

copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(link);
    announce('공유 링크를 복사했어요.');
  } catch {
    manualCopy();
  }
});
native.addEventListener('click', async () => {
  try {
    await navigator.share({ title: document.querySelector('meta[property="og:title"]').getAttribute('content'), url: link });
  } catch (error) {
    if (error.name !== 'AbortError') manualCopy();
  }
});
native.toggleAttribute('hidden', !navigator.share);
share.removeAttribute('hidden');

// Shuffle whole cards once per page load so keyboard and visual order stay together.
const gallery = document.querySelector('.gallery');
const cards = Array.from(gallery.children);
for (let i = cards.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [cards[i], cards[j]] = [cards[j], cards[i]];
}
gallery.replaceChildren(...cards);

// Only one recording at a time. The link still opens the MP4 when JS is unavailable.
let playing;
function stop() {
  if (!playing) return;
  const { tile, media, timer } = playing;
  playing = null;
  clearTimeout(timer);
  media.remove();
  media.removeAttribute('src');
  if (media instanceof HTMLVideoElement) media.load();
  tile.classList.remove('on');
  tile.querySelector('use').setAttribute('href', '#i-play');
  tile.setAttribute('aria-label', tile.dataset.name + ' 5초 미리보기');
}

/** @param {HTMLAnchorElement} tile */
function play(tile) {
  const toggleOff = playing?.tile === tile;
  stop();
  if (toggleOff) return;

  const video = document.createElement('video');
  const current = { tile, media: /** @type {HTMLVideoElement|HTMLImageElement} */ (video), timer: 0 };
  playing = current;
  tile.querySelector('use').setAttribute('href', '#i-stop');
  tile.setAttribute('aria-label', tile.dataset.name + ' 미리보기 정지');

  function useGif() {
    if (current !== playing || current.media !== video) return;
    const gif = new Image();
    current.media = gif;
    video.remove();
    video.removeAttribute('src');
    video.load();
    gif.alt = '';
    gif.className = 'gif-frame';
    gif.onload = () => {
      if (current !== playing) return;
      tile.classList.add('on');
      current.timer = window.setTimeout(stop, 5000);
    };
    gif.onerror = () => {
      if (current !== playing) return;
      stop();
      tile.parentElement.querySelector('.gif').removeAttribute('hidden');
      announce('미리보기를 열지 못해 아래에 GIF 링크를 표시했어요.');
    };
    tile.prepend(gif);
    gif.src = tile.dataset.gif;
  }

  if (!video.canPlayType('video/mp4; codecs="avc1.42E01E"')) return useGif();
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute('aria-hidden', 'true');
  video.onerror = useGif;
  video.onended = () => { if (playing?.media === video) stop(); };
  video.onplaying = () => { if (playing?.media === video) tile.classList.add('on'); };
  tile.prepend(video);
  video.src = tile.href;
  video.play().catch(useGif);
}
document.querySelectorAll('.screen').forEach(tile => {
  if (!(tile instanceof HTMLAnchorElement)) return;
  tile.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    play(tile);
  });
  tile.addEventListener('keydown', event => {
    if (event.key === ' ' && !event.repeat) {
      event.preventDefault();
      play(tile);
    }
  });
});
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') stop(); });
window.addEventListener('pagehide', stop);
