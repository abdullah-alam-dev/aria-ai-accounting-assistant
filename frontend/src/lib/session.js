// Signed-in session helpers (token + company profile in localStorage).

// Where signed-in users land: the Aria assistant
export const HOME_PATH = '/chat';

export const saveSession = ({ token, user }) => {
  localStorage.setItem('auth_token', token);
  localStorage.setItem('user', JSON.stringify(user));
};

export const clearSession = () => {
  localStorage.removeItem('auth_token');
  localStorage.removeItem('user');
};

export const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem('user')) || {};
  } catch {
    return {};
  }
};

export const isSignedIn = () => Boolean(localStorage.getItem('auth_token'));

// Signs out on the server too (the token stops working at once), then locally.
// The local sign-out never waits for the network.
export const signOut = () => {
  const token = localStorage.getItem('auth_token');
  clearSession();
  if (!token) return;
  const base = String(import.meta.env.VITE_BASE_URL || '').trim().replace(/\/$/, '');
  fetch(`${base}/users/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, keepalive: true }).catch(() => {});
};
