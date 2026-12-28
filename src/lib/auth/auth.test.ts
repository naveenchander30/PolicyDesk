import { describe, it, expect } from 'vitest';
import { validateEmail, getAuthErrors, safeRedirectPath } from './auth';

describe('validateEmail', () => {
  it('returns true for valid email', () => {
    expect(validateEmail('user@example.com')).toBe(true);
  });

  it('returns false for invalid email', () => {
    expect(validateEmail('invalid')).toBe(false);
  });

  it('returns false for empty string', () => {
    expect(validateEmail('')).toBe(false);
  });
});

describe('getAuthErrors', () => {
  it('returns empty errors for valid input', () => {
    expect(getAuthErrors('user@example.com', 'password123')).toEqual({});
  });

  it('returns email required when empty', () => {
    const errors = getAuthErrors('', 'password123');
    expect(errors.email).toBe('Email is required.');
  });

  it('returns invalid email format', () => {
    const errors = getAuthErrors('bad', 'password123');
    expect(errors.email).toBe('Invalid email format.');
  });

  it('returns password required when empty', () => {
    const errors = getAuthErrors('user@example.com', '');
    expect(errors.password).toBe('Password is required.');
  });

  it('accepts a short password, because the server decides if it is right', () => {
    expect(getAuthErrors('user@example.com', 'short')).toEqual({});
  });

  it('returns multiple errors', () => {
    const errors = getAuthErrors('', '');
    expect(errors.email).toBe('Email is required.');
    expect(errors.password).toBe('Password is required.');
  });
});

describe('safeRedirectPath', () => {
  it('keeps pages of this app', () => {
    expect(safeRedirectPath('/clients')).toBe('/clients');
    expect(safeRedirectPath('/payments?view=overdue&page=2')).toBe('/payments?view=overdue&page=2');
  });

  it('falls back to the dashboard when nothing was asked for', () => {
    expect(safeRedirectPath(null)).toBe('/dashboard');
    expect(safeRedirectPath('')).toBe('/dashboard');
  });

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '/.//evil.example',
    '/x/..//evil.example',
    'javascript:alert(1)',
    'evil.example'
  ])('does not leave the app for %j', (target) => {
    expect(safeRedirectPath(target)).toBe('/dashboard');
  });
});
