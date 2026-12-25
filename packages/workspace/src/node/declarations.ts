import ts from 'typescript';
import { viewTypePattern, projectWork, workProps } from '../index.js';
import type { WorkKind } from '../index.js';
import { WorkspaceError } from '../protocol.js';
import type { Diagnostic } from '../protocol.js';
import { webProject } from './project-files.js';
import { relativePath } from './files.js';

/** Validate the work ID, allowing letters or digits as the first character, with a maximum length of 80 characters. */
export const workIdPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
/** Parse the declared types and properties from the source file. */
export type Declaration = { kind: WorkKind; props: Record<string, string> };

/** Convert the source code to declaration data, perform the same checks as command-line and file listeners, without executing the source code. */
export function parseDeclaration(source: string, workId: string): Declaration {
  const file = `works/${workId}.tsx`;
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const fail = (node: ts.Node, message: string): never => {
    const location = ast.getLineAndCharacterOfPosition(node.getStart(ast));

    throw new WorkspaceError('DECLARATION_INVALID', `${file}:${location.line + 1}:${location.character + 1} ${message}`);
  };
  const diagnostics = (ast as ts.SourceFile & { parseDiagnostics: ts.Diagnostic[] }).parseDiagnostics;

  if (diagnostics.length) { fail(ast, ts.flattenDiagnosticMessageText(diagnostics[0].messageText, '\n')); }
  if (!workIdPattern.test(workId)) { fail(ast, '作品id只允许字母、数字、连字符和下划线，至多80字符。'); }
  if (ast.statements.length !== 1 || !ts.isExportAssignment(ast.statements[0]) || ast.statements[0].isExportEquals) { fail(ast, '文件只允许 export default <作品组件 ... />，禁止import、变量和执行语句。'); }
  let expression = (ast.statements[0] as ts.ExportAssignment).expression;

  while (ts.isParenthesizedExpression(expression)) { expression = expression.expression; }
  if (!ts.isJsxSelfClosingElement(expression)) { fail(expression, '每份声明只允许一个自闭合的作品组件，文字内容使用Text.text。'); }
  const jsx = expression as ts.JsxSelfClosingElement;

  if (!ts.isIdentifier(jsx.tagName) || !Object.hasOwn(workProps, jsx.tagName.text)) { fail(jsx, '只支持 Image、Video、Audio、Document、Text。'); }
  const kind = jsx.tagName.getText(ast) as WorkKind;
  const props: Record<string, string> = Object.create(null) as Record<string, string>;

  for (const attribute of jsx.attributes.properties) {
    if (!ts.isJsxAttribute(attribute) || !ts.isIdentifier(attribute.name)) { fail(attribute, '禁止属性展开或命名空间属性。'); }
    const attr = attribute as ts.JsxAttribute;
    const name = attr.name.getText(ast);

    if (!Object.hasOwn(workProps[kind], name) || Object.hasOwn(props, name)) { fail(attr, `未知或重复属性：${name}。布局与播放偏好通过画布操作。`); }
    const value = attr.initializer;
    const literal = value && ts.isJsxExpression(value) ? value.expression : value;

    if (!literal || !ts.isStringLiteral(literal)) { fail(attr, `${name}必须为静态字符串，禁止函数调用、变量和模板表达式。`); }
    props[name] = (literal as ts.StringLiteral).text;
  }
  for (const [name, requirement] of Object.entries(workProps[kind])) {
    if (requirement === 'required' && (!Object.hasOwn(props, name) || name !== 'text' && !props[name])) { fail(jsx, `缺少必需属性${name}。`); }
  }
  if (kind === 'Document' && props.type !== undefined && !viewTypePattern.test(props.type)) { fail(jsx, 'Document.type must be a namespaced view type.'); }
  if (props.id !== workId) { fail(jsx, 'id必须与声明文件名一致。'); }
  for (const name of ['src', 'poster', 'root', 'sourceRoot']) {
    if (props[name]) {
      props[name] = relativePath(props[name]);
      if (!/^(?:output|references)\//.test(props[name])) { fail(jsx, `${name}必须位于output或references下，不能读取平台工具、凭据或其它源码。`); }
    }
  }

  if (props.sourceRoot !== undefined) {
    webProject(workId, { kind: 'document', sourceRoot: props.sourceRoot, source: props.src, root: props.root });
  }

  return { kind, props };
}

/** Directly convert the artwork source code into a canvas element. */
export function declarationItem(source: string, workId: string) {
  const declaration = parseDeclaration(source, workId);

  return projectWork(declaration.kind, declaration.props);
}

/** Extracting the syntax and fields related to the work statement. */
export function declarationDiagnostics(source: string, file: string): Diagnostic[] {
  try {
 parseDeclaration(source, file.split('/').pop()!.replace(/\.tsx$/, ''));

 return [];
} catch (error) { return [{ code: error instanceof WorkspaceError ? error.code : 'DECLARATION_INVALID', message: error instanceof Error ? error.message : String(error), file }]; }
}

/** Reuse workspace declaration rules in ESLint, ensuring they match the command-line rules. */
export const declarationRule = {
  meta: { type: 'problem', schema: [], messages: { invalid: '{{message}}' } },
  create(context: { filename?: string; getFilename?(): string; sourceCode?: { text: string }; getSourceCode?(): { text: string }; report(value: unknown): void }) {
    return { Program() {
      const file = context.filename ?? context.getFilename?.() ?? '';
      const source = context.sourceCode ?? context.getSourceCode?.();

      if (!source || !/(?:^|\/)works\/[A-Za-z0-9_-]+\.tsx$/.test(file)) { return; }
      for (const diagnostic of declarationDiagnostics(source.text, file)) { context.report({ loc: { line: 1, column: 0 }, messageId: 'invalid', data: { message: diagnostic.message } }); }
    } };
  },
};
