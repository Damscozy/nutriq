const form = document.querySelector('form')!;
const button = form.querySelector('button')!;
const problem = form.querySelector('[role=alert]')!;

async function call(method: string, path: string, body: object, token?: string) {
  const res = await fetch(`/api/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
  const json = res.status === 204 ? {} : await res.json();
  if (!res.ok) throw new Error(json.error.message);
  return json.data;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const { email, password } = Object.fromEntries(new FormData(form)) as Record<string, string>;
  problem.textContent = '';
  button.disabled = true;
  button.textContent = 'Deleting…';
  try {
    const { tokens } = await call('POST', '/auth/login', { email, password, device: 'Delete account page' });
    await call('DELETE', '/me', { password }, tokens.access_token);
    form.remove();
    const gone = document.querySelector<HTMLElement>('#gone')!;
    gone.hidden = false;
    gone.focus();
  } catch (err) {
    // The API's own messages are written for people. A failed connection throws a TypeError instead.
    const said = err instanceof Error && err.name === 'Error' ? err.message : '';
    problem.textContent = said || 'We couldn’t reach NutriQ. Your account has not been confirmed as deleted. Please try again.';
    button.disabled = false;
    button.textContent = 'Delete my account';
  }
});

export {};
