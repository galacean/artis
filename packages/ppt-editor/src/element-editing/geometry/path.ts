import { PPTElementEditError } from '../../types';

const COMMANDS = new Set('MmLlHhVvCcSsQqTtAaZz'.split(''));
const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/;
const PARAMETERS: Record<string, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
};

class PathScanner {
  position = 0;

  constructor(readonly value: string) {}

  skipSeparators(): void {
    const start = this.position;
    let comma = false;

    while (this.position < this.value.length) {
      const character = this.value[this.position];

      if (/\s/.test(character)) {
        this.position++;
        continue;
      }
      if (character === ',') {
        if (comma) {fail('路径包含重复逗号');}
        comma = true;
        this.position++;
        continue;
      }

      break;
    }
    if (comma && this.position === start) {fail('路径逗号位置无效');}
  }

  command(): string | undefined {
    this.skipSeparators();
    const character = this.value[this.position];

    if (!character || !COMMANDS.has(character)) {return undefined;}
    this.position++;

    return character;
  }

  hasMore(): boolean {
    this.skipSeparators();

    return this.position < this.value.length;
  }

  number(): number | undefined {
    this.skipSeparators();
    const match = NUMBER.exec(this.value.slice(this.position));

    if (!match) {return undefined;}
    this.position += match[0].length;
    const number = Number(match[0]);

    if (!Number.isFinite(number)) {fail('路径包含非有限数值');}

    return number;
  }

  flag(): 0 | 1 | undefined {
    this.skipSeparators();
    const character = this.value[this.position];

    if (character !== '0' && character !== '1') {return undefined;}
    this.position++;

    return Number(character) as 0 | 1;
  }
}

function fail(message: string): never {
  throw new PPTElementEditError('VALUE', message);
}

function requireNumber(scanner: PathScanner): number {
  const number = scanner.number();

  if (number === undefined) {fail('路径命令参数不完整');}

  return number;
}

function requireFlag(scanner: PathScanner): 0 | 1 {
  const flag = scanner.flag();

  if (flag === undefined) {fail('路径弧线标志位必须为 0 或 1');}

  return flag;
}

function readSegment(scanner: PathScanner, command: string): void {
  const upper = command.toUpperCase();

  if (upper === 'Z') {return;}
  if (upper === 'A') {
    const rx = requireNumber(scanner);
    const ry = requireNumber(scanner);

    requireNumber(scanner);
    requireFlag(scanner);
    requireFlag(scanner);
    requireNumber(scanner);
    requireNumber(scanner);
    if (rx < 0 || ry < 0) {fail('路径弧线半径不能为负数');}

    return;
  }
  const count = PARAMETERS[upper];

  for (let index = 0; index < count; index++) {requireNumber(scanner);}
}

export function validateProjectPath(value: string): void {
  const text = value.trim();

  if (!text) {fail('路径数据不能为空');}
  const scanner = new PathScanner(text);
  let command = scanner.command();

  if (command === undefined || !['M', 'm'].includes(command)) {fail('路径必须以 M 或 m 开始');}
  let firstMove = true;

  while (command !== undefined) {
    const upper = command.toUpperCase();

    if (upper === 'Z') {
      command = scanner.hasMore() ? scanner.command() : undefined;
      if (scanner.hasMore() && command === undefined) {fail('路径闭合命令后包含无效内容');}
      continue;
    }
    let segments = 0;

    while (scanner.hasMore()) {
      const character = scanner.value[scanner.position];

      if (command !== undefined && COMMANDS.has(character)) {break;}
      readSegment(scanner, command);
      segments++;
      if (upper === 'M' && firstMove) {
        command = command === 'M' ? 'L' : 'l';
        firstMove = false;
      }
    }
    if (!segments) {fail('路径命令缺少参数');}
    if (!scanner.hasMore()) {break;}
    command = scanner.command();
    if (command === undefined) {fail('路径包含未知命令或字符');}
    firstMove = false;
  }
  scanner.skipSeparators();
  if (scanner.position !== text.length) {fail('路径包含无法解析的内容');}
}

export function parseProjectPoints(value: string, minimumPoints = 3): number[] {
  const text = value.trim();
  const number = /[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/gi;
  const separator = /^[ \t\r\n]*(?:,[ \t\r\n]*)?$/;
  const values: number[] = [];
  let cursor = 0;

  for (const match of text.matchAll(number)) {
    const index = match.index ?? 0;
    const gap = text.slice(cursor, index);
    const value = Number(match[0]);

    if (!separator.test(gap) || (!values.length && gap.includes(',')) || !Number.isFinite(value)) {
      throw new PPTElementEditError('VALUE', '请输入成对的顶点坐标');
    }
    values.push(value);
    cursor = index + match[0].length;
  }
  if (!text || !/^[ \t\r\n]*$/.test(text.slice(cursor)) || values.length < minimumPoints * 2 || values.length % 2) {
    throw new PPTElementEditError('VALUE', '请输入成对的顶点坐标');
  }

  return values;
}
