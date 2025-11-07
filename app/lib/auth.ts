import type { NextRequest } from 'next/server';

import { getConfig, type AuthMode, type AuthRole } from './config';
import { ForbiddenError, NotImplementedError, UnauthorizedError } from './errors';

export interface AuthContext {
  mode: AuthMode;
  roles: AuthRole[];
  subject: string;
  token?: string;
}

function extractBearerToken(value: string | null): string | null {
  if (!value) return null;
  const [scheme, token] = value.split(' ');
  if (scheme?.toLowerCase() !== 'bearer') {
    return null;
  }
  return token?.trim() ?? null;
}

function extractPresentedToken(request: NextRequest): string | null {
  const authHeader = extractBearerToken(request.headers.get('authorization'));
  if (authHeader) {
    return authHeader;
  }

  const apiKey = request.headers.get('x-api-key');
  if (apiKey) {
    return apiKey.trim();
  }

  const cookieToken = request.cookies.get('corral_token')?.value;
  if (cookieToken) {
    return cookieToken.trim();
  }

  return null;
}

export function authenticate(request: NextRequest): AuthContext {
  const config = getConfig();

  if (config.auth.mode === 'none') {
    return {
      mode: 'none',
      roles: ['viewer', 'operator'],
      subject: 'anonymous',
    };
  }

  if (config.auth.mode === 'token') {
    if (config.auth.tokens.length === 0) {
      throw new UnauthorizedError('No tokens configured; set APP_AUTH_TOKEN');
    }

    const presentedToken = extractPresentedToken(request);
    if (!presentedToken) {
      throw new UnauthorizedError('Missing bearer token or API key');
    }

    const entry = config.auth.tokens.find((item) => item.token === presentedToken);
    if (!entry) {
      throw new UnauthorizedError('Invalid token');
    }

    return {
      mode: 'token',
      roles: entry.roles,
      subject: `token:${presentedToken.slice(-6)}`,
      token: presentedToken,
    };
  }

  throw new NotImplementedError('OIDC auth mode is not implemented yet');
}

export function requireRole(request: NextRequest, role: AuthRole): AuthContext {
  const context = authenticate(request);
  if (!context.roles.includes(role)) {
    throw new ForbiddenError(`Requires ${role} privileges`);
  }
  return context;
}

export function requireViewer(request: NextRequest): AuthContext {
  return requireRole(request, 'viewer');
}

export function requireOperator(request: NextRequest): AuthContext {
  return requireRole(request, 'operator');
}

export function hasRole(context: AuthContext, role: AuthRole): boolean {
  return context.roles.includes(role);
}
