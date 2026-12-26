// Mirrors the SQL command framing in @capacitor-community/sqlite 8.1.1's
// Android UtilsSQLite.getStatementsArray(). The bridge must not pass a
// multi-statement schema straight to SQLite, which accepts SQL that Android's
// framing splits into incomplete commands.
export function androidStatements(sql) {
  const parts = sql.replaceAll('end;', 'END;').split(';\n');
  while (parts.length > 1 && parts.at(-1) === '') parts.pop();
  const commands = parts.map(part => part.trim());
  for (let index = commands.indexOf('END'); index !== -1; index = commands.indexOf('END')) {
    if (index === 0) throw new Error('Android SQL framing: unmatched END');
    commands[index - 1] += '; END';
    commands.splice(index, 1);
  }
  const result = commands.map(command => command.split('\n').map(line => line.trim().split('--')[0]).filter(Boolean).join(' '));
  if (result.length && !result.at(-1).trim()) result.pop();
  return result;
}

export function executeAndroidSql(db, sql) {
  // The fixture also routes the connection's explicit transaction methods here.
  if (/^(?:BEGIN|COMMIT|ROLLBACK)\s*;?$/i.test(sql.trim())) { db.exec(sql); return; }
  const commands = androidStatements(sql);
  db.exec('BEGIN');
  try {
    for (const command of commands) db.exec(command.endsWith(';') ? command : `${command};`);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
