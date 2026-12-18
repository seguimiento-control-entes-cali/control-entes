// ESLint del frontend 3.0. Fronteras entre capas: docs/migracion/README.md §7.1.
//   features/                     → dominio/, datos/contratos, shared/   (nunca supabase-js ni datos/supabase)
//   datos/supabase/, datos/demo/  → datos/contratos, dominio/
//   datos/api/ (backend, B-50)    → datos/contratos, dominio/          (nunca supabase-js)
//   dominio/                      → nada (TypeScript puro: sin React, sin navegador, sin datos)
//   shared/                       → shared/ (sin features/)
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import boundaries from 'eslint-plugin-boundaries';
import globals from 'globals';

// Fronteras entre capas: de cada capa (clave) solo se puede importar de las capas de su lista; todo lo
// demás está prohibido (default: 'disallow').
const FRONTERAS = {
  main: ['app', 'styles'],
  app: ['app', 'features', 'shared', 'config', 'datos-entrada', 'contratos', 'dominio', 'styles'],
  features: ['features', 'dominio', 'contratos', 'shared'],
  'datos-entrada': ['contratos', 'datos-supabase', 'datos-demo', 'datos-api', 'config'],
  'datos-supabase': ['datos-supabase', 'contratos', 'dominio'],
  'datos-demo': ['datos-demo', 'contratos', 'dominio'],
  'datos-api': ['datos-api', 'contratos', 'dominio'],
  contratos: ['contratos', 'dominio'],
  dominio: ['dominio'],
  shared: ['shared', 'styles'],
  config: ['config']
};
const capa = type => ({ element: { type } });

const NAVEGADOR = ['window', 'document', 'localStorage', 'sessionStorage', 'navigator', 'location', 'fetch'];

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.strict],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, boundaries },
    settings: {
      // El segundo resolvedor entiende las importaciones de Vite con ?url, ?inline o ?raw (ver el archivo).
      'import/resolver': {
        node: { extensions: ['.ts', '.tsx', '.js'] },
        './scripts/eslint-resolver-vite-consulta.cjs': {}
      },
      'boundaries/include': ['src/**/*'],
      // main y datos-entrada son UN archivo cada uno. La 7 depreca `mode` (pide `partialMatch: false`),
      // pero `partialMatch: false` trata el patrón como carpeta (le agrega /**/*) y no reconoce un archivo
      // suelto; por eso se conserva `mode: 'full'`, que la 7 mantiene por compatibilidad (avisa al correr).
      'boundaries/elements': [
        { type: 'main', pattern: 'src/main.tsx', mode: 'full' },
        { type: 'datos-entrada', pattern: 'src/datos/index.ts', mode: 'full' },
        { type: 'contratos', pattern: 'src/datos/contratos' },
        { type: 'datos-supabase', pattern: 'src/datos/supabase' },
        { type: 'datos-demo', pattern: 'src/datos/demo' },
        { type: 'datos-api', pattern: 'src/datos/api' },
        { type: 'app', pattern: 'src/app' },
        { type: 'config', pattern: 'src/config' },
        { type: 'dominio', pattern: 'src/dominio' },
        { type: 'features', pattern: 'src/features' },
        { type: 'shared', pattern: 'src/shared' },
        { type: 'styles', pattern: 'src/styles' }
      ]
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'error',
      // Nombres y formato de eslint-plugin-boundaries 7 (guía v6→v7: no-unknown → no-unknown-dependencies,
      // element-types → dependencies, rules → policies, selectores { element: { type } } dentro de from/to,
      // plantillas {{…}}). Mismas fronteras que antes de la 7.
      'boundaries/no-unknown-dependencies': 'error',
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          message:
            'La capa "{{from.element.types.[0]}}" no puede importar de "{{to.element.types.[0]}}" (docs/migracion/README.md §7.1)',
          policies: Object.entries(FRONTERAS).map(([desde, hacia]) => ({
            from: capa(desde),
            allow: hacia.map(destino => ({ to: capa(destino) }))
          }))
        }
      ],
      // supabase-js solo dentro de src/datos/supabase/ (D-24)
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: '@supabase/supabase-js', message: 'Solo se importa en src/datos/supabase/ (D-24).' }
          ]
        }
      ]
    }
  },
  {
    files: ['src/datos/supabase/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': 'off' }
  },
  {
    // dominio/: reglas puras, sin React ni objetos del navegador
    files: ['src/dominio/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: '@supabase/supabase-js', message: 'dominio/ es TypeScript puro (plan §7.1).' },
            { name: 'react', message: 'dominio/ es TypeScript puro (plan §7.1).' },
            { name: 'react-dom', message: 'dominio/ es TypeScript puro (plan §7.1).' }
          ]
        }
      ],
      'no-restricted-globals': [
        'error',
        ...NAVEGADOR.map(name => ({ name, message: 'dominio/ no usa el navegador.' }))
      ]
    }
  },
  {
    files: ['vite.config.ts', 'eslint.config.js'],
    languageOptions: { globals: globals.node },
    rules: { 'boundaries/no-unknown-dependencies': 'off', 'boundaries/dependencies': 'off' }
  }
);
