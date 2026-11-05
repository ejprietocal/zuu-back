import type { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Publica } from '../decorators/public.decorator.js';
import { Roles } from '../decorators/roles.decorator.js';
import type { ApiError } from '../exceptions/api-error.js';
import type { UsuarioAutenticado } from '../types/usuario-autenticado.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { RolesGuard } from './roles.guard.js';

const SECRETO = 'secreto-de-acceso-para-pruebas-0123456789';
const jwt = new JwtService({});
const config = { get: (k: string) => (k === 'JWT_ACCESS_SECRET' ? SECRETO : undefined) } as unknown as ConfigService<
  never,
  true
>;

class Controlador {
  @Publica() abierta(this: void) {}
  @Roles('admin') soloAdmin(this: void) {}
  cerrada(this: void) {}
}

function contexto(handler: () => void, req: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => Controlador,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

const tokenDe = (payload: object, opciones: { secret?: string; expiresIn?: number } = {}) =>
  jwt.signAsync({ ...payload }, { secret: opciones.secret ?? SECRETO, expiresIn: opciones.expiresIn ?? 60 });

describe('JwtAuthGuard', () => {
  const guard = new JwtAuthGuard(new Reflector(), jwt, config);
  const c = new Controlador();

  it('rechaza con NO_AUTENTICADO una ruta protegida sin token', async () => {
    await expect(guard.canActivate(contexto(c.cerrada, { headers: {} }))).rejects.toMatchObject({
      response: { codigo: 'NO_AUTENTICADO' },
    });
  });

  it('acepta un token de acceso válido y adjunta el usuario', async () => {
    const token = await tokenDe({ sub: 'u1', typ: 'access', nombre: 'Ana', roles: ['vendedor'], aliadoId: 'a1' });
    const req: Record<string, unknown> = { headers: { authorization: `Bearer ${token}` } };
    await expect(guard.canActivate(contexto(c.cerrada, req))).resolves.toBe(true);
    expect(req.user).toEqual({ id: 'u1', nombre: 'Ana', roles: ['vendedor'], aliadoId: 'a1' });
  });

  it('un token de refresco NO sirve como token de acceso', async () => {
    const token = await tokenDe({ sub: 'u1', typ: 'refresh' });
    await expect(
      guard.canActivate(contexto(c.cerrada, { headers: { authorization: `Bearer ${token}` } })),
    ).rejects.toMatchObject({
      response: { codigo: 'NO_AUTENTICADO' },
    });
  });

  it('rechaza un token firmado con otro secreto', async () => {
    const token = await tokenDe({ sub: 'u1', typ: 'access' }, { secret: 'otro-secreto-distinto-0123456789-abcdef' });
    await expect(
      guard.canActivate(contexto(c.cerrada, { headers: { authorization: `Bearer ${token}` } })),
    ).rejects.toMatchObject({
      response: { codigo: 'NO_AUTENTICADO' },
    });
  });

  it('un token vencido responde SESION_EXPIRADA', async () => {
    const token = await jwt.signAsync(
      { sub: 'u1', typ: 'access', exp: Math.floor(Date.now() / 1000) - 10 },
      { secret: SECRETO },
    );
    await expect(
      guard.canActivate(contexto(c.cerrada, { headers: { authorization: `Bearer ${token}` } })),
    ).rejects.toMatchObject({
      response: { codigo: 'SESION_EXPIRADA' },
    });
  });

  it('las rutas públicas pasan sin token, e ignoran un token inválido', async () => {
    await expect(guard.canActivate(contexto(c.abierta, { headers: {} }))).resolves.toBe(true);
    const req: Record<string, unknown> = { headers: { authorization: 'Bearer basura' } };
    await expect(guard.canActivate(contexto(c.abierta, req))).resolves.toBe(true);
    expect(req.user).toBeUndefined();
  });

  it('las rutas públicas reconocen al usuario si envía un token válido', async () => {
    const token = await tokenDe({ sub: 'u1', typ: 'access', nombre: 'Ana', roles: ['admin'] });
    const req: Record<string, unknown> = { headers: { authorization: `Bearer ${token}` } };
    await guard.canActivate(contexto(c.abierta, req));
    expect((req.user as UsuarioAutenticado).id).toBe('u1');
  });
});

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());
  const c = new Controlador();

  it('sin @Roles basta con estar autenticado', () => {
    expect(guard.canActivate(contexto(c.cerrada, {}))).toBe(true);
  });

  it('permite al rol requerido', () => {
    expect(guard.canActivate(contexto(c.soloAdmin, { user: { id: 'u', nombre: 'A', roles: ['admin'] } }))).toBe(true);
  });

  it('rechaza con SIN_PERMISO a otro rol', () => {
    try {
      guard.canActivate(contexto(c.soloAdmin, { user: { id: 'u', nombre: 'A', roles: ['comprador'] } }));
      expect.unreachable('debió lanzar');
    } catch (e) {
      expect((e as ApiError).getStatus()).toBe(403);
      expect((e as ApiError).getResponse()).toMatchObject({ codigo: 'SIN_PERMISO' });
    }
  });
});
