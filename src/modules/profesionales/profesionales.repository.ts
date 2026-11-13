import { Injectable } from '@nestjs/common';
import type { CanalContacto } from '../../common/types/dominio.js';
import { escaparLike } from '../../common/utils/texto.js';
import type { Consulta } from '../../database/consulta.js';
import { DatabaseService } from '../../database/database.service.js';
import type { FichaEntrada, ServicioParaGuardar } from './domain/ficha.js';
import {
  armarPerfil,
  armarProfesional,
  contactosVacios,
  SIN_HIJOS,
  type FilaFicha,
  type FilaPublicada,
  type HijosFicha,
} from './domain/mapeo.js';
import { modalidadDeServicioNuevo } from './domain/vocabularios.js';
import type {
  PerfilProfesionalDto,
  ProfesionalDto,
  ServicioProfesionalDto,
} from './dto/profesionales-respuestas.dto.js';
import { COLUMNAS_FICHA, DESDE_FICHA, SQL_NOMBRE_ESPECIALIDAD, SQL_PUBLICADA } from './profesionales.sql.js';

/** Filtros de `GET /profesionales` ya validados. */
export interface FiltroDirectorio {
  especialidad?: string;
  municipio?: string;
  q?: string;
}

/** Estado de la cuenta del usuario, leído de la base (no del JWT). */
export interface CuentaUsuario {
  activo: boolean;
  esProfesional: boolean;
}

/** Ficha publicada que va a recibir un contacto. */
export interface FichaContactable {
  id: string;
  usuarioId: string;
  recibeConsultas: boolean;
}

/** Tope duro del directorio (D1 del contrato, docs/contrato-profesionales.md). */
export const TOPE_DIRECTORIO = 300;
/** Llave de `pg_advisory_xact_lock` para serializar contactos del mismo usuario, canal y profesional (7_340_001 migrador, 101/102 códigos). */
const LLAVE_CONTACTOS = 7_340_110;

@Injectable()
export class ProfesionalesRepository {
  constructor(private readonly db: DatabaseService) {}

  // ───────────── directorio público (E1) ─────────────

  /**
   * Fichas publicadas (y con membresía vigente) con sus servicios y municipios de atención (3 consultas, sin N+1); la
   * prioridad del plan ordena primero. `visitanteId` es el usuario de
   * la sesión o `null`: el teléfono y el correo solo se leen de la base si ese usuario existe y está ACTIVO (un usuario
   * desactivado con token vigente se trata como visitante).
   */
  async directorio(filtro: FiltroDirectorio, visitanteId: string | null): Promise<ProfesionalDto[]> {
    const parametros: unknown[] = [];
    const par = (valor: unknown): string => {
      parametros.push(valor);
      return `$${parametros.length}`;
    };
    const idVisitante = par(visitanteId);
    const donde = [SQL_PUBLICADA];
    if (filtro.especialidad) donde.push(`p.especialidad_codigo = ${par(filtro.especialidad)}::text`);
    if (filtro.municipio) {
      const m = par(filtro.municipio);
      donde.push(
        `(p.municipio_id = ${m}::uuid OR EXISTS (SELECT 1 FROM profesional_municipios pm WHERE pm.profesional_id = p.id AND pm.municipio_id = ${m}::uuid))`,
      );
    }
    if (filtro.q?.trim()) {
      donde.push(
        `unaccent(lower(concat_ws(' ', u.nombre, p.titulo, p.descripcion, m.nombre, ${SQL_NOMBRE_ESPECIALIDAD}, array_to_string(p.enfoques, ' ')))) LIKE '%' || unaccent(lower(${par(escaparLike(filtro.q.trim()))}::text)) || '%' ESCAPE '\\'`,
      );
    }

    const filas = await this.db.filas<FilaPublicada>(
      `WITH visitante AS (SELECT EXISTS (SELECT 1 FROM usuarios v WHERE v.id = ${idVisitante}::uuid AND v.activo) AS ve)
       SELECT ${COLUMNAS_FICHA},
              CASE WHEN vi.ve THEN p.telefono END AS telefono,
              CASE WHEN vi.ve THEN u.email END AS email,
              membresia_destacada(p.usuario_id) AS destacado
         ${DESDE_FICHA}
        CROSS JOIN visitante vi
        WHERE ${donde.join(' AND ')}
        ORDER BY membresia_prioridad(p.usuario_id) DESC, p.calificacion DESC, p.num_calificaciones DESC,
                 unaccent(lower(u.nombre)), p.id
        LIMIT ${TOPE_DIRECTORIO}`,
      parametros,
    );
    const hijos = await this.hijosDe(filas.map((f) => f.id));
    return filas.map((f) => armarProfesional(f, hijos.get(f.id) ?? SIN_HIJOS));
  }

