// Report only recognized technical error fragments. Messages can contain user
// data, SQL parameters, paths, or credentials. Never persist the raw message,
// a provider response, a request body, or the editor's contents.
const patterns = [
  [/incomplete input/i, 'SQL_INCOMPLETE', '数据库语句不完整', 'incomplete input', '应用初始化数据库时遇到语法问题，通常需要修复程序。'],
  [/syntax error/i, 'SQL_SYNTAX', '数据库语句存在语法错误', 'syntax error', '应用初始化数据库时遇到语法问题。'],
  [/no such (table|column)/i, 'SQL_SCHEMA_MISSING', '数据库缺少表或字段', 'no such table/column', '可能是数据库版本与程序结构不一致，需要检查升级过程。'],
  [/database disk image is malformed|SQLITE_CORRUPT/i, 'SQLITE_CORRUPT', '数据库完整性检查异常', 'database disk image is malformed / SQLITE_CORRUPT', '请保留原数据，由开发者检查恢复方案。'],
  [/file is not a database|SQLITE_NOTADB/i, 'SQLITE_NOTADB', '无法识别数据库文件', 'file is not a database / SQLITE_NOTADB', '需要检查文件格式或数据库打开方式。'],
  [/database or disk is full|SQLITE_FULL|ENOSPC|no space left on device/i, 'STORAGE_FULL', '设备可用存储空间不足', 'SQLITE_FULL / ENOSPC', '可检查系统剩余空间，清理其他无用文件后再试。'],
  [/database (?:table )?is locked|SQLITE_BUSY|SQLITE_LOCKED/i, 'DB_LOCKED', '数据库暂时被占用', 'database is locked / SQLITE_BUSY / SQLITE_LOCKED', '完全关闭应用后重新打开；如重复出现，需要检查数据库连接。'],
  [/unable to open database file|SQLITE_CANTOPEN/i, 'DB_OPEN', '无法打开数据库文件', 'unable to open database file / SQLITE_CANTOPEN', '需要检查本机存储及数据库连接。'],
  [/disk I\/O error|SQLITE_IOERR/i, 'DB_IO', '数据库读写失败', 'disk I/O error / SQLITE_IOERR', '需要检查本机存储状态。'],
  [/SQLITE_READONLY|attempt to write a readonly database/i, 'DB_READONLY', '数据库无法写入', 'SQLITE_READONLY', '需要检查数据库连接或存储权限。'],
  [/SQLITE_CONSTRAINT|constraint failed/i, 'DB_CONSTRAINT', '数据不符合数据库约束', 'SQLITE_CONSTRAINT / constraint failed', '需要检查升级或写入操作。'],
  [/out of memory|OutOfMemoryError/i, 'MEMORY', '内存分配失败', 'out of memory / OutOfMemoryError', '可关闭其他应用后重试；反复出现需要优化应用。'],
  [/cannot read properties of (undefined|null)/i, 'JS_NULL', '程序读取了不存在的对象', 'Cannot read properties of undefined/null', '需要检查启动数据及程序逻辑。'],
  [/is not a function/i, 'JS_NOT_FUNCTION', '程序调用了不可用的方法', 'is not a function', '可能是组件版本或程序逻辑不兼容。'],
  [/not implemented|unimplemented/i, 'PLUGIN_UNAVAILABLE', '所需组件方法不可用', 'not implemented / unimplemented', '需要检查 Android 组件版本。'],
  [/timeout|timed out/i, 'TIMEOUT', '操作超时', 'timeout', '可能是操作耗时过长，不能据此判定数据损坏。'],
  [/failed to fetch|network error|network request failed/i, 'NETWORK', '网络请求未完成', 'network error', '检查网络；如果反复出现，需要检查对应服务。']
];

