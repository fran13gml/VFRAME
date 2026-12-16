/**
 * Esqueletos mientras llegan los datos (AUDITORIA-PROPUESTAS §1). Aparecen con un pequeño retraso (CSS): en las
 * páginas rápidas no se llegan a ver y no hay parpadeo; en las lentas, el usuario ve la forma de lo que viene.
 */
export function EsqueletoPagina() {
  return (
    <div className="vf-esqueleto-pagina" aria-busy="true" aria-label="Cargando">
      <div className="vf-esqueleto vf-esqueleto-titulo" />
      <div className="vf-esqueleto vf-esqueleto-barra" />
      <div className="vf-esqueleto vf-esqueleto-bloque" />
    </div>
  );
}

/** Hueco de un componente que tarda (indicador, gráfico, líneas) mientras el resto de la página ya se ve. */
export function EsqueletoComponente({ tipo, alto }: { tipo: string; alto?: number | undefined }) {
  return <div className={`vf-esqueleto vf-esqueleto-${tipo}`} style={alto ? { minHeight: alto } : undefined} aria-busy="true" aria-label="Cargando" />;
}