  /**
   * Servicios activos y municipios de atención de varias fichas, en dos consultas. Servicios en el orden que guardó el
   * profesional; municipios alfabéticos sin tildes (los ids y los nombres quedan alineados por posición).
   */
  async hijosDe(profesionalIds: string[], ejecutor: Consulta = this.db): Promise<Map<string, HijosFicha>> {
    const mapa = new Map<string, HijosFicha>();
    if (profesionalIds.length === 0) return mapa;
    const [servicios, municipios] = await Promise.all([
      ejecutor.filas<ServicioProfesionalDto & { profesionalId: string }>(
        `SELECT s.profesional_id, s.id, s.nombre, s.descripcion, s.precio, s.unidad
           FROM servicios s
          WHERE s.profesional_id = ANY($1::uuid[]) AND s.activo
          ORDER BY s.profesional_id, s.orden, s.created_at, s.id`,
        [profesionalIds],
      ),
      ejecutor.filas<{ profesionalId: string; municipioId: string; nombre: string }>(
        `SELECT pm.profesional_id, m.id AS municipio_id, m.nombre
           FROM profesional_municipios pm JOIN municipios m ON m.id = pm.municipio_id
          WHERE pm.profesional_id = ANY($1::uuid[])
          ORDER BY pm.profesional_id, unaccent(lower(m.nombre)), m.id`,
        [profesionalIds],
      ),
    ]);
    for (const id of profesionalIds) mapa.set(id, { servicios: [], municipiosAtencion: [], municipiosAtencionIds: [] });
    for (const { profesionalId, ...servicio } of servicios) mapa.get(profesionalId)?.servicios.push(servicio);
    for (const m of municipios) {
      const hijos = mapa.get(m.profesionalId);
      hijos?.municipiosAtencionIds.push(m.municipioId);
      hijos?.municipiosAtencion.push(m.nombre);
    }
    return mapa;
  }

  // ───────────── cuenta y ficha propia (E2, E3) ─────────────

  /** Estado actual de la cuenta. Con `bloquear`, `FOR SHARE`: una baja de rol o desactivación concurrente espera. */
  async cuenta(usuarioId: string, ejecutor: Consulta = this.db, bloquear = false): Promise<CuentaUsuario | undefined> {
    return ejecutor.fila<CuentaUsuario>(
      `SELECT u.activo,
              EXISTS (SELECT 1 FROM usuarios_roles ur JOIN roles r ON r.id = ur.rol_id
                       WHERE ur.usuario_id = u.id AND r.codigo = 'profesional') AS es_profesional
         FROM usuarios u
        WHERE u.id = $1::uuid
        ${bloquear ? 'FOR SHARE OF u' : ''}`,
      [usuarioId],
    );
  }

  /**
   * Crea la ficha vacía si el usuario no tiene (idempotente y a prueba de carreras). Municipio y teléfono salen de la cuenta.
   * Devuelve cuántas filas creó (0 si ya existía). La usan E2, E3 y el cambio de rol del administrador (E8).
   */
  asegurarFicha(ejecutor: Consulta, usuarioId: string): Promise<number> {
    return ejecutor.ejecutar(
      `INSERT INTO profesionales (usuario_id, municipio_id, telefono)
       SELECT u.id, u.municipio_id, btrim(u.telefono) FROM usuarios u WHERE u.id = $1::uuid
       ON CONFLICT (usuario_id) DO NOTHING`,
      [usuarioId],
    );
  }

