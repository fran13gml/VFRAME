/** Ids de app: válidos en cualquier almacén y, en modo ficheros, nunca una ruta que salga de la carpeta de trabajo. */
export const ID_APP = /^[a-z0-9][a-z0-9-]*$/;
export function idAppValido(id: string): string {
  if (!ID_APP.test(id)) throw new Error(`Identificador de app no válido: «${id}»`);
  return id;
}
