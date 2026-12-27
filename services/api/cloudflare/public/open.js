// Emails link here as /open#<screen>, because mail apps do not open nutriq:// links. The part after # is never sent
// to the server, so a password reset token stays out of its logs. The scheme is fixed: this can only open NutriQ.
const link = document.getElementById('open');
link.href = 'nutriq://' + location.hash.slice(1);
location.href = link.href;
