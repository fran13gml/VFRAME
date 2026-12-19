"use client";
/**
 * Formulario de entrada (ENTRADA-Y-NAVEGACION.md §3): usuario (que se puede recordar en este navegador) y contraseña
 * (con «mostrar»); después, si hace falta, el rol y la empresa. Solo se recuerda el NOMBRE de usuario, nunca la clave.
 */
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { entrar, type EstadoEntrada } from "@/app/entrar/acciones";
import { normalizar } from "@velneo-builder/modelo";

export function FormularioEntrada({ volver, app }: { volver: string; app: string }) {
  const [estado, enviar, pendiente] = useActionState<EstadoEntrada, FormData>(entrar, null);
  const clave = `vframe:usuario:${app}`;
  const [recordado, setRecordado] = useState<string | null>(null);
  const [recordar, setRecordar] = useState(false);
  const [ver, setVer] = useState(false);
  const usuarioRef = useRef<HTMLInputElement>(null);
  const claveRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let u: string | null = null;
    try {
      u = localStorage.getItem(clave);
    } catch {
      /* navegador sin almacenamiento: no se recuerda */
    }
    setRecordado(u);
    setRecordar(!!u);
    if (u && usuarioRef.current && !usuarioRef.current.value) {
      usuarioRef.current.value = u;
      claveRef.current?.focus();
    }
  }, [clave]);

  const alEnviar = () => {
    const u = usuarioRef.current?.value.trim() ?? "";
    try {
      if (recordar && u) localStorage.setItem(clave, u);
      else localStorage.removeItem(clave);
    } catch {
      /* sin almacenamiento */
    }
  };

  if (estado?.paso === "rol") {
    return (
      <form action={enviar} className="entrada-form" aria-busy={pendiente}>
        <p>¿Con qué rol quieres entrar?</p>
        <input type="hidden" name="volver" value={volver} />
        {estado.roles.map((r) => (
          <button key={r.id} type="submit" name="rol" value={r.id} className="boton" disabled={pendiente}>
            {r.nombre}
          </button>
        ))}
        {pendiente && <p className="entrada-preparando">Preparando…</p>}
      </form>
    );
  }

  if (estado?.paso === "empresa") return <ElegirEmpresa estado={estado} enviar={enviar} pendiente={pendiente} volver={volver} />;

  const usuarioPrevio = estado?.paso === "credenciales" ? estado.usuario : undefined;
  return (
    <form action={enviar} onSubmit={alEnviar} className="entrada-form" aria-busy={pendiente}>
      <input type="hidden" name="volver" value={volver} />
      <label>
        Usuario
        <input ref={usuarioRef} name="usuario" autoComplete="username" required autoFocus={!recordado} defaultValue={usuarioPrevio ?? ""} autoCapitalize="none" spellCheck={false} />
      </label>
      <label>
        Contraseña
        <span className="entrada-clave">
          <input ref={claveRef} name="clave" type={ver ? "text" : "password"} autoComplete="current-password" required autoFocus={!!recordado} />
          <button type="button" className="enlace" onClick={() => setVer((v) => !v)} aria-pressed={ver} aria-label={ver ? "Ocultar la contraseña" : "Mostrar la contraseña"}>
            {ver ? "Ocultar" : "Mostrar"}
          </button>
        </span>
      </label>
      <label className="entrada-recordar">
        <input type="checkbox" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} /> Recordar mi usuario en este equipo
      </label>
      {estado?.mensaje && (
        <div className="aviso aviso-error" role="alert">
          {estado.mensaje}
        </div>
      )}
      <button type="submit" className="boton" disabled={pendiente}>
        {pendiente ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}

function ElegirEmpresa({ estado, enviar, pendiente, volver }: { estado: Extract<EstadoEntrada, { paso: "empresa" }>; enviar: (d: FormData) => void; pendiente: boolean; volver: string }) {
  const [filtro, setFiltro] = useState("");
  const visibles = useMemo(() => estado.empresas.filter((e) => !filtro || normalizar(`${e.id} ${e.nombre}`).includes(normalizar(filtro))), [estado.empresas, filtro]);
  const conBuscador = estado.empresas.length > 6;
  return (
    <form action={enviar} className="entrada-form" aria-busy={pendiente}>
      <p>¿En qué empresa vas a trabajar?</p>
      <input type="hidden" name="volver" value={volver} />
      {conBuscador && <input type="search" placeholder="Buscar empresa" value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Buscar empresa" autoFocus />}
      <div className="entrada-empresas" role="list">
        {visibles.map((e) => (
          <button key={e.id} type="submit" name="empresa" value={e.id} className={`boton${e.id === estado.ultima ? "" : " boton-secundario"}`} disabled={pendiente} autoFocus={!conBuscador && e.id === estado.ultima} role="listitem">
            {e.nombre}
            {e.id === estado.ultima && <small> · la última</small>}
          </button>
        ))}
        {visibles.length === 0 && <p className="vacio">Ninguna empresa con «{filtro}»</p>}
      </div>
      {estado.mensaje && (
        <div className="aviso aviso-error" role="alert">
          {estado.mensaje}
        </div>
      )}
      {pendiente && <p className="entrada-preparando">Preparando la empresa…</p>}
    </form>
  );
}
