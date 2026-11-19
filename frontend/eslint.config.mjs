import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import prettierConfig from 'eslint-config-prettier';

const eslintConfig = [
  {
    ignores: ['.next/**', 'node_modules/**', 'next-env.d.ts'],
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
