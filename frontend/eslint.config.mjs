import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import prettierConfig from 'eslint-config-prettier';

const eslintConfig = [
  {
    // Tests follow the conventions of the backend they come from (not linted there either).
    ignores: ['.next/**', 'node_modules/**', 'next-env.d.ts', '**/__tests__/**', 'test/**'],
  },
  ...nextCoreWebVitals,
  prettierConfig,
  {
    rules: {
      'prefer-const': 'error',
      'no-console': ['warn', { allow: ['warn'] }],
    },
  },
];

export default eslintConfig;