  /** E8: el usuario deja de ser profesional. La ficha se conserva pero pierde la verificación. */
  quitarVerificacion(ejecutor: Consulta, usuarioId: string): Promise<number> {
    return ejecutor.ejecutar(
      'UPDATE profesionales SET verificado = false, verificado_en = NULL WHERE usuario_id = $1::uuid AND verificado',
      [usuarioId],
    );
  }

  /** Bloquea la ficha propia hasta el final de la transacción. */
  async bloquearPropia(tx: Consulta, usuarioId: string): Promise<{ id: string } | undefined> {
    return tx.fila<{ id: string }>('SELECT p.id FROM profesionales p WHERE p.usuario_id = $1::uuid FOR UPDATE OF p', [
      usuarioId,
    ]);
  }

  /** La ficha propia con todo lo que ve su dueño. `undefined` si no existe (el servicio la crea antes de leer). */
  async perfilDe(usuarioId: string, ejecutor: Consulta = this.db): Promise<PerfilProfesionalDto | undefined> {
    const fila = await ejecutor.fila<FilaFicha>(
      `SELECT ${COLUMNAS_FICHA}, p.telefono, u.email ${DESDE_FICHA} WHERE p.usuario_id = $1::uuid`,
      [usuarioId],
    );
    if (!fila) return undefined;
    const [hijos, porCanal] = await Promise.all([
      this.hijosDe([fila.id], ejecutor),
      this.contactosPorCanal(fila.id, ejecutor),
    ]);
    return armarPerfil(fila, hijos.get(fila.id) ?? SIN_HIJOS, porCanal);
  }

  /** Contactos de los últimos 30 días corridos por canal (los canales sin eventos valen 0). */
  async contactosPorCanal(profesionalId: string, ejecutor: Consulta = this.db): Promise<Record<CanalContacto, number>> {
    const filas = await ejecutor.filas<{ canal: CanalContacto; n: number }>(
      `SELECT canal, count(*) AS n FROM profesional_contactos
        WHERE profesional_id = $1::uuid AND created_at >= now() - interval '30 days'
        GROUP BY canal`,
      [profesionalId],
    );
    const conteo = contactosVacios();
    for (const f of filas) conteo[f.canal] = f.n;
    return conteo;
  }

