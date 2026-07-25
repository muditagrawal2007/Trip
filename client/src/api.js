const API_BASE = '/api';
const AUTH_BASE = '/auth';
const TOKEN_KEY = 'trip_token';
const USER_KEY = 'trip_user';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAuth(token, user) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

async function http(base, method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && token) {
    clearAuth();
    window.dispatchEvent(new Event('trip-auth-changed'));
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Request failed');
  }
  return res.json();
}

export const api = {
  signup: (data) => http(AUTH_BASE, 'POST', '/signup', data),
  login: (data) => http(AUTH_BASE, 'POST', '/login', data),
  me: () => http(AUTH_BASE, 'GET', '/me'),
  logout: () => http(AUTH_BASE, 'POST', '/logout', {}),
  listTrips: () => http(API_BASE, 'GET', '/trips'),
  createTrip: (data) => http(API_BASE, 'POST', '/trips', data),
  getTrip: (id) => http(API_BASE, 'GET', `/trips/${id}`),
  deleteTrip: (id) => http(API_BASE, 'DELETE', `/trips/${id}`),
  addMember: (tripId, data) => http(API_BASE, 'POST', `/trips/${tripId}/members`, data),
  addPayment: (tripId, data) => http(API_BASE, 'POST', `/trips/${tripId}/payments`, data),
  verifyPayment: (id, data) => http(API_BASE, 'PATCH', `/payments/${id}/verify`, data),
  deletePayment: (id) => http(API_BASE, 'DELETE', `/payments/${id}`),
  addSettlement: (tripId, data) => http(API_BASE, 'POST', `/trips/${tripId}/settlements`, data),
  confirmSettlement: (id, data) => http(API_BASE, 'PATCH', `/settlements/${id}/confirm`, data || {}),
  disputeSettlement: (id, data) => http(API_BASE, 'PATCH', `/settlements/${id}/dispute`, data || {}),
  deleteSettlement: (id) => http(API_BASE, 'DELETE', `/settlements/${id}`),
};