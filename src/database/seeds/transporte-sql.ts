/**
 * Genera el SQL de la migración `0109_transporte_datos_demo` a partir del dataset de Transporte (`seeds/data/transporte.json`,
 * copia idéntica del que usa el mock del front). Funciones puras y determinísticas: el mismo JSON da el mismo archivo, byte a
 * byte (`datos-transporte.spec.ts` lo comprueba). La CLI que escribe los archivos es `cli/generar-sql-transporte.ts`
 * (`npm run db:sql-transporte`).
 *
 * Qué hace, sobre los 5 transportadores de la 0100 (por id):
 *   - completa su perfil público (tipo de vehículo, descripción, teléfono, WhatsApp, foto y verificación) SOLO si aún no lo
 *     tiene (`vehiculo IS NULL`): un perfil que el transportador ya editó no se pisa;
 *   - agrega sus zonas de servicio (sin duplicar) y algunas solicitudes de flete con fechas relativas al día de migrar.
 *
 * El `.down` borra por id las solicitudes, quita solo las zonas de la demostración y deja vacío el perfil público únicamente
 * si su descripción sigue siendo la de la demostración. Nunca borra transportadores (son de la 0100).
 */

export interface DepartamentoDemo {
  id: string;
  nombre: string;
  codigoDane: string;
}

export interface MunicipioDemo {
  id: string;
  departamentoId: string;
  nombre: string;
  codigoDane: string;
  lat: number;
  lng: number;
}

export interface ZonaDemo {
  departamentoId: string;
  /** `null` = todo el departamento. */
  municipioId: string | null;
}

export interface TransportadorDemo {
  id: string;
  usuarioId: string;
  email: string;
  nombre: string;
  slug: string;
  vehiculo: string;
  vehiculoDetalle: string;
  capacidadKg: number;
  placa: string;
  municipioBaseId: string;
  descripcion: string;
  telefono: string | null;
  whatsapp: string | null;
  foto: string | null;
  /** Días desde la verificación; `null` = sin verificar. */
  verificadoHaceDias: number | null;
  creadoEn: string;
  zonas: ZonaDemo[];
}

export interface SolicitudDemo {
  id: string;
  transportadorId: string;
  nombre: string;
  telefono: string;
  origenMunicipioId: string;
  destinoMunicipioId: string;
  /** Día del viaje relativo a hoy (negativo = ya pasó). */
  fechaEnDias: number;
  tipoCarga: string;
  pesoKg: number | null;
  notas: string;
  estado: 'nueva' | 'atendida' | 'descartada';
  notaInterna: string;
  /** Horas desde que se envió. */
  haceHoras: number;
  /** Horas que tardó en atenderse (o descartarse) desde que se envió; `null` si sigue nueva. */
  atendidaHorasDespues: number | null;
}

export interface UsuarioMockDemo {
  id: string;
  nombre: string;
  email: string;
  telefono: string;
  roles: string[];
  municipioId: string;
  finca: string;
  activo: boolean;
  creadoEn: string;
  ultimoAcceso: string;
  password: string;
}

export interface DatosTransporte {
  _leeme: string;
  geografia: { departamentos: DepartamentoDemo[]; municipios: MunicipioDemo[] };
  usuariosMock: UsuarioMockDemo[];
  transportadores: TransportadorDemo[];
  solicitudes: SolicitudDemo[];
}

const q = (valor: string): string => `'${valor.replaceAll("'", "''")}'`;
const qn = (valor: string | null): string => (valor === null ? 'NULL' : q(valor));
const n = (valor: number | null): string => (valor === null ? 'NULL' : String(valor));
const filas = (items: readonly string[]): string => items.map((f) => `  (${f})`).join(',\n');
const porId = <T extends { id: string }>(items: readonly T[]): T[] => items.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

const ENCABEZADO = (titulo: string, resumen: string): string => `-- =============================================================================
-- Zu Agro · ${titulo}
-- =============================================================================
-- ARCHIVO GENERADO: no lo edites a mano. Se regenera con «npm run db:sql-transporte» desde
-- src/database/seeds/data/transporte.json (copia idéntica en el mock de zuu-front). Una prueba exige que esté al día.
-- ${resumen}
-- Migración de datos de demostración: con INCLUIR_DATOS_DEMO=false el migrador la omite.
-- Corre dentro de la transacción del migrador: no lleva BEGIN/COMMIT.
-- =============================================================================
`;

/** Pares (transportador, departamento, municipio) de las zonas, en un orden estable. */
function zonasDe(d: DatosTransporte): [string, string, string | null][] {
  return porId(d.transportadores).flatMap((t) =>
    t.zonas.map((z): [string, string, string | null] => [t.id, z.departamentoId, z.municipioId]),
  );
}