  /** De los ids dados, cuáles existen en el catálogo de municipios. */
  async municipiosExistentes(ids: string[], ejecutor: Consulta): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const filas = await ejecutor.filas<{ id: string }>('SELECT id FROM municipios WHERE id = ANY($1::uuid[])', [ids]);
    return new Set(filas.map((f) => f.id));
  }

  /** Ids (de la lista dada) de servicios que pertenecen a OTRO profesional. */
  async serviciosAjenos(tx: Consulta, profesionalId: string, ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const filas = await tx.filas<{ id: string }>(
      'SELECT id FROM servicios WHERE id = ANY($2::uuid[]) AND profesional_id <> $1::uuid',
      [profesionalId, ids],
    );
    return new Set(filas.map((f) => f.id));
  }

  /**
   * Escribe la ficha ya validada: datos, municipios de atención y servicios (upsert por id + baja lógica). Va dentro de la
   * transacción del PUT, con la ficha bloqueada. Deja `ficha_completa = true`: todo lo que pasa `validarFicha` es completo.
   */
  async guardarFicha(
    tx: Consulta,
    profesionalId: string,
    ficha: FichaEntrada,
    servicios: ServicioParaGuardar[],
  ): Promise<void> {
    const d = ficha.disponibilidad;
    await tx.ejecutar(
      `UPDATE profesionales
          SET titulo = $2, especialidad_codigo = $3, enfoques = $4::text[], descripcion = $5, experiencia_anios = $6,
              municipio_id = $7::uuid, tarifa_consulta = $8, telefono = $9, dias_atencion = $10::text[],
              hora_inicio = $11::time, hora_fin = $12::time, recibe_consultas = $13, modalidades = $14::text[],
              foto = CASE WHEN $15::boolean THEN $16::text ELSE foto END,
              ficha_completa = true
        WHERE id = $1::uuid`,
      [
        profesionalId,
        ficha.titulo,
        ficha.especialidad,
        ficha.enfoques,
        ficha.descripcion,
        ficha.experienciaAnios,
        ficha.municipioId,
        ficha.tarifaConsulta,
        ficha.telefono,
        d.dias,
        d.horaInicio,
        d.horaFin,
        d.recibeConsultas,
        d.modalidades,
        // `foto` ausente = no cambia; `null` = la quita; texto = la reemplaza.
        ficha.foto !== undefined,
        ficha.foto ?? null,
      ],
    );

    await tx.ejecutar(
      'DELETE FROM profesional_municipios WHERE profesional_id = $1::uuid AND NOT (municipio_id = ANY($2::uuid[]))',
      [profesionalId, ficha.municipiosAtencionIds],
    );
    await tx.ejecutar(
      `INSERT INTO profesional_municipios (profesional_id, municipio_id)
       SELECT $1::uuid, unnest($2::uuid[]) ON CONFLICT (profesional_id, municipio_id) DO NOTHING`,
      [profesionalId, ficha.municipiosAtencionIds],
    );

    // Servicios: upsert por id (conserva los ids de los que ya existían) y baja lógica de los que ya no llegan.
    await tx.ejecutar(
      `INSERT INTO servicios (id, profesional_id, nombre, descripcion, precio, unidad, orden, modalidad, activo)
       SELECT t.id, $1::uuid, t.nombre, t.descripcion, t.precio, t.unidad, t.orden, $8::text, true
         FROM unnest($2::uuid[], $3::text[], $4::text[], $5::numeric[], $6::text[], $7::smallint[])
              AS t(id, nombre, descripcion, precio, unidad, orden)
       ON CONFLICT (id) DO UPDATE
          SET nombre = EXCLUDED.nombre, descripcion = EXCLUDED.descripcion, precio = EXCLUDED.precio,
              unidad = EXCLUDED.unidad, orden = EXCLUDED.orden, activo = true
        WHERE servicios.profesional_id = EXCLUDED.profesional_id`,
      [
        profesionalId,
        servicios.map((s) => s.id),
        servicios.map((s) => s.nombre),
        servicios.map((s) => s.descripcion),
        servicios.map((s) => s.precio),
        servicios.map((s) => s.unidad),
        servicios.map((_, i) => i),
        modalidadDeServicioNuevo(d.modalidades),
      ],
    );
    await tx.ejecutar(
      'UPDATE servicios SET activo = false WHERE profesional_id = $1::uuid AND activo AND id <> ALL($2::uuid[])',
      [profesionalId, servicios.map((s) => s.id)],
    );
  }

  // ───────────── contactos (E4) ─────────────

  /** La ficha SOLO si hoy está publicada (las cinco condiciones del directorio). */
  async fichaPublicada(id: string, ejecutor: Consulta): Promise<FichaContactable | undefined> {
    return ejecutor.fila<FichaContactable>(
      `SELECT p.id, p.usuario_id, p.recibe_consultas FROM profesionales p JOIN usuarios u ON u.id = p.usuario_id
        WHERE p.id = $1::uuid AND ${SQL_PUBLICADA}`,
      [id],
    );
  }

  /**
   * Inserta el evento salvo que el mismo usuario ya haya registrado el mismo canal para el mismo profesional en la última
   * hora (deduplicación transparente). El candado consultivo evita que dos peticiones simultáneas se salten la comprobación.
   * Devuelve `true` si insertó.
   */
  async registrarContacto(
    tx: Consulta,
    profesionalId: string,
    usuarioId: string,
    canal: CanalContacto,
  ): Promise<boolean> {
    await tx.ejecutar('SELECT pg_advisory_xact_lock($1::int, hashtext($2::text))', [
      LLAVE_CONTACTOS,
      `${profesionalId}:${usuarioId}:${canal}`,
    ]);
    const insertadas = await tx.ejecutar(
      `INSERT INTO profesional_contactos (profesional_id, usuario_id, canal)
       SELECT $1::uuid, $2::uuid, $3::text
        WHERE NOT EXISTS (SELECT 1 FROM profesional_contactos c
                           WHERE c.profesional_id = $1::uuid AND c.usuario_id = $2::uuid AND c.canal = $3::text
                             AND c.created_at > now() - interval '1 hour')`,
      [profesionalId, usuarioId, canal],
    );
    return insertadas > 0;
  }
}
