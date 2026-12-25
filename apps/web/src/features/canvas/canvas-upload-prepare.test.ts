import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  prepareEffectsFromFile,
  prepareEffectsFromURL,
  isGeScene,
  isZipByName,
  isZipBytes,
  parseGePreviewSize,
} from './canvas-upload-prepare';

const {
  mockConvertLottieToIR,
  mockConvertIRToGE,
  mockExtractLottieFromZip,
} = vi.hoisted(() => ({
  mockConvertLottieToIR: vi.fn(),
  mockConvertIRToGE: vi.fn(),
  mockExtractLottieFromZip: vi.fn(),
}));

vi.mock('@galacean/lottie-ir', () => ({
  convertLottieToIR: mockConvertLottieToIR,
  extractLottieFromZip: mockExtractLottieFromZip,
}));
vi.mock('@galacean/ge-ir', () => ({ convertIRToGE: mockConvertIRToGE }));

const irScene = { id: 'ir', layers: [], assets: [] };
const geScene = { type: 'ge', version: '3.6', compositionId: 'c', compositions: [] };
const warningDiag = { code: 'D', severity: 'warning', action: 'unsupported', path: 'a', message: '不支持 X', feature: '层A' };
const infoDiag = { code: 'I', severity: 'info', action: 'normalized', path: 'b', message: '已归一' };
const zipBytes = () => Uint8Array.of(0x50, 0x4b, 0x03, 0x04).buffer;

afterEach(() => {
  mockConvertLottieToIR.mockReset();
  mockConvertIRToGE.mockReset();
  mockExtractLottieFromZip.mockReset();
  vi.unstubAllGlobals();
});