export function classifyBootError(error, { step = '' } = {}) {
  const raw = String(error?.message || error || '').slice(0, 8000);
  const sqlite = raw.match(/\bSQLITE_(?:ERROR|CORRUPT|NOTADB|FULL|BUSY|LOCKED|CANTOPEN|IOERR|READONLY|CONSTRAINT|MISUSE|NOMEM|SCHEMA|ABORT|INTERRUPT|TOOBIG|PERM|AUTH|FORMAT|MISMATCH)\b/)?.[0];
  const database = Boolean(sqlite) || /数据库/.test(step);
  const known = patterns.find(([pattern, code]) => (!/^(?:SQL|DB_)/.test(code) || database) && pattern.test(raw));
  const numeric = database ? raw.match(/\bcode\s+(\d{1,6})\b/i)?.[1] : undefined;
  const errorName = ['Error','TypeError','ReferenceError','RangeError','SyntaxError','DOMException','AbortError','QuotaExceededError'].includes(error?.name) ? error.name : 'Error';
  const [, code, summary, evidence, suggestion] = known || [null, sqlite ? 'SQLITE_OTHER' : 'UNKNOWN', sqlite ? '数据库返回错误' : '启动操作未能完成', '没有识别到可安全记录的错误片段', '请复制启动诊断交给开发者检查。'];
  const nativeCode = [sqlite, numeric ? `code ${numeric}` : ''].filter(Boolean).join(' / ');
  return { code, summary, evidence: [evidence, nativeCode].filter(Boolean).join(' · '), errorName, suggestion };
}

const date = at => Number(at) > 0 ? new Date(Number(at)).toLocaleString('zh-CN', { hour12: false }) : '未知';
const seconds = ms => Number.isFinite(Number(ms)) && Number(ms) >= 0 ? `${(Number(ms) / 1000).toFixed(1)} 秒` : '未知';
const gb = bytes => Number(bytes) >= 0 && bytes != null ? `${(Number(bytes) / 1024 ** 3).toFixed(1)} GB` : '?';
const location = record => [record?.step || '启动', record?.operation].filter(Boolean).join(' / ');

export function failureSummary(failure) {
  if (!failure) return '';
  if (failure.type === 'renderer') return failure.detail?.includes('didCrash=false') ? 'WebView 页面进程退出（系统报告非崩溃退出），具体原因未知。' : 'WebView 页面进程退出；系统未提供完整原因。';
  if (failure.type === 'native') return failure.detail?.includes('OutOfMemoryError') ? 'Android 原生内存分配失败（OutOfMemoryError）。' : 'Android 原生异常；请查看异常类型及调用位置。';
  if (failure.type === 'interrupted') return '启动未完成；没有收到具体错误，可能被关闭或被系统终止。';
  return failure.summary || '启动操作未能完成。';
}

export function formatBootDiagnostics({ version, record, current = null }) {
  const d = record?.device || {};
  const lines = [`NAI Pocket ${version} · Android ${d.android || '?'} (SDK ${d.sdk || '?'}) · ${[d.manufacturer, d.model].filter(Boolean).join(' ') || '未知机型'}`,
    `内存：可用 ${gb(d.availableMemory)} / 共 ${gb(d.totalMemory)}${d.lowMemory ? '（系统内存紧张）' : ''} · 单应用上限 ${d.memoryClass || '?'} MB（大内存 ${d.largeMemoryClass || '?'} MB）`,
    `本机可用空间：${gb(d.freeBytes)}`,
    `WebView：${d.webView || '?'}`];
  if (record?.previous) lines.push(`上次启动：${record.previous.version || '?'} · ${record.previous.done ? '已完成' : `停在「${location(record.previous)}」`} · ${date(record.previous.startedAt)} · 连续未完成 ${record.failures || 0} 次`);
  const failure = current || record?.lastFailure;
  if (failure) {
    lines.push('', '最近一次故障', `版本：${failure.version || version}`, `位置：${location(failure)}`,
      `开始时间：${date(failure.startedAt)}${failure.at ? ` · 发生时间：${date(failure.at)}` : failure.detectedAt ? ` · 下次启动发现：${date(failure.detectedAt)}` : ''}`,
      `已耗时：${failure.durationMs == null ? '未知（未收到结束时间）' : seconds(failure.durationMs)}${failure.operationDurationMs == null ? '' : ` · 当前操作 ${seconds(failure.operationDurationMs)}`}`, `原因：${failureSummary(failure)}`);
    if (failure.code || failure.errorName) lines.push(`错误类型：${[failure.code, failure.errorName].filter(Boolean).join(' / ')}`);
    if (failure.evidence) lines.push(`技术信息：${failure.evidence}`);
    if (failure.detail) lines.push(`调用位置：${failure.detail}`);
    if (failure.suggestion) lines.push(`处理建议：${failure.suggestion}`);
  } else lines.push('', '暂无已记录的故障。');
  return lines.join('\n');
}
