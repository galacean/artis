import galacean from '@galacean/eslint-config';
import browser from '@galacean/eslint-config/browser';
import strict from '@galacean/eslint-config/strict';
import tests from '@galacean/eslint-config/tests';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import { defineConfig, globalIgnores } from 'eslint/config';

const BASE_IGNORES = [
  '**/{node_modules,dist,lib,.history,tmp,.analysis,.plans,coverage,.artifacts}/**',
  '**/*.{js,mjs,cjs}',
  '**/*.d.ts',
  '.aa/',
  '.issues',
  '.claude',
  '.agents',
  'temp',
];

// ESLint selectors use / as a delimiter even inside a regular expression.
const selectorPattern = regex => '/' + regex.source.replaceAll('\\/', '\\x2f') + '/';
const stringMatches = regex => {
  const pattern = selectorPattern(regex);
  return `Literal[value=${pattern}], TemplateElement[value.cooked=${pattern}]`;
};

const source = '**/*.{ts,tsx,js,mjs}';
const shared = `packages/*/src/${source}`;
const daemon = /^(?:@galacean\/artis-agent-daemon|(?:\.\.\/)*apps\/daemon)(?:\/|$)/;
const daemonMessage = 'Inject local capabilities when registering the daemon. Shared packages cannot import it.';
const loadDaemon = {
  selector: [
    `:matches(ImportExpression, TSImportType)[source.value=${selectorPattern(daemon)}]`,
    `CallExpression[callee.name='require'][arguments.0.value=${selectorPattern(daemon)}]`,
  ].join(', '),
  message: daemonMessage,
};
const localAddress = {
  selector: stringMatches(/https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):\d+\b/),
  message: 'Read the service address from the host configuration.',
};
const formatOrigin = {
  selector: `TemplateElement[value.cooked=${selectorPattern(/https?:\/\/$/)}] + TemplateElement[value.cooked=':'][tail=false]`,
  message: 'Use httpOrigin from app-protocol to format a service address.',
};
const connectionVariable = /^(?:VITE_ARTIS_SERVER_URL|ARTIS_(?:WEB_|BACKEND_)?PORT)$/;
const webConnection = {
  selector: [
    `Identifier[name=${selectorPattern(connectionVariable)}]`, stringMatches(connectionVariable),
    ":matches(TemplateLiteral, BinaryExpression[operator='+']) > MemberExpression[object.name='client'][property.name='baseUrl']",
  ].join(', '),
  message: 'Select the connection in shared/api/service-connection.ts and use AppClient or AppTransport.',
};
const webRoute = {
  selector: stringMatches(/\/v1\/[a-z]/),
  message: 'Keep service routes in AppClient or shared/api.',
};

// Flat config replaces rule options. Each scope lists all checks that apply to it.
function serviceSyntax(files, ...checks) {
  return {
    files,
    ignores: ['**/*.{test,spec}.*'],
    rules: { 'no-restricted-syntax': ['error', localAddress, ...checks] },
  };
}

export default defineConfig([
  globalIgnores(BASE_IGNORES),
  galacean,
  browser,
  globalIgnores(['!{site,apps/*,packages/*}/src/**/*.{js,mjs,d.ts}']),
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        project: './tsconfig.json',
        projectService: false,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: [
      '**/web-packages/**/*.{ts,tsx}',
      'apps/web/**/*.{ts,tsx}',
      'site/src/**/*.{ts,tsx}',
      'packages/design-system-ui/**/*.{ts,tsx}',
    ],
    extends: [
      reactHooks.configs['recommended-latest'],
      reactRefresh.configs.vite,
    ],
  },
  {
    ...strict,
    files: ['**/src/**/*.{ts,tsx}'],
  },
  {
    ...tests,
    rules: {
      ...tests.rules,
      'compat/compat': 'off',
    },
  },
  {
    files: [
      '**/web-packages/**/*.{ts,tsx}',
      'apps/web/**/*.{ts,tsx}',
    ],
    rules: {
      'compat/compat': 'off',
      ...tests.rules,
    },
  },
  {
    files: [shared],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ regex: daemon.source, caseSensitive: true, message: daemonMessage }] }],
      'no-restricted-syntax': ['error', loadDaemon],
    },
  },
  serviceSyntax([shared], loadDaemon, formatOrigin),
  serviceSyntax(['packages/app-protocol/src/service-address.ts', 'packages/workspace/src/node/runtime.ts'], loadDaemon),
  serviceSyntax([`site/src/${source}`, `apps/*/src/${source}`], formatOrigin),
  serviceSyntax([`apps/web/src/${source}`], formatOrigin, webConnection, webRoute),
  serviceSyntax([`apps/web/src/shared/api/${source}`], formatOrigin, webConnection),
  serviceSyntax(['apps/web/src/shared/api/service-connection.ts'], formatOrigin),
]);