describe('helpers', () => {
  it('isZipByName 识别 .zip / .lottie', () => {
    expect(isZipByName('a.zip')).toBe(true);
    expect(isZipByName('a.lottie')).toBe(true);
    expect(isZipByName('a.json')).toBe(false);
    expect(isZipByName('a.ZIP')).toBe(true);
  });

  it('isZipBytes 按 PK 魔数判断', () => {
    expect(isZipBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe(true);
    expect(isZipBytes(new Uint8Array([0x50, 0x4b, 0x03]))).toBe(false);
    expect(isZipBytes(new Uint8Array([0, 0, 0, 0]))).toBe(false);
  });

  it('isGeScene 按 GE 场景协议判断', () => {
    expect(isGeScene({ type: 'ge' })).toBe(true);
    expect(isGeScene({})).toBe(false);
  });
});

describe('parseGePreviewSize', () => {
  const scene = (compositionId: string, previewSize: unknown): Record<string, unknown> => ({
    type: 'ge',
    compositionId,
    compositions: [{ id: 'A', previewSize: [100, 200] }, { id: compositionId, previewSize }],
  });

  it('按 compositionId 匹配并返回 previewSize', () => {
    expect(parseGePreviewSize(scene('A', [100, 200]))).toEqual({ width: 100, height: 200 });
  });

  it('匹配第二个合成', () => {
    expect(parseGePreviewSize(scene('B', [320, 180]))).toEqual({ width: 320, height: 180 });
  });

  it('compositionId 不匹配返回 null', () => {
    expect(parseGePreviewSize({ type: 'ge', compositionId: 'X', compositions: [{ id: 'A', previewSize: [1, 2] }] })).toBeNull();
  });

  it('缺少 compositionId 或 compositions 返回 null', () => {
    expect(parseGePreviewSize({ compositions: [] })).toBeNull();
    expect(parseGePreviewSize({ compositionId: 'A' })).toBeNull();
    expect(parseGePreviewSize({ compositionId: 'A', compositions: 'x' })).toBeNull();
  });

  it('previewSize 非数组或包含非数字返回 null', () => {
    expect(parseGePreviewSize({ compositionId: 'A', compositions: [{ id: 'A' }] })).toBeNull();
    expect(parseGePreviewSize({ compositionId: 'A', compositions: [{ id: 'A', previewSize: 'bad' }] })).toBeNull();
    expect(parseGePreviewSize({ compositionId: 'A', compositions: [{ id: 'A', previewSize: ['w', 2] }] })).toBeNull();
  });

  it('非对象输入返回 null', () => {
    expect(parseGePreviewSize(null)).toBeNull();
    expect(parseGePreviewSize([1, 2])).toBeNull();
    expect(parseGePreviewSize('x')).toBeNull();
  });
});

describe('prepareEffectsFromFile', () => {
  it('ZIP（按名）提取资源并转换为 GE，诊断收敛为警告', async () => {
    mockExtractLottieFromZip.mockResolvedValue({ json: '{"v":"5"}', resources: {}, dirPath: '' });
    mockConvertLottieToIR.mockReturnValue({ scene: irScene, diagnostics: [infoDiag, warningDiag] });
    mockConvertIRToGE.mockReturnValue({ scene: geScene, itemLayerIds: {}, diagnostics: [] });
    const file = new File([zipBytes()], 'anim.zip');

    const result = await prepareEffectsFromFile(file);

    expect(mockExtractLottieFromZip).toHaveBeenCalledTimes(1);
    expect(mockConvertLottieToIR).toHaveBeenCalledWith('{"v":"5"}', { zipResources: { resources: {}, dirPath: '' } });
    expect(mockConvertIRToGE).toHaveBeenCalledWith(irScene);
    expect(result.geFile.name).toBe('anim.json');
    expect(result.geScene).toBe(geScene);
    // Filter info diagnostics; prefix warning diagnostics with feature.
    expect(result.warnings).toEqual(['层A: 不支持 X']);
  });

  it('非 ZIP、已是 GE（type=ge）短路回原文件，不触发转换', async () => {
    const file = new File(['{"type":"ge"}'], 'mars.json');
    const result = await prepareEffectsFromFile(file);

    expect(result.geFile).toBe(file);
    expect(result.geScene).toEqual({ type: 'ge' });
    expect(result.warnings).toEqual([]);
    expect(mockConvertLottieToIR).not.toHaveBeenCalled();
    expect(mockConvertIRToGE).not.toHaveBeenCalled();
  });

  it('非 ZIP、非 GE 走 Lottie 转换链，文件名取自源', async () => {
    mockConvertLottieToIR.mockReturnValue({ scene: irScene, diagnostics: [] });
    mockConvertIRToGE.mockReturnValue({ scene: geScene, itemLayerIds: {}, diagnostics: [] });
    const file = new File(['{"v":"5.0"}'], 'anim.json');
    const result = await prepareEffectsFromFile(file);

    expect(mockConvertLottieToIR).toHaveBeenCalledTimes(1);
    expect(mockConvertIRToGE).toHaveBeenCalledWith(irScene);
    expect(result.geFile.name).toBe('anim.json');
    expect(result.geScene).toBe(geScene);
  });

  it('转换器抛错向上传播', async () => {
    mockConvertLottieToIR.mockImplementation(() => {
      throw new Error('非法 Lottie');
    });
    await expect(prepareEffectsFromFile(new File(['{"v":"5"}'], 'bad.json'))).rejects.toThrow('非法 Lottie');
  });

  it('无效 JSON 在解析阶段即报错，不进入转换', async () => {
    mockConvertLottieToIR.mockReturnValue({ scene: irScene, diagnostics: [] });
    await expect(prepareEffectsFromFile(new File(['{not json'], 'bad.json'))).rejects.toThrow();
    expect(mockConvertLottieToIR).not.toHaveBeenCalled();
  });
});

describe('prepareEffectsFromURL', () => {
  it('响应非 ok 抛拉取失败', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    await expect(prepareEffectsFromURL('http://x/bad')).rejects.toThrow('拉取失败：HTTP 404');
  });

  it.each([
    ['URL 后缀', 'anim.zip?download=1', new Uint8Array(0), ''],
    ['Content-Type', 'anim.unknown', new Uint8Array(0), 'application/zip'],
    ['文件头', 'anim', zipBytes(), ''],
  ] as const)('按%s识别远程 ZIP', async (_, path, body, contentType) => {
    const response = new Response(body, { headers: { 'Content-Type': contentType } });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
    mockExtractLottieFromZip.mockResolvedValue({ json: '{"v":"5"}', resources: {}, dirPath: '' });
    mockConvertLottieToIR.mockReturnValue({ scene: irScene, diagnostics: [] });
    mockConvertIRToGE.mockReturnValue({ scene: geScene, diagnostics: [] });
    const result = await prepareEffectsFromURL(`http://x/${path}`);

    expect(result.geFile.name).toBe('anim.json');
    expect(mockExtractLottieFromZip).toHaveBeenCalledTimes(1);
    expect(mockConvertLottieToIR).toHaveBeenCalledWith('{"v":"5"}', { zipResources: { resources: {}, dirPath: '' } });
    expect(mockConvertIRToGE).toHaveBeenCalledWith(irScene);
  });

  it('非 ZIP 非 GE：走 Lottie 转换链，文件名取自 URL', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"v":"5.0"}')));
    mockConvertLottieToIR.mockReturnValue({ scene: irScene, diagnostics: [] });
    mockConvertIRToGE.mockReturnValue({ scene: geScene, itemLayerIds: {}, diagnostics: [] });
    const result = await prepareEffectsFromURL('http://x/anim.json');

    expect(mockExtractLottieFromZip).not.toHaveBeenCalled();
    expect(mockConvertLottieToIR).toHaveBeenCalledWith({ v: '5.0' });
    expect(result.geFile.name).toBe('anim.json');
    expect(result.geScene).toBe(geScene);
  });

  it('非 ZIP 已是 GE：从响应构造 File 且从 URL 推导文件名，不转换', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"type":"ge"}')));
    const result = await prepareEffectsFromURL('http://x/scene.json');

    expect(result.geFile.name).toBe('scene.json');
    expect(result.geScene).toEqual({ type: 'ge' });
    expect(result.warnings).toEqual([]);
    expect(mockConvertLottieToIR).not.toHaveBeenCalled();
  });

  it('GE 短路：URL 无扩展名时补 .json', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"type":"ge"}')));
    const result = await prepareEffectsFromURL('http://x/scene');

    expect(result.geFile.name).toBe('scene.json');
  });

  it('转换器抛错向上传播', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"v":"5"}')));
    mockConvertLottieToIR.mockImplementation(() => {
      throw new Error('非法输入');
    });
    await expect(prepareEffectsFromURL('http://x/bad.json')).rejects.toThrow('非法输入');
  });
});
