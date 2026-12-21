-- Esquema de la app de stock de filtros.
-- RLS activado y sin políticas: nadie puede leer ni escribir desde el navegador
-- con la clave pública. Solo la función "api" (conexión del servidor) accede.

create table if not exists usuarios (
  codigo text primary key,
  nombre text not null,
  clave text not null check (clave ~ '^[0-9]{4}$'),
  activo boolean not null default true,
  intentos_fallidos integer not null default 0,
  bloqueado_hasta timestamptz
);

create table if not exists filtros (
  n bigint generated always as identity,
  id text primary key,
  codigo text not null,
  tipo text not null,
  marca text not null,
  cantidad integer not null default 0 check (cantidad >= 0),
  minimo integer not null default 1 check (minimo >= 0),
  borrado boolean not null default false,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);

create table if not exists movimientos (
  n bigint generated always as identity,
  id text primary key,
  fecha timestamptz not null default now(),
  usuario text not null,
  filtro_id text not null references filtros(id),
  tipo text not null check (tipo in ('alta','ingreso','uso','ajuste','correccion','deshacer','borrado')),
  cantidad integer not null default 0,
  motivo text not null default '',
  detalle text not null default '',
  deshecho_por text
);
create index if not exists movimientos_fecha on movimientos (fecha);

create table if not exists sesiones (
  token text primary key,
  usuario text not null,
  vence timestamptz not null
);

alter table usuarios enable row level security;
alter table filtros enable row level security;
alter table movimientos enable row level security;
alter table sesiones enable row level security;