export function construirSqlTransporte(d: DatosTransporte): { up: string; down: string } {
  const transportadores = porId(d.transportadores);
  const solicitudes = porId(d.solicitudes);
  const zonas = zonasDe(d);

  const perfiles = transportadores.map(
    (t) => `UPDATE transportadores
   SET vehiculo = ${q(t.vehiculo)},
       descripcion = ${q(t.descripcion)},
       telefono = ${qn(t.telefono)},
       whatsapp = ${qn(t.whatsapp)},
       foto = ${qn(t.foto)},
       verificado = ${t.verificadoHaceDias === null ? 'false' : 'true'},
       verificado_en = ${t.verificadoHaceDias === null ? 'NULL' : `now() - make_interval(days => ${t.verificadoHaceDias})`}
 WHERE id = ${q(t.id)}::uuid AND vehiculo IS NULL; -- ${t.nombre}`,
  );

  const up = `${ENCABEZADO(
    'Migración 0109 · Transporte: perfiles, zonas y solicitudes de demostración',
    `Completa el perfil público de los ${transportadores.length} transportadores de la 0100, agrega ${zonas.length} zonas y ${solicitudes.length} solicitudes de flete.`,
  )}
-- -----------------------------------------------------------------------------
-- 1. Perfil público (solo si el transportador todavía no lo llenó)
-- -----------------------------------------------------------------------------

${perfiles.join('\n\n')}

-- -----------------------------------------------------------------------------
-- 2. Zonas de servicio (municipio NULL = todo el departamento). Omite lo que no exista y no duplica.
-- -----------------------------------------------------------------------------

INSERT INTO transportador_zonas (transportador_id, departamento_id, municipio_id)
SELECT t.id, dp.id, m.id
  FROM (VALUES
${filas(zonas.map(([t, dep, mun]) => `${q(t)}, ${q(dep)}, ${qn(mun)}`))}
       ) AS v(transportador_id, departamento_id, municipio_id)
  JOIN transportadores t ON t.id = v.transportador_id::uuid
  JOIN departamentos dp ON dp.id = v.departamento_id::uuid
  LEFT JOIN municipios m ON m.id = v.municipio_id::uuid AND m.departamento_id = dp.id
 WHERE v.municipio_id IS NULL OR m.id IS NOT NULL
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Solicitudes de flete (fechas relativas a hoy, día de America/Bogota)
-- -----------------------------------------------------------------------------

INSERT INTO flete_solicitudes (id, transportador_id, nombre, telefono, origen_municipio_id, destino_municipio_id, fecha,
                               tipo_carga, peso_kg, notas, acepta_datos, estado, nota_interna, atendida_en, created_at, updated_at)
SELECT v.id::uuid, t.id, v.nombre, v.telefono, o.id, de.id,
       (now() AT TIME ZONE 'America/Bogota')::date + v.fecha_en_dias,
       v.tipo_carga, v.peso_kg, v.notas, true, v.estado, v.nota_interna,
       CASE WHEN v.atendida_horas IS NULL THEN NULL
            ELSE now() - make_interval(hours => v.hace_horas) + make_interval(hours => v.atendida_horas) END,
       now() - make_interval(hours => v.hace_horas),
       now() - make_interval(hours => v.hace_horas) + make_interval(hours => COALESCE(v.atendida_horas, 0))
  FROM (VALUES
${filas(
  solicitudes.map(
    (s) =>
      `${q(s.id)}, ${q(s.transportadorId)}, ${q(s.nombre)}, ${q(s.telefono)}, ${q(s.origenMunicipioId)}, ${q(s.destinoMunicipioId)}, ${s.fechaEnDias}, ${q(s.tipoCarga)}, ${n(s.pesoKg)}::integer, ${q(s.notas)}, ${q(s.estado)}, ${q(s.notaInterna)}, ${s.haceHoras}, ${n(s.atendidaHorasDespues)}::integer`,
  ),
)}
       ) AS v(id, transportador_id, nombre, telefono, origen, destino, fecha_en_dias, tipo_carga, peso_kg, notas, estado,
              nota_interna, hace_horas, atendida_horas)
  JOIN transportadores t ON t.id = v.transportador_id::uuid
  JOIN municipios o ON o.id = v.origen::uuid
  JOIN municipios de ON de.id = v.destino::uuid
ON CONFLICT (id) DO NOTHING;
`;

  const down = `${ENCABEZADO(
    'Reversión de la migración 0109 · Transporte: datos de demostración',
    'Borra por id las solicitudes de la demostración, quita sus zonas y vacía el perfil público que siga igual al de la demostración.',
  )}
DELETE FROM flete_solicitudes WHERE id IN (
${solicitudes.map((s) => `  ${q(s.id)}`).join(',\n')}
);

DELETE FROM transportador_zonas z
 USING (VALUES
${filas(zonas.map(([t, dep, mun]) => `${q(t)}, ${q(dep)}, ${qn(mun)}`))}
       ) AS v(transportador_id, departamento_id, municipio_id)
 WHERE z.transportador_id = v.transportador_id::uuid
   AND z.departamento_id = v.departamento_id::uuid
   AND z.municipio_id IS NOT DISTINCT FROM v.municipio_id::uuid;

UPDATE transportadores t
   SET vehiculo = NULL, descripcion = '', telefono = NULL, whatsapp = NULL, foto = NULL, verificado = false, verificado_en = NULL
  FROM (VALUES
${filas(transportadores.map((t) => `${q(t.id)}, ${q(t.descripcion)}`))}
       ) AS v(id, descripcion)
 WHERE t.id = v.id::uuid AND t.descripcion = v.descripcion;
`;

  return { up, down };
}
