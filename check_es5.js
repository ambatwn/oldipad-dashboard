#!/usr/bin/env node
/**
 * ES5 & iOS 9.3.5 / 12.5.7 Safari 相容性靜態檢查腳本
 * 用法: node check_es5.js [檔案或目錄路徑，預設為當前目錄]
 */

const fs = require('fs');
const path = require('path');

const TARGET_EXTENSIONS = new Set(['.html', '.htm', '.js', '.css']);
const IGNORE_DIRS = new Set(['node_modules', '.git', '.agents']);
const SELF_BASENAME = path.basename(__filename);

const JS_RULES = [
  { name: 'const 宣告', regex: /\bconst\b/ },
  { name: 'let 宣告', regex: /\blet\b/ },
  { name: '箭頭函式 (=>)', regex: /=>/ },
  { name: '樣板字串 (`)', regex: /`/ },
  { name: 'class 關鍵字', regex: /\bclass\b/ },
  { name: 'async / await', regex: /\b(async|await)\b/ },
  { name: 'fetch() API', regex: /\bfetch\s*\(/ },
  { name: 'Promise', regex: /\bPromise\b/ },
  { name: 'for...of 迴圈', regex: /\bfor\s*\(\s*(?:var|let|const)?\s*\w+\s+of\b/ },
  { name: 'Array/String.includes()', regex: /\.includes\s*\(/ },
  { name: 'Object.entries / values / assign', regex: /\bObject\.(entries|values|assign)\b/ },
  { name: '展開運算子 (...)', regex: /\.\.\.[A-Za-z_$]/ },
  { name: 'URLSearchParams', regex: /\bURLSearchParams\b/ }
];

const CSS_RULES = [
  { name: 'CSS Grid (display: grid)', regex: /display\s*:\s*(?:inline-)?grid\b/i },
  { name: 'CSS Grid 屬性 (grid-template-*)', regex: /\bgrid-template-/i },
  { name: 'CSS 變數 (var(--...))', regex: /\bvar\s*\(\s*--/i },
  { name: 'Flexbox gap (gap / row-gap / column-gap)', regex: /(?:^|[;\s{])(?:row-|column-)?gap\s*:/i },
  { name: 'aspect-ratio', regex: /\baspect-ratio\s*:/i },
  { name: 'backdrop-filter', regex: /\bbackdrop-filter\s*:/i }
];

function stripBlockAndLineComments(code, isCss) {
  let result = '';
  let inBlockComment = false;
  let inSingleQuote = false;
  let inDoubleQuote = false;

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    const next = code[i + 1];

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        result += '  ';
        i++;
      } else {
        result += ch === '\n' ? '\n' : ' ';
      }
      continue;
    }

    if (!inSingleQuote && !inDoubleQuote && ch === '/' && next === '*') {
      inBlockComment = true;
      result += '  ';
      i++;
      continue;
    }

    if (!isCss && !inSingleQuote && !inDoubleQuote && ch === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') {
        result += ' ';
        i++;
      }
      if (i < code.length && code[i] === '\n') {
        result += '\n';
      }
      continue;
    }

    if (!inDoubleQuote && ch === "'" && code[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      result += ch;
      continue;
    } else if (!inSingleQuote && ch === '"' && code[i - 1] !== '\\') {
      inDoubleQuote = !inDoubleQuote;
      result += ch;
      continue;
    }

    if (inSingleQuote || inDoubleQuote) {
      result += ch === '\n' ? '\n' : ' ';
    } else {
      result += ch;
    }
  }

  return result;
}

function getLineNumber(text, index) {
  return text.slice(0, index).split('\n').length;
}

function checkCodeBlock(filePath, blockText, baseLine, rules, isCss) {
  const issues = [];
  const cleaned = stripBlockAndLineComments(blockText, isCss);
  const lines = cleaned.split('\n');

  lines.forEach((line, idx) => {
    const lineNum = baseLine + idx;
    for (const rule of rules) {
      if (rule.regex.test(line)) {
        issues.push({
          file: filePath,
          line: lineNum,
          rule: rule.name,
          snippet: line.trim().slice(0, 80)
        });
      }
    }
  });

  if (isCss) {
    lines.forEach((line, idx) => {
      if (/display\s*:\s*flex\b/i.test(line)) {
        const contextStart = Math.max(0, idx - 2);
        const contextEnd = Math.min(lines.length, idx + 2);
        const context = lines.slice(contextStart, contextEnd).join('\n');
        if (!/-webkit-flex/i.test(context)) {
          issues.push({
            file: filePath,
            line: baseLine + idx,
            rule: 'display: flex 缺少 -webkit-flex 前綴',
            snippet: line.trim().slice(0, 80)
          });
        }
      }
    });
  }

  return issues;
}

function checkFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const content = fs.readFileSync(filePath, 'utf8');
  let issues = [];

  if (ext === '.js') {
    issues = issues.concat(checkCodeBlock(filePath, content, 1, JS_RULES, false));
  } else if (ext === '.css') {
    issues = issues.concat(checkCodeBlock(filePath, content, 1, CSS_RULES, true));
  } else if (ext === '.html' || ext === '.htm') {
    const scriptRegex = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
    let match;
    while ((match = scriptRegex.exec(content)) !== null) {
      const tagStart = match.index + match[0].indexOf('>') + 1;
      const baseLine = getLineNumber(content, tagStart);
      issues = issues.concat(checkCodeBlock(filePath, match[1], baseLine, JS_RULES, false));
    }

    const styleRegex = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
    while ((match = styleRegex.exec(content)) !== null) {
      const tagStart = match.index + match[0].indexOf('>') + 1;
      const baseLine = getLineNumber(content, tagStart);
      issues = issues.concat(checkCodeBlock(filePath, match[1], baseLine, CSS_RULES, true));
    }
  }

  return issues;
}

function collectFiles(targetPath) {
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    return [targetPath];
  }

  let files = [];
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!IGNORE_DIRS.has(entry.name)) {
        files = files.concat(collectFiles(path.join(targetPath, entry.name)));
      }
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (TARGET_EXTENSIONS.has(ext) && entry.name !== SELF_BASENAME) {
        files.push(path.join(targetPath, entry.name));
      }
    }
  }
  return files;
}

function main() {
  const target = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();
  if (!fs.existsSync(target)) {
    console.error('找不到路徑：' + target);
    process.exit(1);
  }

  const files = collectFiles(target);
  if (files.length === 0) {
    console.log('未找到需要檢查的 HTML/JS/CSS 檔案。');
    process.exit(0);
  }

  let allIssues = [];
  for (const file of files) {
    allIssues = allIssues.concat(checkFile(file));
  }

  if (allIssues.length === 0) {
    console.log('✅ 相容性檢查通過！共檢查 ' + files.length + ' 個檔案，未發現 iOS 9.3.5 / 12.5.7 不相容語法。');
    process.exit(0);
  } else {
    console.error('❌ 發現 ' + allIssues.length + ' 處不相容語法：');
    for (const issue of allIssues) {
      console.error(
        '  ' + path.relative(process.cwd(), issue.file) + ':' + issue.line +
        ' [' + issue.rule + '] ' + issue.snippet
      );
    }
    process.exit(1);
  }
}

main();
