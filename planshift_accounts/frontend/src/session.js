// The opaque session cookie stays HttpOnly. This per-tab key lives only in memory.
export const hosted = document.documentElement.dataset.cloud === 'yes';
let currentKey = '';
export const setSession = (account) => {
  currentKey = account?.key || '';
};
export async function call(path, body, privateRoute = true, invite = '') {
  const headers = { 'X-PlanShift': 'accounts' };
  if (hosted && invite && path === '/api/auth/signup') headers['X-PlanShift-Invite'] = invite;
  if (privateRoute) headers['X-PlanShift-Key'] = currentKey;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const sentKey = currentKey;
  let response;
  try {
    response = await fetch(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      cache: 'no-store',
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw Error(hosted ? 'Cannot connect. Retry shortly.' : 'Cannot connect. Check the PlanShift terminal and Docker Desktop.');
  }
  if (privateRoute && sentKey !== currentKey) throw Error('Your session changed. Reload the page.');
  if (response.status === 401 && privateRoute) window.dispatchEvent(new Event('ps:expired'));
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw Error(
      typeof data?.detail === 'string' ? data.detail : 'Request failed. Please try again.',
    );
  return data;
}
