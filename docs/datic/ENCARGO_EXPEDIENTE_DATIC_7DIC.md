# Encargo: expediente técnico para DATIC y guía de presentación (Erika, 7-dic-2026)

Registro del encargo de Erika Yovanna Torres Valencia, recibido el lunes 7-dic-2026 a la 1:21 a. m. Cita con DATIC:
viernes 11-dic-2026. Plazo: todo listo el **jueves 10-dic-2026 en la noche**. Inicio: mañana del 7-dic-2026.

## Entregable 1 · Expediente técnico para DATIC (`docs/datic/`)

1. `RESUMEN_EJECUTIVO.md`: una página; problema, usuarios, estado, tecnologías y qué se necesita para migrar.
2. `ARQUITECTURA.md`: diagrama Mermaid (usuario, navegador/PWA, frontend, Supabase: base, autenticación y
   almacenamiento, hosting y servicios externos); stack con versiones exactas y por qué; carpetas; flujo de una petición
   de principio a fin (p. ej. registrar un requerimiento).
3. `MODELO_DE_DATOS.md`: diagrama entidad-relación en Mermaid; cada tabla con campos, tipos, obligatoriedad, llaves y
   descripción; índices, triggers, funciones y vistas.
4. `SEGURIDAD.md`: autenticación (método, sesiones, recuperación); roles y matriz de permisos; RLS por tabla; Storage;
   llaves y variables de entorno; auditoría; validaciones y ataques comunes (inyección SQL, XSS, CSRF, acceso no
   autorizado), cubierto y no cubierto; resultado de `npm audit` y de los advisors de seguridad de Supabase; Ley 1581
   de 2012 (qué datos personales se guardan y cómo se protegen).
5. `FUNCIONALIDADES.md`: cada módulo y función, por rol, con el flujo de uso.
6. `INSTALACION_Y_MIGRACION.md`: requisitos, instalación desde cero, variables de entorno (sin valores), Docker,
   Supabase autoalojado, migración segura de los datos, respaldos y rotación de llaves.
7. `CALIDAD_Y_PRUEBAS.md`: pruebas y cobertura, herramientas de calidad, cómo ejecutar las pruebas.
8. `LIMITACIONES_Y_PENDIENTES.md`: fallas conocidas, deuda técnica y mejoras, priorizadas (Crítica, Alta, Media) con
   estimación de esfuerzo.
9. `PREGUNTAS_FRECUENTES_TI.md`: 30 preguntas probables de TI de una entidad pública (seguridad, escalabilidad,
   respaldos, soporte, licencias, dependencia de proveedores, costos, mantenimiento, integración, directorio activo...),
   con respuesta basada en el código real.

PDF final con portada, índice y numeración: «Control de Entes - Documentación técnica para DATIC», Alcaldía de
Santiago de Cali, Oficina de la Secretaría Privada, diciembre de 2026.

## Entregable 2 · Guía de presentación para Erika (`docs/presentacion/`; no es para DATIC)

1. `GUION_PRESENTACION.md`: 10 minutos, lenguaje sencillo, primera persona: por qué nació (seguimiento en Excel);
   demostración en vivo paso a paso (qué pantalla, qué clic, qué decir); resultados del piloto; cómo está construida
   (4-5 frases); seguridad (4-5 frases); qué entrega y qué necesita de DATIC.
2. `EXPLICACION_SENCILLA.md`: cada concepto técnico con una analogía cotidiana y la frase exacta para responder.
3. `PREGUNTAS_DIFICILES.md`: 20 preguntas difíciles, con respuesta corta y segura y dónde está la respuesta técnica.
4. `FRASES_DE_APOYO.md`: frases para remitir al documento o comprometerse a responder después.
5. `CHULETA.md`: una página con los datos clave.

## Regla más importante (de Erika)

Todo verificado en el código, la base o la configuración real, con el archivo o la tabla al lado. Nada inventado. Lo que
no está o está a medias se dice en limitaciones: «prefiero mostrar una debilidad honesta que una afirmación falsa».
Verificación final documento por documento y lista de datos que Erika debe completar (p. ej. cifras del piloto).

## Notas de Claude al recibir el encargo (por verificar al construir)

- El encargo menciona Vercel: la app se publica en **GitHub Pages** (`.github/workflows/publicar.yml`,
  `scripts/publicar-pages.mjs`); no se usa Vercel. Se documenta lo real.
- «Piloto con Control Interno» y sus cifras: se verifican antes de escribirlos; lo que no esté en el sistema va a la
  lista de datos que completa Erika.
- Ya existen y se reutilizan sin duplicar: `docs/datic/DOCUMENTO_DATIC.md`, `PRESENTACION_DATIC.md`,
  `MATRIZ_PERMISOS_ROLES.md`, `REGISTRO_AGENTES.md`, la auditoría completa del 7-dic (PR #106), `docs/ENTREGA_DATIC.md`,
  `docs/SEGURIDAD.md`, y `docs/ARQUITECTURA.md` y `docs/MODELO_DE_DATOS.md` (desactualizados según la auditoría).
- Usuarios de prueba: solo las cuentas ficticias de la demo, sin contraseñas en los documentos.
