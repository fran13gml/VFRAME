# App de pruebas de punta a punta

Caso de prueba del framework (no es una app de negocio). Una página por funcionalidad (rejilla, ficha, controles, pestañas, formularios reutilizables, pasos, líneas, gráficos, tarjetas, cuadro de mando) sobre la tabla `ART_M` del simulador de Velneo (`pruebas/simulador`).

La usan las pruebas de `pruebas/e2e` (`npm run e2e`): se copia a una carpeta temporal en cada ejecución, así que se puede modificar sin miedo. La conexión (`VELNEO_URL`, `VELNEO_KEY`) la pone el lanzador de las pruebas, apuntando al simulador. Aquí no hay `.env`.
