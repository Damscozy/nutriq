// Emails link here as /open#<screen>, because mail apps do not open nutriq:// links. The part after # is never sent
// to the server, so a password reset token stays out of its logs. Both links are fixed to NutriQ.
const screen = location.hash.slice(1).replaceAll('#', '%23');
const link = document.getElementById('open');
const show = (id) => {
  document.getElementById('intro').hidden = true;
  document.getElementById(id).hidden = false;
};

if (/Android/i.test(navigator.userAgent)) {
  // After a press, Android comes back to this page when the app is not installed, instead of showing an error.
  const back = encodeURIComponent(location.origin + '/open?missing');
  link.href = `intent://${screen}#Intent;scheme=nutriq;package=com.nutriq.app;S.browser_fallback_url=${back};end`;
  if (location.search === '?missing') {
    link.hidden = true;
    show('missing');
  } else if (!screen.includes('token=')) location.href = 'nutriq://' + screen;
  // A password reset waits for the press: only that link names NutriQ, and any app could ask to open nutriq:// links.
} else if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
  // An iPhone shows an error when the app is not installed and a page cannot check first, so wait for a tap.
  link.href = 'nutriq://' + screen;
  show('iphone');
} else {
  link.hidden = true;
  show('computer');
}
