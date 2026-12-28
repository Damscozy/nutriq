// Newsletters link here as /unsubscribe#<token>. Nothing happens until the button is pressed, because mail scanners open
// the links in an email by themselves.
const button = document.getElementById('stop');
const say = (title, text) => {
  document.getElementById('title').textContent = title;
  document.getElementById('text').textContent = text;
};

button.addEventListener('click', async () => {
  button.disabled = true;
  let status = 0;
  try {
    const res = await fetch('/api/v1/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: location.hash.slice(1) }),
    });
    status = res.status;
  } catch {
    // No connection: the message below says to try again.
  }
  if (status === 204) {
    button.hidden = true;
    say('You’re unsubscribed', 'No more newsletters. You can turn them on again in the app, under Profile.');
  } else if (status === 404) {
    button.hidden = true;
    say('This link doesn’t work', 'Open the newest newsletter and use its link, or turn newsletters off in the app, under Profile.');
  } else {
    button.disabled = false;
    say('That didn’t work', 'Check your connection and press the button again.');
  }
});
